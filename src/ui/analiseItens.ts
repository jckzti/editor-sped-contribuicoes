import { indices, usoAtual } from '../core/cadastros';
import { get, type Escrituracao } from '../core/modelo';
import { executar } from '../core/operacao';
import { copiarCadastro, incluirCadastro } from './inclusaoManual';

export function fontesItens(e: Escrituracao) {
  return [...indices(e).estabs].flatMap(([cnpj, cadastro]) => [...cadastro.item].map(([codigo, item]) => {
    const unidade = cadastro.unid.get(get(item, 'UNID_INV'));
    return {
      id: e.id, empresa: e.cnpj.slice(0, 8), periodo: e.periodo, cnpj, codigo, arquivo: e.nomeArquivo,
      item: copiarCadastro('0200', item, new Map()),
      unidade: unidade ? copiarCadastro('0190', unidade, new Map()) : undefined,
    };
  }));
}

type Fonte = ReturnType<typeof fontesItens>[number];

export function analisarItens(abertas: Escrituracao[], fontesSalvas: Fonte[]) {
  const fontes = new Map<string, Fonte[]>();
  for (const origem of [...abertas.flatMap(fontesItens), ...fontesSalvas]) {
    const chave = origem.empresa + '|' + origem.codigo;
    const grupo = fontes.get(chave) ?? [];
    grupo.push(origem);
    fontes.set(chave, grupo);
  }
  return abertas.flatMap((e) => {
    const cadastros = indices(e).estabs;
    const usos = usoAtual(e);
    return [...usos.porEstab].flatMap(([cnpj, uso]) => [...uso.item].flatMap((codigo) => {
      const cadastro = cadastros.get(cnpj);
      if (cadastro?.item.has(codigo)) return [];
      const origens = (fontes.get(e.cnpj.slice(0, 8) + '|' + codigo) ?? [])
        .filter((f) => f.cnpj !== cnpj || f.periodo !== e.periodo);
      return [{
        e, cnpj, codigo, origens,
        motivo: !cadastro?.r0140 ? 'Estabelecimento sem cadastro 0140.' : !origens.length ? 'Nenhum cadastro de origem encontrado.' : '',
      }];
    }));
  });
}

type Pendencia = ReturnType<typeof analisarItens>[number];

export function copiarItensConfirmados(selecionados: { pendencia: Pendencia; origem: Fonte }[]) {
  return executar('Análise Itens', () => {
    let incluidos = 0;
    for (const { pendencia, origem } of selecionados) {
      const { e, cnpj, codigo } = pendencia;
      const cadastro = indices(e).estabs.get(cnpj);
      if (cadastro?.item.has(codigo)) continue;
      if (pendencia.motivo || !pendencia.origens.includes(origem)) throw new Error('A origem selecionada está indisponível para o item ' + codigo + '.');
      const unidade = origem.item.UNID_INV;
      if (!cadastro?.unid.has(unidade)) {
        if (!origem.unidade) throw new Error('A unidade ' + unidade + ' do item ' + codigo + ' deve estar cadastrada no destino ou na origem.');
        incluirCadastro(e, cnpj, { tipo: '0190', valores: origem.unidade });
      }
      incluirCadastro(e, cnpj, { tipo: '0200', valores: origem.item });
      incluidos++;
    }
    return incluidos;
  });
}
