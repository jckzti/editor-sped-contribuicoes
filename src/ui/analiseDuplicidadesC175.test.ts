import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { recontar } from '../core/contadores';
import { lerSped } from '../core/leitor';
import { get, inserirFilho, listar, novoRegistro, set } from '../core/modelo';
import { escreverTexto } from '../core/escritor';
import { desfazer } from '../core/operacao';
import { analisarDuplicidadesC175, excluirDuplicidadesC175, prepararExclusaoDuplicidadesC175, selecionarOrigemC175 } from './analiseDuplicidadesC175';
import { AnaliseDuplicidadesC175 } from './DialogoDuplicidadesC175';

const matriz = '12345678000195';
const filial = '12345678000276';

function sessao(mes: string) {
  const e = lerSped(new TextEncoder().encode([
    '|0000|006|0|||01' + mes + '2025|28' + mes + '2025|EMPRESA TESTE|' + matriz + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + matriz + '|SC||4202404|||', '|0140|2|FILIAL|' + filial + '|SC||4202404|||',
    '|0990|4|', '|C001|0|', '|C990|2|', '|9999|7|',
  ].join('\n')), mes + '.txt');
  const bloco = listar(e, 'C001')[0];
  for (const cnpj of [matriz, filial]) {
    const estab = novoRegistro('C010', { CNPJ: cnpj });
    inserirFilho(bloco, estab);
    const nota = novoRegistro('C100', { COD_MOD: '65', NUM_DOC: '175', SER: '20', CHV_NFE: 'CHAVE-' + cnpj, VL_DOC: '100' });
    inserirFilho(estab, nota);
    inserirFilho(nota, novoRegistro('C175', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '100', VL_PIS: '1,65', VL_COFINS: '7,60' }));
    if (cnpj === matriz && mes === '01') {
      inserirFilho(nota, novoRegistro('C175', { CFOP: '5102', CST_PIS: '06', CST_COFINS: '06', VL_OPR: '100', VL_PIS: '0', VL_COFINS: '0' }));
      inserirFilho(nota, novoRegistro('C175', { CFOP: '5102', CST_PIS: '06', CST_COFINS: '06', VL_OPR: '100', VL_PIS: '0', VL_COFINS: '0' }));
    }
  }
  recontar(e);
  return lerSped(new TextEncoder().encode(escreverTexto(e)), mes + '.txt');
}

it('agrupa possíveis duplicidades no mesmo estabelecimento e período e exclui somente após confirmar', () => {
  const janeiro = sessao('01');
  const fevereiro = sessao('02');
  const grupos = analisarDuplicidadesC175([janeiro, fevereiro]);
  expect(grupos).toHaveLength(1);
  expect(grupos[0]).toMatchObject({ cnpj: matriz, mesmaCombinacao: true });
  const [original, duplicada, outra] = grupos[0].linhas;
  duplicada.reg.origemInclusao = 'excel';
  const antes = escreverTexto(janeiro);
  const selecao = new Set([duplicada.reg, outra.reg]);
  expect(prepararExclusaoDuplicidadesC175(grupos, selecao)).toHaveLength(2);
  expect(escreverTexto(janeiro)).toBe(antes);
  expect(() => excluirDuplicidadesC175(grupos, new Set([original.reg, duplicada.reg, outra.reg]))).toThrow(/Mantenha pelo menos um/);
  expect(escreverTexto(janeiro)).toBe(antes);
  expect(excluirDuplicidadesC175(grupos, selecao)).toBe(2);
  expect(listar(janeiro, 'C175')).toHaveLength(2);
  expect(listar(janeiro, 'C100')).toHaveLength(2);
  expect(get(original.reg, 'VL_PIS')).toBe('1,65');
  expect(listar(fevereiro, 'C175')).toHaveLength(2);
  expect(() => excluirDuplicidadesC175(grupos, selecao)).toThrow(/mudou/);
  desfazer();
  expect(escreverTexto(janeiro)).toBe(antes);
});

it('apresenta a comparação, filtros e seleção inicialmente vazia', () => {
  const janeiro = sessao('01');
  const grupos = analisarDuplicidadesC175([janeiro]);
  grupos[0].linhas[1].reg.origemInclusao = 'excel';
  const html = renderToStaticMarkup(createElement(AnaliseDuplicidadesC175, {
    escrituracoes: [janeiro], vigente: true, aoFechar: () => {}, aoExcluir: () => {},
  }));
  for (const texto of ['Análise de duplicidades', 'Arquivo Excel', 'SPED Contribuições', 'Combinação fiscal repetida', '0 registro(s) selecionado(s)', 'Revisar exclusão']) {
    expect(html).toContain(texto);
  }
  expect(html).not.toContain('checked=""');
});

it('considera apenas valores de operação iguais e seleciona em lote pela origem preservando cada grupo', () => {
  const e = sessao('01');
  const [nota] = listar(e, 'C100');
  const [original, excel, diferente] = nota.filhos;
  set(original, 'VL_OPR', '65,58');
  set(excel, 'VL_OPR', '65,580');
  set(diferente, 'VL_OPR', '15,78');
  excel.origemInclusao = 'excel';
  diferente.origemInclusao = 'excel';
  const grupos = analisarDuplicidadesC175([e]);
  expect(grupos).toHaveLength(1);
  expect(grupos[0].linhas.map((l) => l.reg)).toEqual([original, excel]);
  const lote = selecionarOrigemC175(grupos, new Set(), 'Arquivo Excel');
  expect([...lote.selecionados]).toEqual([excel]);
  expect(lote.pulados).toBe(0);
  expect(() => prepararExclusaoDuplicidadesC175(grupos, new Set([original, excel]))).toThrow(/Mantenha pelo menos um/);
  original.origemInclusao = 'excel';
  const todosDaOrigem = selecionarOrigemC175(grupos, new Set(), 'Arquivo Excel');
  expect(todosDaOrigem.selecionados.size).toBe(0);
  expect(todosDaOrigem.pulados).toBe(2);
  set(excel, 'VL_OPR', '20');
  expect(analisarDuplicidadesC175([e])).toHaveLength(0);
});
