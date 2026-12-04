import { centavos } from './dec';
import { normalizarNumero } from './util';
import { get, type Registro } from './modelo';

/** Campos em branco de uma importação fiscal não podem virar crédito ou débito implícito. */
export function pendenciaSpedFiscal(item: Registro, tributo: 'PIS' | 'COFINS'): boolean {
  const cst = get(item, `CST_${tributo}`);
  if (!cst || (cst === '98' && item.pai && get(item.pai, 'IND_OPER') === '0' && !centavos(get(item, `VL_BC_${tributo}`)))) return true;
  if (!/^(01|02|03|05|5[0-9]|6[0-6])$/.test(cst)) return false;
  const quantidade = cst === '03' || !!get(item, `ALIQ_${tributo}_QUANT`);
  const base = get(item, quantidade ? `QUANT_BC_${tributo}` : `VL_BC_${tributo}`);
  const aliquota = get(item, quantidade ? `ALIQ_${tributo}_QUANT` : `ALIQ_${tributo}`);
  const valor = get(item, `VL_${tributo}`);
  return !base || !aliquota || !valor || !(Number(normalizarNumero(aliquota)) > 0);
}
