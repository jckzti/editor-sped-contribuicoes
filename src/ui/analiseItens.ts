import { indices, usoAtual } from '../core/cadastros';
import { get, type Escrituracao } from '../core/modelo';
import { executar } from '../core/operacao';
import { copiarCadastro, incluirCadastro } from './inclusaoManual';

export const ANALISE_CADASTRO = {
  '0200': { chave: 'item', titulo: 'Análise Itens', codigo: 'Cód. item' },
  '0150': { chave: 'part', titulo: 'Análise Participantes', codigo: 'Cód. participante' },
  '0190': { chave: 'unid', titulo: 'Análise Unidades', codigo: 'Cód. unidade' },
} as const;
export type CadastroAnalisado = keyof typeof ANALISE_CADASTRO;

export function fontesItens(e: Escrituracao, tipo: CadastroAnalisado = '0200') {
  return [...indices(e).estabs].flatMap(([cnpj, cadastro]) => [...cadastro[ANALISE_CADASTRO[tipo].chave]].map(([codigo, item]) => {
    const unidade = tipo === '0200' ? cadastro.unid.get(get(item, 'UNID_INV')) : undefined;
    return {
      id: e.id, empresa: e.cnpj.slice(0, 8), periodo: e.periodo, cnpj, codigo, arquivo: e.nomeArquivo,
      tipo, item: copiarCadastro(tipo, item, new Map()),
      unidade: unidade ? copiarCadastro('0190', unidade, new Map()) : undefined,
    };
  }));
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
