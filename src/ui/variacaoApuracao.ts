import type { ResumoTributo } from '../core/apuracao/contrato';

export const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const INDICADORES_VARIACAO = {
  credito: 'Crédito disponível',
  contribuicao: 'Contribuição apurada',
  naoCumulativo: 'A recolher não cumulativo',
  cumulativo: 'A recolher cumulativo',
} as const;
export type IndicadorVariacao = keyof typeof INDICADORES_VARIACAO;

export function creditoTotal(t: ResumoTributo): number {
  return t.creditos.reduce((s, c) => s + c.disponivel, 0);
}

export function valorIndicador(t: ResumoTributo, indicador: IndicadorVariacao): number {
  switch (indicador) {
    case 'credito': return creditoTotal(t);
    case 'contribuicao': return t.contribuicaoNaoCumulativa + t.contribuicaoCumulativa;
    case 'naoCumulativo': return t.aRecolherNaoCumulativo;
    case 'cumulativo': return t.aRecolherCumulativo;
  }
}

type Componente = { rotulo: string; antes: number; depois: number };

export function comporVariacao(o: ResumoTributo, a: ResumoTributo, indicador: IndicadorVariacao): Componente[] {
  const totais = (rotulo: string, ler: (t: ResumoTributo) => number) => ({ rotulo, antes: ler(o), depois: ler(a) });
  const credito = (rotulo: string, ler: (c: ResumoTributo['creditos'][number]) => number) =>
    totais(rotulo, (t) => t.creditos.reduce((s, c) => s + ler(c), 0));
  const naoCumulativa = totais('Contribuição não cumulativa', (t) => t.contribuicaoNaoCumulativa);
  const cumulativa = totais('Contribuição cumulativa', (t) => t.contribuicaoCumulativa);
  if (indicador === 'contribuicao') return [naoCumulativa, cumulativa];

  let componentes: Componente[];
  if (indicador === 'credito') {
    componentes = [
      credito('Crédito apurado', (c) => c.credito),
      credito('Ajustes de acréscimo', (c) => c.ajustesAcrescimo),
      credito('Ajustes de redução', (c) => -c.ajustesReducao),
      credito('Crédito diferido', (c) => -(c.diferido ?? 0)),
    ];
  } else {
    const nc = indicador === 'naoCumulativo';
    componentes = nc ? [
      naoCumulativa,
      totais('Créditos do mês descontados', (t) => -t.creditoDescontado),
      totais('Créditos de meses anteriores descontados', (t) => -t.creditoDescontadoAnteriores),
    ] : [cumulativa];
    componentes.push(
      totais('Retenções', (t) => -((nc ? t.deducoes?.retencaoNaoCumulativa : t.deducoes?.retencaoCumulativa) ?? 0)),
      totais('Outras deduções', (t) => -((nc ? t.deducoes?.outrasNaoCumulativas : t.deducoes?.outrasCumulativas) ?? 0)),
    );
  }
  const diferenca = {
    rotulo: 'Diferença entre o total escriturado e os componentes acima',
    antes: valorIndicador(o, indicador) - componentes.reduce((s, c) => s + c.antes, 0),
    depois: valorIndicador(a, indicador) - componentes.reduce((s, c) => s + c.depois, 0),
  };
  if (diferenca.antes || diferenca.depois) componentes.push(diferenca);
  return componentes.filter((c) => c.antes || c.depois);
}

type Grupo = { codigo: string; aliquota: string; base: number; valor: number };

export function compararTipos(o: ResumoTributo, a: ResumoTributo, credito: boolean) {
  const agrupar = (resumo: ResumoTributo) => {
    const grupos = new Map<string, Grupo>();
    const linhas = credito
      ? resumo.creditos.map((c) => ({ codigo: c.codCred, aliquota: c.aliquota, base: c.base, valor: c.disponivel }))
      : resumo.contribuicoes.map((c) => ({ codigo: c.codCont, aliquota: c.aliquota, base: c.base, valor: c.contribuicao }));
    for (const linha of linhas) {
      const chave = JSON.stringify([linha.codigo, linha.aliquota]);
      const grupo = grupos.get(chave);
      if (grupo) {
        grupo.base += linha.base;
        grupo.valor += linha.valor;
      } else grupos.set(chave, linha);
    }
    return grupos;
  };
  const antes = agrupar(o);
  const depois = agrupar(a);
  return [...new Set([...antes.keys(), ...depois.keys()])].sort().map((chave) => ({
    chave, antes: antes.get(chave), depois: depois.get(chave),
  }));
}
