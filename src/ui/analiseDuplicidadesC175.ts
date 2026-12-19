import { linhaAnexada, linhasDe, type Linha } from '../core/linhas';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { grupoC175 } from './nfce';

export type GrupoDuplicidadeC175 = {
  periodo: string;
  cnpj: string;
  chave: string;
  linhas: Linha<'nfce'>[];
  mesmaCombinacao: boolean;
};

export function analisarDuplicidadesC175(escrituracoes: Escrituracao[]): GrupoDuplicidadeC175[] {
  const porNota = new Map<string | Registro, GrupoDuplicidadeC175>();
  for (const e of escrituracoes) {
    for (const linha of linhasDe(e, 'nfce')) {
      if (get(linha.doc, 'COD_MOD') !== '65' || !linha.est) continue;
      const cnpj = get(linha.est, 'CNPJ');
      const chave = get(linha.doc, 'CHV_NFE');
      const id = chave ? JSON.stringify([e.id, e.periodo, cnpj, chave]) : linha.doc;
      let grupo = porNota.get(id);
      if (!grupo) {
        grupo = { periodo: e.periodo, cnpj, chave, linhas: [], mesmaCombinacao: false };
        porNota.set(id, grupo);
      }
      grupo.linhas.push(linha);
    }
  }
  return [...porNota.values()].filter((grupo) => grupo.linhas.length > 1).map((grupo) => ({
    ...grupo,
    mesmaCombinacao: new Set(grupo.linhas.map(({ reg }) => grupoC175((campo) => get(reg, campo)))).size < grupo.linhas.length,
  }));
}

/** Valida novamente a seleção antes de remover somente os registros C175 marcados. */
export function prepararExclusaoDuplicidadesC175(grupos: GrupoDuplicidadeC175[], selecionados: ReadonlySet<Registro>) {
  const linhas = grupos.flatMap((g) => g.linhas.filter((l) => selecionados.has(l.reg)));
  if (!linhas.length || linhas.length !== selecionados.size) throw new Error('Selecione os registros da análise atual.');
  const notas = new Set(linhas.map((l) => l.doc));
  if (linhas.some((l) => l.reg.reg !== 'C175' || l.reg.pai !== l.doc || !linhaAnexada(l))) {
    throw new Error('A escrituração mudou. Abra a análise novamente.');
  }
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
