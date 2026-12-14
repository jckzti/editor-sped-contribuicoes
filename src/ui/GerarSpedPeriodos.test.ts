import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { inserirFilho, novoRegistro, set } from '../core/modelo';
import { contarLinhasSped, GerarSpedPeriodos } from './GerarSpedPeriodos';

const escrituracao = () => lerSped(new TextEncoder().encode([
  '|0000|006|0|||01082026|31082026|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
  '|0001|1|', '|0990|2|', '|9999|4|',
].join('\n')), 'teste.txt');

it('conta os registros atuais e preserva o contador original após edição', () => {
  const e = escrituracao();
  expect(contarLinhasSped(e)).toEqual({ original: 4, atual: 4 });
  inserirFilho(e.raiz, novoRegistro('M001', { IND_MOV: '1' }));
  const encerramento = e.raiz.filhos.find((r) => r.reg === '9999')!;
  set(encerramento, 'QTD_LIN', '5');
  expect(contarLinhasSped(e)).toEqual({ original: 4, atual: 5 });
});

it('exibe a seleção e as contagens até quando há um único período', () => {
  const html = renderToStaticMarkup(createElement(GerarSpedPeriodos, {
    escrituracoes: [escrituracao()], versao: 0, aoFechar: () => {}, aoGerar: () => {},
  }));
  expect(html).toContain('Linhas originais');
  expect(html).toContain('Linhas atuais');
  expect(html).toContain('1 de 1 períodos selecionados');
  expect(html).toMatch(/aria-label="Selecionar 08\/2026" checked/);
});
