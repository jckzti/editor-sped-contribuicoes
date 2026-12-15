import { expect, it } from 'vitest';
import { codigosAjusteBlocoM } from './codigosAjusteBlocoM';

it('mostra os códigos de PIS e Cofins vigentes no período', () => {
  const listar = (periodo: string) => codigosAjusteBlocoM(periodo).map(({ codigo }) => codigo);
  expect(listar('201111')).toEqual(['01', '02', '03', '04', '05', '06']);
  expect(listar('202603')).toEqual(['01', '02', '03', '04', '05', '06', '25']);
  expect(listar('202604')).toEqual(['01', '02', '03', '04', '05', '06', '10', '11', '12', '25']);
});
