import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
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

it('liga o clique do botão da árvore à abertura da subtela e entrega só a seleção confirmada', async () => {
  let aberto = false;
  vi.resetModules();
  vi.doMock('react', async (real) => ({
    ...await real<typeof import('react')>(),
    useState: () => [aberto, (valor: boolean) => { aberto = valor; }],
  }));
  vi.doMock('react-dom', () => ({ createPortal: (elemento: unknown) => elemento }));
  vi.stubGlobal('document', { body: {} });
  try {
    const { BotaoGerarSped, GerarSpedPeriodos: Subtela } = await import('./GerarSpedPeriodos');
    const mes = escrituracao();
    const aoGerar = vi.fn();
    const renderizar = () => BotaoGerarSped({ escrituracoes: [mes], versao: 0, aoGerar }).props.children;
    const [botao, fechado] = renderizar();
    expect(fechado).toBe(false);
    botao.props.onClick();
    const [, dialogo] = renderizar();
    expect(dialogo.type).toBe(Subtela);
    expect(aoGerar).not.toHaveBeenCalled();
    dialogo.props.aoGerar([mes]);
    expect(aoGerar).toHaveBeenCalledWith([mes]);
    expect(renderizar()[1]).toBe(false);
  } finally {
    vi.doUnmock('react');
    vi.doUnmock('react-dom');
    vi.resetModules();
    vi.unstubAllGlobals();
  }
});
