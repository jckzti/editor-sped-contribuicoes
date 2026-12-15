import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, inserirFilho, listar, novoRegistro } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { detalharAjustes, gravarAjuste, prepararAjuste } from './ajustesBlocoM';

it.each([
  ['M100', 'M110', 'VL_CRED'], ['M500', 'M510', 'VL_CRED'],
  ['M210', 'M220', 'VL_CONT_APUR'], ['M610', 'M620', 'VL_CONT_APUR'],
])('grava e desfaz reduções e acréscimos de %s no filho %s', (principal, filho, bruto) => {
  const e = lerSped(new TextEncoder().encode([
    '|0000|006|0|||01012026|31012026|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|M001|0|', '|9999|3|',
  ].join('\n')), 'teste.txt');
  const pai = novoRegistro(principal, { [bruto]: '100' });
  inserirFilho(listar(e, 'M001')[0], pai);
  const campos = { IND_AJ: '0', VL_AJ: '10,25', COD_AJ: '03', DT_REF: '2026-01-31' };
  expect(prepararAjuste(e, pai, campos).ajustado).toBe(8975);
  expect(listar(e, filho)).toHaveLength(0);
  gravarAjuste(e, pai, campos);
  gravarAjuste(e, pai, { ...campos, IND_AJ: '1', VL_AJ: '20' });
  expect(listar(e, filho).map((r) => [r.pai, get(r, 'DT_REF'), r.origemInclusao])).toEqual([
    [pai, '31012026', 'manual'], [pai, '31012026', 'manual'],
  ]);
  expect(detalharAjustes(pai)).toMatchObject({ reducao: 1025, acrescimo: 2000, ajustado: 10975 });
  const primeiro = listar(e, filho)[0];
  gravarAjuste(e, pai, { ...campos, IND_AJ: '1', VL_AJ: '15' }, primeiro);
  expect(detalharAjustes(pai)).toMatchObject({ reducao: 0, acrescimo: 3500, ajustado: 13500 });
  gravarAjuste(e, pai, null, primeiro);
  expect(listar(e, filho)).toHaveLength(1);
  expect(detalharAjustes(pai)).toMatchObject({ reducao: 0, acrescimo: 2000, ajustado: 12000 });
  desfazer();
  desfazer();
  desfazer();
  desfazer();
  expect(listar(e, filho)).toHaveLength(0);
  expect(detalharAjustes(pai).ajustado).toBe(10000);
});
