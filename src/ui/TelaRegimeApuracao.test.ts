import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { gravarRegimeApuracao } from './TelaRegimeApuracao';

function escrituracao(inicio: string, fim: string) {
  return lerSped(new TextEncoder().encode([
    '|0000|006|0|||' + inicio + '|' + fim + '|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|0|', '|0110|3|1|1||', '|0990|4|', '|9999|5|',
  ].join('\n')), inicio + '.txt');
}

it('grava e desfaz o regime do período selecionado sem editar outro período', () => {
  const janeiro = escrituracao('01012025', '31012025');
  const fevereiro = escrituracao('01022025', '28022025');
  const [regimeAtual] = listar(fevereiro, '0110');
  gravarRegimeApuracao(fevereiro, regimeAtual, [
    { id: 'COD_INC_TRIB', novo: '2' }, { id: 'IND_APRO_CRED', novo: '' }, { id: 'IND_REG_CUM', novo: '9' },
  ]);
  expect(get(regimeAtual, 'COD_INC_TRIB')).toBe('2');
  expect(get(regimeAtual, 'IND_APRO_CRED')).toBe('');
  expect(get(regimeAtual, 'IND_REG_CUM')).toBe('9');
  expect(get(listar(janeiro, '0110')[0], 'COD_INC_TRIB')).toBe('3');
  expect(fevereiro.alterada).toBe(true);
  expect(janeiro.alterada).toBe(false);
  desfazer();
  expect(get(regimeAtual, 'COD_INC_TRIB')).toBe('3');
  expect(get(regimeAtual, 'IND_APRO_CRED')).toBe('1');
  expect(get(regimeAtual, 'IND_REG_CUM')).toBe('');
});
