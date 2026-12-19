import { indices, usoAtual } from '../core/cadastros';
import { filhosDe, get, type Escrituracao } from '../core/modelo';
import { executar } from '../core/operacao';
import { normalizarCampo } from '../core/edicao';
import { periodoIso } from '../core/util';
import { codigoCadastro, copiarCadastro, incluirCadastro } from './inclusaoManual';

export const ANALISE_CADASTRO = {
  '0200': { chave: 'item', titulo: 'Análise Itens', codigo: 'Cód. item' },
  '0150': { chave: 'part', titulo: 'Análise Participantes', codigo: 'Cód. participante' },
  '0190': { chave: 'unid', titulo: 'Análise Unidades', codigo: 'Cód. unidade' },
} as const;
export type CadastroAnalisado = keyof typeof ANALISE_CADASTRO;

export function fontesItens(e: Escrituracao, tipo: CadastroAnalisado = '0200') {
  return [...indices(e).estabs].flatMap(([cnpj, cadastro]) => {
    const registros = tipo === '0190' ? [...cadastro.unid.values()] : cadastro.r0140 ? filhosDe(cadastro.r0140, tipo) : [];
    return registros.map((item) => {
      const codigo = get(item, codigoCadastro[tipo]);
      const unidade = tipo === '0200' ? cadastro.unid.get(get(item, 'UNID_INV')) : undefined;
      return {
        id: e.id, empresa: e.cnpj.slice(0, 8), periodo: e.periodo, cnpj, codigo, arquivo: e.nomeArquivo,
        tipo, item: copiarCadastro(tipo, item, new Map()),
        unidade: unidade ? copiarCadastro('0190', unidade, new Map()) : undefined,
      };
    });
  });
}

type Fonte = ReturnType<typeof fontesItens>[number];

export function analisarItens(abertas: Escrituracao[], fontesSalvas: Fonte[], tipo: CadastroAnalisado = '0200') {
  const fontes = new Map<string, Fonte[]>();
  for (const origem of [...abertas.flatMap((e) => fontesItens(e, tipo)), ...fontesSalvas.filter((f) => f.tipo === tipo)]) {
    const chave = origem.empresa + '|' + origem.codigo;
    const grupo = fontes.get(chave) ?? [];
    grupo.push(origem);
    fontes.set(chave, grupo);
  }
  return abertas.flatMap((e) => {
    const cadastros = indices(e).estabs;
    const usos = usoAtual(e);
    return [...usos.porEstab].flatMap(([cnpj, uso]) => [...uso[ANALISE_CADASTRO[tipo].chave]].flatMap((codigo) => {
      const cadastro = cadastros.get(cnpj);
      if (cadastro?.[ANALISE_CADASTRO[tipo].chave].has(codigo)) return [];
      const origens = (fontes.get(e.cnpj.slice(0, 8) + '|' + codigo) ?? [])
        .filter((f) => f.cnpj !== cnpj || f.periodo !== e.periodo);
      return [{
        e, cnpj, codigo, origens, tipo,
        motivo: !cadastro?.r0140 ? 'Estabelecimento sem cadastro 0140.' : !origens.length ? 'Nenhum cadastro de origem encontrado.' : '',
      }];
    }));
  });
}

type Pendencia = ReturnType<typeof analisarItens>[number];

function valorComparavel(fonte: Fonte, campo: string) {
  const bruto = fonte.item[campo] ?? '';
  const normal = normalizarCampo(fonte.tipo, campo, bruto);
  return 'valor' in normal ? normal.valor : bruto.trim();
}

export function camposDivergentes(pendencia: Pendencia) {
  const campos = [...new Set(pendencia.origens.flatMap((f) => Object.keys(f.item)))];
  return campos.filter((campo) => new Set(pendencia.origens.map((f) => valorComparavel(f, campo))).size > 1);
}

function origemMaisAntiga(pendencia: Pendencia): Fonte | undefined {
  if (pendencia.tipo === '0190' || pendencia.motivo || !pendencia.origens.length || camposDivergentes(pendencia).length) return;
  const cadastro = indices(pendencia.e).estabs.get(pendencia.cnpj);
  const disponiveis = pendencia.origens.filter((f) => pendencia.tipo !== '0200' || cadastro?.unid.has(f.item.UNID_INV) || !!f.unidade);
  return [...disponiveis].sort((a, b) => periodoIso(a.periodo).localeCompare(periodoIso(b.periodo)) ||
    a.cnpj.localeCompare(b.cnpj) || a.id.localeCompare(b.id))[0];
}

/** Copia os cadastros equivalentes em uma operação e mantém à vista os casos que exigem decisão. */
export function copiarCadastrosAutomaticos(pendencias: Pendencia[]) {
  const automaticos: { pendencia: Pendencia; origem: Fonte }[] = [];
  const restantes: Pendencia[] = [];
  for (const pendencia of pendencias) {
    const origem = origemMaisAntiga(pendencia);
    if (origem) automaticos.push({ pendencia, origem });
    else if (pendencia.tipo === '0200' && !pendencia.motivo && pendencia.origens.length && !camposDivergentes(pendencia).length) {
      restantes.push({ ...pendencia, motivo: 'Unidade de inventário sem cadastro no destino ou nas origens disponíveis.' });
    } else restantes.push(pendencia);
  }
  if (!automaticos.length) return { total: 0, pendencias: restantes };
  try {
    return { total: copiarItensConfirmados(automaticos), pendencias: restantes };
  } catch {
    // A operação em lote é revertida integralmente. Tenta cada cadastro para
    // que um dado inválido não interrompa as outras inclusões válidas.
    let total = 0;
    for (const selecionado of automaticos) {
      try { total += copiarItensConfirmados([selecionado]); }
      catch (erro) {
        restantes.push({ ...selecionado.pendencia, motivo: (erro as Error).message });
      }
    }
    return { total, pendencias: restantes };
  }
}

export function copiarItensConfirmados(selecionados: { pendencia: Pendencia; origem: Fonte }[]) {
  return executar(ANALISE_CADASTRO[selecionados[0]?.pendencia.tipo ?? '0200'].titulo, () => {
    let incluidos = 0;
    for (const { pendencia, origem } of selecionados) {
      const { e, cnpj, codigo, tipo } = pendencia;
      const cadastro = indices(e).estabs.get(cnpj);
      if (cadastro?.[ANALISE_CADASTRO[tipo].chave].has(codigo)) continue;
      if (pendencia.motivo || !pendencia.origens.includes(origem)) throw new Error('A origem selecionada está indisponível para o código ' + codigo + '.');
      const unidade = origem.item.UNID_INV;
      if (tipo === '0200' && !cadastro?.unid.has(unidade)) {
        if (!origem.unidade) throw new Error('A unidade ' + unidade + ' do item ' + codigo + ' deve estar cadastrada no destino ou na origem.');
        incluirCadastro(e, cnpj, { tipo: '0190', valores: origem.unidade });
      }
      incluirCadastro(e, cnpj, { tipo, valores: origem.item });
      incluidos++;
    }
    return incluidos;
  });
}
