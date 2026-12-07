import { expect, it } from 'vitest';
import type { ResumoTributo } from '../core/apuracao/contrato';
import { compararTipos, comporVariacao, valorIndicador, type IndicadorVariacao } from './variacaoApuracao';

const original: ResumoTributo = {
  creditos: [{ codCred: '101', aliquota: '1,65', base: 10000, credito: 165, ajustesAcrescimo: 5, ajustesReducao: 10,
    diferido: 20, disponivel: 140, descontado: 100, saldo: 40 }],
  contribuicoes: [], contribuicaoNaoCumulativa: 600, contribuicaoCumulativa: 400, creditoDescontado: 100,
  creditoDescontadoAnteriores: 50, aRecolher: 790, aRecolherNaoCumulativo: 420, aRecolherCumulativo: 370, saldoCredor: 40,
  deducoes: { retencaoNaoCumulativa: 20, outrasNaoCumulativas: 10, retencaoCumulativa: 20, outrasCumulativas: 10 },
};
const atual: ResumoTributo = {
  ...original, creditos: [...original.creditos, { ...original.creditos[0], base: 20000, credito: 330, diferido: 0, disponivel: 325 }],
  contribuicaoNaoCumulativa: 700, contribuicaoCumulativa: 300, aRecolherNaoCumulativo: 520, aRecolherCumulativo: 270,
};

it.each<IndicadorVariacao>(['credito', 'contribuicao', 'naoCumulativo', 'cumulativo'])(
  'reconcilia cada lado e a variação exibida de %s', (indicador) => {
    const linhas = comporVariacao(original, atual, indicador);
    expect(linhas.reduce((s, l) => s + l.antes, 0)).toBe(valorIndicador(original, indicador));
    expect(linhas.reduce((s, l) => s + l.depois, 0)).toBe(valorIndicador(atual, indicador));
    expect(linhas.some((l) => l.rotulo.startsWith('Diferença'))).toBe(false);
  },
);

it('soma créditos repetidos por código e alíquota e identifica a diferença sem deduções históricas', () => {
  expect(compararTipos(original, atual, true)[0].depois).toMatchObject({ codigo: '101', base: 30000, valor: 465 });
  expect(comporVariacao({ ...original, deducoes: undefined }, atual, 'naoCumulativo').at(-1))
    .toMatchObject({ antes: -30, depois: 0 });
});
