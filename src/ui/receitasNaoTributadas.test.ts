import { expect, it } from 'vitest';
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
