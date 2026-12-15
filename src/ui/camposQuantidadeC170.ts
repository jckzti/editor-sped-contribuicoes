const CAMPOS = new Set([
  'C170.QUANT_BC_PIS', 'C170.ALIQ_PIS_QUANT', 'C170.QUANT_BC_COFINS', 'C170.ALIQ_COFINS_QUANT',
]);

export function zeroPorQuantidadeC170(id: string, valor: string): boolean {
  return CAMPOS.has(id) && /^0+(?:[,.]0+)?$/.test(valor.trim());
}
