import tabelas from './tabelas.json';
import { normalizarNumero } from './util';
import { get, leiaute, type Registro } from './modelo';

export const REGISTROS_FISCAIS_REVISAVEIS = { item: 'C170', frete: 'D100', energia: 'C500' } as const;
export type TipoPendenciaSpedFiscal = keyof typeof REGISTROS_FISCAIS_REVISAVEIS;

export function temPendenciaSpedFiscal(r: Registro): boolean {
  if (r.origemInclusao !== 'sped-fiscal') return false;
  if (r.reg === 'C170') {
    return !!r.pai && !['02', '03', '04', '05'].includes(get(r.pai, 'COD_SIT'))
      && (pendenciaSpedFiscal(r, 'PIS') || pendenciaSpedFiscal(r, 'COFINS'));
  }
  return (r.reg === 'C500' || r.reg === 'D100')
    && (pendenciaDocumentoSpedFiscal(r, 'PIS') || pendenciaDocumentoSpedFiscal(r, 'COFINS'));
}

function cst98Zerado(r: Registro, tributo: 'PIS' | 'COFINS'): boolean {
  const zero = (campo: string) => /^-?0+(?:\.0+)?$/.test(normalizarNumero(get(r, campo)) ?? '');
  if (![`VL_BC_${tributo}`, `ALIQ_${tributo}`, `VL_${tributo}`].every(zero)) return false;
  return r.reg !== 'C170' || [`QUANT_BC_${tributo}`, `ALIQ_${tributo}_QUANT`].every((campo) => !get(r, campo).trim() || zero(campo));
}

export function pendenciaDocumentoSpedFiscal(doc: Registro, tributo: 'PIS' | 'COFINS'): boolean {
  if (['02', '03', '04', '05'].includes(get(doc, 'COD_SIT'))) return false;
  const frete = doc.reg === 'D100';
  const reg = frete ? (tributo === 'PIS' ? 'D101' : 'D105') : (tributo === 'PIS' ? 'C501' : 'C505');
  const parcelas = doc.filhos.filter((r) => r.reg === reg);
  const naturezas = leiaute.registros[reg].campos.find((c) => c.nome === 'IND_NAT_FRT')?.valores ?? {};
  return !parcelas.length || parcelas.some((r) => {
    const cst = get(r, `CST_${tributo}`);
    if (!Object.hasOwn(tabelas.cst, cst) || (frete && !Object.hasOwn(naturezas, get(r, 'IND_NAT_FRT'))) || !get(r, 'VL_ITEM')) return true;
    if (cst === '98') return (frete && get(doc, 'IND_OPER') !== '0') || !cst98Zerado(r, tributo);
    if (!/^5\d$|^6[0-6]$/.test(cst)) return false;
    const naturezaBase = get(r, 'NAT_BC_CRED');
    return !Object.hasOwn(tabelas.natBcCred, naturezaBase) || !get(r, `VL_BC_${tributo}`) || !get(r, `VL_${tributo}`)
      || !(Number(normalizarNumero(get(r, `ALIQ_${tributo}`))) > 0);
  });
}

/** Campos em branco de uma importação fiscal não podem virar crédito ou débito implícito. */
export function pendenciaSpedFiscal(item: Registro, tributo: 'PIS' | 'COFINS'): boolean {
  const cst = get(item, `CST_${tributo}`);
  if (!cst) return true;
  if (cst === '98' && item.pai && get(item.pai, 'IND_OPER') === '0') return !cst98Zerado(item, tributo);
  if (!/^(01|02|03|05|5[0-9]|6[0-6])$/.test(cst)) return false;
  const aliquotaQuantidade = get(item, `ALIQ_${tributo}_QUANT`).trim();
  const zeroQuantidade = /^-?0+(?:\.0+)?$/.test(normalizarNumero(aliquotaQuantidade) ?? '');
  const quantidade = cst === '03' || (!!aliquotaQuantidade && !zeroQuantidade);
  const base = get(item, quantidade ? `QUANT_BC_${tributo}` : `VL_BC_${tributo}`);
  const aliquota = get(item, quantidade ? `ALIQ_${tributo}_QUANT` : `ALIQ_${tributo}`);
  const valor = get(item, `VL_${tributo}`);
  return !base || !aliquota || !valor || !(Number(normalizarNumero(aliquota)) > 0);
}
