import { linhaAnexada, linhasDe, valorExibicao, type Linha } from '../core/linhas';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { grupoC175 } from './nfce';
import { centavosRapido } from '../core/util';

export type GrupoDuplicidadeC175 = {
  periodo: string;
  cnpj: string;
  chave: string;
  linhas: Linha<'nfce'>[];
  mesmaCombinacao: boolean;
};

export function analisarDuplicidadesC175(escrituracoes: Escrituracao[]): GrupoDuplicidadeC175[] {
  const porNota = new Map<string | Registro, Map<number, GrupoDuplicidadeC175>>();
  for (const e of escrituracoes) {
    for (const linha of linhasDe(e, 'nfce')) {
      if (get(linha.doc, 'COD_MOD') !== '65' || !linha.est) continue;
      const cnpj = get(linha.est, 'CNPJ');
      const chave = get(linha.doc, 'CHV_NFE');
      const id = chave ? JSON.stringify([e.id, e.periodo, cnpj, chave]) : linha.doc;
      const valor = get(linha.reg, 'VL_OPR');
      const centavos = centavosRapido(valor);
      if (!/^\d+(?:[,.]\d{1,2}0*)?$/.test(valor.trim()) || !Number.isSafeInteger(centavos)) continue;
      let valores = porNota.get(id);
      if (!valores) porNota.set(id, valores = new Map());
      let grupo = valores.get(centavos);
      if (!grupo) {
        grupo = { periodo: e.periodo, cnpj, chave, linhas: [], mesmaCombinacao: false };
        valores.set(centavos, grupo);
      }
      grupo.linhas.push(linha);
    }
  }
  return [...porNota.values()].flatMap((valores) => [...valores.values()]).filter((grupo) => grupo.linhas.length > 1).map((grupo) => ({
    ...grupo,
    mesmaCombinacao: new Set(grupo.linhas.map(({ reg }) => grupoC175((campo) => get(reg, campo)))).size < grupo.linhas.length,
  }));
}

/** Seleciona em todas as páginas do filtro, preservando um C175 de cada valor e nota. */
export function selecionarOrigemC175(grupos: GrupoDuplicidadeC175[], anteriores: ReadonlySet<Registro>, origem: string) {
  const selecionados = new Set(anteriores);
  let pulados = 0;
  for (const grupo of grupos) {
    const candidatos = grupo.linhas.filter((l) => valorExibicao(l, 'origemInclusao') === origem && !selecionados.has(l.reg));
    if (!candidatos.length) continue;
    const novos = new Set(candidatos.map((l) => l.reg));
    const marcado = (r: Registro) => selecionados.has(r) || novos.has(r);
    if (grupo.linhas.every((l) => marcado(l.reg)) || candidatos.some((l) => !l.doc.filhos.some((r) => r.reg === 'C175' && !marcado(r)))) {
      pulados += candidatos.length;
      continue;
    }
    for (const { reg } of candidatos) selecionados.add(reg);
  }
  return { selecionados, pulados };
}
/** Valida novamente a seleção antes de remover somente os registros C175 marcados. */
export function prepararExclusaoDuplicidadesC175(grupos: GrupoDuplicidadeC175[], selecionados: ReadonlySet<Registro>) {
  const linhas = grupos.flatMap((g) => g.linhas.filter((l) => selecionados.has(l.reg)));
  if (!linhas.length || linhas.length !== selecionados.size) throw new Error('Selecione os registros da análise atual.');
  const notas = new Set(linhas.map((l) => l.doc));
  if (linhas.some((l) => l.reg.reg !== 'C175' || l.reg.pai !== l.doc || !linhaAnexada(l))) {
    throw new Error('A escrituração mudou. Abra a análise novamente.');
  }
  if (grupos.some((g) => g.linhas.every((l) => selecionados.has(l.reg)))) throw new Error('Mantenha pelo menos um C175 de cada grupo de mesmo valor.');
  if ([...notas].some((nota) => !nota.filhos.some((r) => r.reg === 'C175' && !selecionados.has(r)))) {
    throw new Error('Mantenha pelo menos um C175 em cada nota.');
  }
  return linhas;
}

export function excluirDuplicidadesC175(grupos: GrupoDuplicidadeC175[], selecionados: ReadonlySet<Registro>) {
  const linhas = prepararExclusaoDuplicidadesC175(grupos, selecionados);
  return executar('Excluir duplicidades selecionadas de C175', () => {
    for (const linha of linhas) remover(linha.e, linha.reg);
    return linhas.length;
  });
}
