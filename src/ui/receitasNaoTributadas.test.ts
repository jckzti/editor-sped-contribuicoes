import { expect, it } from 'vitest';
import { escreverTexto } from '../core/escritor';
import { filhosDe, get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { excluirReceita, gravarDetalheReceita, gravarPrincipal, prepararDetalheReceita } from './editarReceitaNaoTributada';
import { lerSped } from '../core/leitor';
import { receitasNaoTributadas } from './receitasNaoTributadas';
import catalogo from './naturezasReceita.json';

it('agrupa os pais por CST e mantém cada filho no tributo de origem', () => {
  const texto = [
    '|0000|006|0|||01082026|31082026|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|1|', '|0990|2|',
    '|M001|0|',
    '|M400|06|90,05|3.01||',
    '|M410|101|60,01|3.01|Complemento|',
    '|M400|06|9,95|3.02||',
    '|M410|101|9,95|3.02||',
    '|M400|08|20,00|||',
    '|M800|06|150,00|||',
    '|M810|101|150,00|||',
    '|M800|09|40,25|||',
    '|M810|101|40,25|||',
    '|M990|10|', '|9999|15|',
  ].join('\n');
  const e = lerSped(new TextEncoder().encode(texto), 'receitas-teste.txt');
  expect(receitasNaoTributadas(e)).toEqual([
    { cst: '06', pis: { total: 10000, detalhes: [
      { natureza: '101', complemento: 'Complemento', valor: 6001 },
      { natureza: '101', complemento: '', valor: 995 },
    ] }, cofins: { total: 15000, detalhes: [{ natureza: '101', complemento: '', valor: 15000 }] } },
    { cst: '08', pis: { total: 2000, detalhes: [] } },
    { cst: '09', cofins: { total: 4025, detalhes: [{ natureza: '101', complemento: '', valor: 4025 }] } },
  ]);
  expect(catalogo.descricoes['06']['101']).toMatch(/fertilizantes/i);
  expect(catalogo.descricoes['09']['101']).toMatch(/exportadora/i);
});

it('revisa, grava e desfaz o detalhe no registro principal e tributo selecionados', () => {
  const texto = [
    '|0000|006|0|||01082026|31082026|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|1|', '|0990|2|', '|M001|0|',
    '|M400|06|90,05|3.01||', '|M410|101|90,05|3.01|Complemento|',
    '|M400|06|9,95|3.02||', '|M410|101|9,95|3.02||',
    '|M800|06|150,00|||', '|M810|101|150,00|||',
    '|M990|8|', '|9999|12|',
  ].join('\n');
  const e = lerSped(new TextEncoder().encode(texto), 'receitas-teste.txt');
  const [primeiro, segundo] = listar(e, 'M400');
  const detalhe = filhosDe(primeiro, 'M410')[0];
  const cofins = listar(e, 'M800')[0];
  expect(prepararDetalheReceita(e, primeiro, detalhe, '999', '1.250,55').total).toBe('1250,55');
  expect(get(primeiro, 'VL_TOT_REC')).toBe('90,05');
  gravarDetalheReceita(e, primeiro, detalhe, '999', '1.250,55');
  expect(escreverTexto(e)).toContain('|M410|999|1250,55|3.01|Complemento|');
  expect(get(segundo, 'VL_TOT_REC')).toBe('9,95');
  expect(get(cofins, 'VL_TOT_REC')).toBe('150,00');
  gravarDetalheReceita(e, cofins, undefined, '999', '10,23');
  expect(get(cofins, 'VL_TOT_REC')).toBe('160,23');
  const gerado = escreverTexto(e);
  expect(gerado).toContain('|M400|06|1250,55|');
  expect(gerado).toContain('|M800|06|160,23|');
  expect(gerado).toContain('|M810|999|10,23|');
  expect(prepararDetalheReceita.bind(null, e, cofins, undefined, '999', '10')).toThrow(/já existe/i);
  desfazer();
  expect(get(cofins, 'VL_TOT_REC')).toBe('150,00');
  desfazer();
  expect(filhosDe(primeiro, 'M410')).toEqual([detalhe]);
  expect(get(primeiro, 'VL_TOT_REC')).toBe('90,05');
});

it.each([['M400', 'M410'], ['M800', 'M810']] as const)('inclui, edita e exclui %s e %s no TXT', (reg, filho) => {
  const e = lerSped(new TextEncoder().encode([
    '|0000|006|0|||01082026|31082026|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|1|', '|0990|2|', '|M001|1|', '|M990|2|', '|9999|6|',
  ].join('\n')), 'receitas-teste.txt');
  gravarPrincipal(e, reg, undefined, '06', '100', '3.01', 'Receita inicial');
  const [pai] = listar(e, reg);
  gravarPrincipal(e, reg, pai, '06', '105', '3.02', 'Receita editada');
  expect(escreverTexto(e)).toContain('|' + reg + '|06|105|3.02|Receita editada|');
  gravarDetalheReceita(e, pai, undefined, '101', '50', '3.03', 'Natureza inicial');
  const [detalhe] = filhosDe(pai, filho);
  gravarDetalheReceita(e, pai, detalhe, '101', '75', '3.04', 'Natureza editada');
  expect(escreverTexto(e)).toContain('|' + filho + '|101|75|3.04|Natureza editada|');
  expect(get(pai, 'VL_TOT_REC')).toBe('75');
  excluirReceita(e, pai, filhosDe(pai, filho)[0]);
  expect(get(pai, 'VL_TOT_REC')).toBe('0');
  desfazer();
  excluirReceita(e, pai);
  expect(listar(e, filho)).toHaveLength(0);
  expect(listar(e, reg)).toHaveLength(0);
  expect(structuredClone(e).receitasNtManuais).toContain(reg + ':06');
  desfazer();
  expect(escreverTexto(e)).toContain('|' + reg + '|06|75|3.02|Receita editada|');
});
