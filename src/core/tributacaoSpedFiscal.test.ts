import { expect, it } from 'vitest';
import { inserirFilho, novoRegistro, set } from './modelo';
import { temPendenciaSpedFiscal } from './tributacaoSpedFiscal';

it('aceita alíquotas por quantidade zeradas em item C170 com tributação percentual completa', () => {
  const nota = novoRegistro('C100', { IND_OPER: '0', COD_SIT: '00' });
  const item = novoRegistro('C170', {
    CST_PIS: '50', VL_BC_PIS: '239,20', ALIQ_PIS: '1,65', VL_PIS: '3,95',
    CST_COFINS: '50', VL_BC_COFINS: '239,20', ALIQ_COFINS: '7,60', VL_COFINS: '18,18',
    ALIQ_PIS_QUANT: '0', ALIQ_COFINS_QUANT: '0,00',
  });
  item.origemInclusao = 'sped-fiscal';
  inserirFilho(nota, item);
  expect(temPendenciaSpedFiscal(item)).toBe(false);

  set(item, 'VL_COFINS', '');
  expect(temPendenciaSpedFiscal(item)).toBe(true);
  set(item, 'VL_COFINS', '18,18');
  set(item, 'ALIQ_PIS_QUANT', '1');
  expect(temPendenciaSpedFiscal(item)).toBe(true);
  set(item, 'ALIQ_PIS_QUANT', '0,00');
  set(item, 'CST_PIS', '03');
  set(item, 'QUANT_BC_PIS', '10');
  expect(temPendenciaSpedFiscal(item)).toBe(true);
});

it.each(['0', '0,00', ''])('aceita alíquota por quantidade %j com CST 53 percentual', (aliquota) => {
  const nota = novoRegistro('C100', { IND_OPER: '0', COD_SIT: '00' });
  const item = novoRegistro('C170', {
    CST_PIS: '53', VL_BC_PIS: '103,64', ALIQ_PIS: '1,65', VL_PIS: '1,71',
    CST_COFINS: '53', VL_BC_COFINS: '103,64', ALIQ_COFINS: '7,60', VL_COFINS: '7,88',
    ALIQ_PIS_QUANT: aliquota, ALIQ_COFINS_QUANT: aliquota,
  });
  inserirFilho(nota, item);
  expect(temPendenciaSpedFiscal(item)).toBe(false);
  item.origemInclusao = 'sped-fiscal';
  expect(temPendenciaSpedFiscal(item)).toBe(false);
});
