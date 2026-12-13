import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { gravarRateio, prepararValoresRateio, TelaRateio } from './TelaRateio';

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

it('abre o primeiro período com 0111 e mostra a edição e o resumo em vez da grade detalhada', () => {
  const semRateio = lerSped(new TextEncoder().encode([
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|0|', '|0110|1|1|1||', '|0990|4|', '|9999|5|',
  ].join('\n')), 'janeiro.txt');
  const fevereiro = escrituracao('01022025', '28022025');
  const html = renderToStaticMarkup(createElement(TelaRateio, {
    escrituracoes: [semRateio, fevereiro], versao: 0, mudou: () => {}, aoRecalcular: () => true, criterioDaEmpresa: () => 'ajustar-pelo-delta' as const,
  }));
  expect(html).toContain('value="' + fevereiro.id + '" selected=""');
  expect(html).toContain('Receita bruta do período');
  expect(html).toContain('Resumo por período');
  for (const titulo of ['Interno tributado', 'Interno não tributado', 'Exportação', 'Cumulativa', 'Receita bruta total']) {
    expect(html).toContain('>' + titulo + '</th>');
  }
  expect(html).toContain('Ajustar o 0111 pela variação da receita editada');
  expect(html).toContain('Sem registro 0111');
  expect(html.match(/<input /g)).toHaveLength(4);
});
