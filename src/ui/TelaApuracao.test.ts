import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { ResumoApuracao, ResumoTributo } from '../core/apuracao/contrato';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { TelaApuracao, type MesApuracao } from './TelaApuracao';

function mes(periodo: string, valor: number): MesApuracao {
  const tributo: ResumoTributo = {
    creditos: [], contribuicoes: [], contribuicaoNaoCumulativa: 0, contribuicaoCumulativa: valor,
    creditoDescontado: 0, creditoDescontadoAnteriores: 0, saldoCredor: 0, aRecolher: valor,
    aRecolherNaoCumulativo: 0, aRecolherCumulativo: valor,
  };
  const atual: ResumoApuracao = { pis: tributo, cofins: tributo };
  const escrituracao = { id: periodo, periodo, cnpj: '00000000000000', raiz: novoRegistro('0000') } as Escrituracao;
  return { atual, escrituracao };
}

it('abre o resumo do mês mais recente, com o valor daquele mês e a seleção marcada na tabela', () => {
  const html = renderToStaticMarkup(createElement(TelaApuracao, { meses: [mes('202610', 30000), mes('202608', 10000)], desatualizada: false, mudou: () => {} }));
  const cartoes = html.split('data-tour="apuracao-quadro"')[1].split('Apuração por mês')[0];
  expect(cartoes).toContain('Resumo de 10/2026');
  expect(cartoes).toContain('300,00');
  expect(cartoes).not.toContain('400,00');
  expect(html).toMatch(/aria-pressed="true"[^>]*>10\/2026<\/button>/);
});

it('mostra o resumo sem botão de seleção quando só há um mês', () => {
  const html = renderToStaticMarkup(createElement(TelaApuracao, { meses: [mes('202608', 10000)], desatualizada: false, mudou: () => {} }));
  expect(html).toContain('Resumo de 08/2026');
  expect(html).not.toContain('aria-pressed=');
});

it('mostra os descontos anteriores e soma somente os saldos finais do tributo e mês exibidos', () => {
  const janeiro = mes('202301', 0);
  const fevereiro = mes('202302', 0);
  fevereiro.atual.pis.creditoDescontadoAnteriores = 47182;
  fevereiro.atual.pis.saldoCredor = 5000;
  const inserirSaldo = (m: MesApuracao, reg: string, periodo: string, saldo: string) => {
    inserirFilho(m.escrituracao.raiz, novoRegistro(reg, { PER_APU_CRED: periodo, SLD_CRED_FIM: saldo }));
  };
  inserirSaldo(janeiro, '1100', '012023', '6000,00');
  inserirSaldo(fevereiro, '1100', '012023', '120,25');
  inserirSaldo(fevereiro, '1100', '022023', '50,00');
  inserirSaldo(fevereiro, '1500', '022023', '7000,00');
  const html = renderToStaticMarkup(createElement(TelaApuracao, {
    meses: [janeiro, fevereiro], desatualizada: false, mudou: () => {},
  }));
  const cartoes = html.split('data-tour="apuracao-quadro"')[1].split('Apuração por mês')[0];
  expect(cartoes).toMatch(/Débito Apurado.*Créditos descontados<br\/>de meses anteriores.*471,82.*A recolher não cumulativo/);
  expect(cartoes).toContain('Saldo Credor do Mês</span><strong class="num">50,00');
  expect(cartoes).toContain('Saldo Credor Total</span><strong class="num">170,25');
  expect(cartoes).toContain('Registro 1100');
});
