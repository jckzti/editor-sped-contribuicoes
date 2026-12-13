import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { gravarRateio, prepararValoresRateio } from './TelaRateio';

function escrituracao(inicio: string, fim: string) {
  return lerSped(new TextEncoder().encode([
    '|0000|006|0|||' + inicio + '|' + fim + '|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|0|', '|0110|3|2|1||', '|0111|100|20|5|30|155|', '|0990|5|', '|9999|6|',
  ].join('\n')), inicio + '.txt');
}

it('soma as parcelas por centavo e recusa valores inválidos', () => {
  expect(prepararValoresRateio(['0,10', '0,20', '0', '0']).REC_BRU_TOTAL).toBe('0,3');
  expect(() => prepararValoresRateio(['1,005', '0', '0', '0'])).toThrow();
  expect(() => prepararValoresRateio(['0', '-1', '0', '0'])).toThrow();
});

it('grava o total e as parcelas apenas no período escolhido e permite desfazer', () => {
  const janeiro = escrituracao('01012025', '31012025');
  const fevereiro = escrituracao('01022025', '28022025');
  const [registro] = listar(fevereiro, '0111');
  gravarRateio(fevereiro, registro, ['100,01', '20,02', '5', '30']);
  expect(get(registro, 'REC_BRU_TOTAL')).toBe('155,03');
  expect(get(registro, 'REC_BRU_NCUM_TRIB_MI')).toBe('100,01');
  expect(get(listar(janeiro, '0111')[0], 'REC_BRU_TOTAL')).toBe('155');
  expect(fevereiro.alterada).toBe(true);
  desfazer();
  expect(get(registro, 'REC_BRU_TOTAL')).toBe('155');
  expect(get(registro, 'REC_BRU_NCUM_TRIB_MI')).toBe('100');
});
