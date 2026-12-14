export type FiltroPeriodo = { ano?: string; mes?: string };

export function correspondePeriodo(periodo: string, filtro: FiltroPeriodo): boolean {
  const compacto = periodo.replace('-', '');
  return (!filtro.ano || compacto.slice(0, 4) === filtro.ano) &&
    (!filtro.mes || compacto.slice(4, 6) === filtro.mes);
}

export function selecionarVisiveis(marcados: string[], visiveis: Set<string>): string[] {
  if ([...visiveis].every((id) => marcados.includes(id))) {
    return marcados.filter((id) => !visiveis.has(id));
  }
  return [...new Set([...marcados, ...visiveis])];
}
