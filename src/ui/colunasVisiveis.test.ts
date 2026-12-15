import { expect, it } from 'vitest';
import { colunas } from '../core/linhas';
import { colunasPadrao, colunasVisiveis } from './celulas';

it('respeita as colunas escolhidas além do padrão e mantém a origem', () => {
  const todas = colunas('item');
  const adicionais = ['C170.ALIQ_PIS_QUANT', 'C170.ALIQ_COFINS_QUANT'];
  const padrao = colunasPadrao('item');
  expect(padrao).not.toEqual(expect.arrayContaining(adicionais));
  expect(colunasVisiveis('item', todas, ['periodo', ...adicionais, 'removida']).map((c) => c.id))
    .toEqual(['periodo', 'origemInclusao', ...adicionais]);
  expect(colunasVisiveis('item', todas, ['removida']).map((c) => c.id)).toEqual(padrao);
});
