import { Fragment, useMemo, useState } from 'react';
import type { Escrituracao } from '../core/modelo';
import { brl, cnpjLegivel, periodoLegivel } from './formato';
import { receitasNaoTributadas, type DetalheReceita } from './receitasNaoTributadas';
import catalogo from './naturezasReceita.json';

const DESCRICOES_CST: Readonly<Record<string, string>> = {
  '04': 'Revenda monofásica', '05': 'Substituição tributária', '06': 'Alíquota zero',
  '07': 'Isenção', '08': 'Sem incidência', '09': 'Suspensão',
};
const naturezas: Readonly<Record<string, Readonly<Record<string, string>>>> = catalogo.descricoes;

function Detalhes({ titulo, cst, detalhes = [] }: { titulo: string; cst: string; detalhes?: DetalheReceita[] }) {
  return <section>
    <h4>{titulo}</h4>
    {detalhes.length ? <table className="tabela compacta" aria-label={titulo + ' · CST ' + cst}>
      <thead><tr><th scope="col">Natureza da receita</th><th scope="col" className="num">Receita</th></tr></thead>
      <tbody>{detalhes.map(({ natureza, complemento, valor }, i) => {
        const descricao = naturezas[cst]?.[natureza];
        return <tr key={i}>
          <td>{natureza || 'Sem código'} · {descricao ?? (complemento || 'Descrição indisponível')}
            {descricao && complemento && complemento !== descricao && <div className="fraco">{complemento}</div>}
          </td>
          <td className="num">{brl(valor)}</td>
        </tr>;
      })}</tbody>
    </table> : <p className="fraco">Nenhum registro para este CST no mês.</p>}
  </section>;
}

export function TelaReceitasNaoTributadas({ escrituracoes, versao }: { escrituracoes: Escrituracao[]; versao: number }) {
  const [escolha, setEscolha] = useState('');
  const [aberto, setAberto] = useState<string>();
  const ordenadas = useMemo(() => [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo)
    || a.cnpj.localeCompare(b.cnpj)), [escrituracoes]);
  const e = ordenadas.find((m) => m.id === escolha) ?? ordenadas.at(-1);
  const linhas = useMemo(() => e ? receitasNaoTributadas(e) : [], [e, versao]);
  const multiempresa = ordenadas.some((m) => m.cnpj !== e?.cnpj);
  const periodosRepetidos = new Set(ordenadas.map((m) => m.periodo)).size !== ordenadas.length;
  const totalPis = linhas.reduce((soma, linha) => soma + (linha.pis?.total ?? 0), 0);
  const totalCofins = linhas.reduce((soma, linha) => soma + (linha.cofins?.total ?? 0), 0);

  if (!e) return <p className="fraco">Nenhum mês aberto.</p>;
  return <div className="apuracao">
    <div className="barra-secao envolve">
      <label>Mês{' '}
        <select value={e.id} onChange={(ev) => { setEscolha(ev.currentTarget.value); setAberto(undefined); }}>
          {ordenadas.map((m) => <option key={m.id} value={m.id}>
            {periodoLegivel(m.periodo)}
            {multiempresa && ' · ' + cnpjLegivel(m.cnpj)}
            {periodosRepetidos && ' · ' + m.nomeArquivo}
          </option>)}
        </select>
      </label>
    </div>
    <div className="cartoes">
      <div className="cartao"><span className="rotulo">PIS/Pasep (M400)</span><strong className="num">{brl(totalPis)}</strong></div>
      <div className="cartao"><span className="rotulo">Cofins (M800)</span><strong className="num">{brl(totalCofins)}</strong></div>
    </div>
    {linhas.length ? <div className="tabela-rolagem" role="region" aria-label="Receitas não tributadas por CST" tabIndex={0}>
      <table className="tabela compacta">
        <caption className="fraco">Valores em R$ para {periodoLegivel(e.periodo)}</caption>
        <thead><tr><th scope="col">CST</th><th scope="col">Descrição</th>
          <th scope="col" className="num">PIS/Pasep</th><th scope="col" className="num">Cofins</th></tr></thead>
        <tbody>{linhas.map(({ cst, pis, cofins }) => {
          const expandido = aberto === cst;
          return <Fragment key={cst}>
            <tr>
              <th scope="row"><button type="button" className="ligacao" aria-expanded={expandido}
                aria-label={cst ? 'Detalhar CST ' + cst : 'Detalhar receita sem CST'}
                onClick={() => setAberto(expandido ? undefined : cst)}>{cst || '—'} {expandido ? '▾' : '▸'}</button></th>
              <td>{DESCRICOES_CST[cst] ?? (cst ? 'CST escriturado' : 'Sem CST identificado')}</td>
              <td className="num">{pis ? brl(pis.total) : '—'}</td>
              <td className="num">{cofins ? brl(cofins.total) : '—'}</td>
            </tr>
            {expandido && <tr><td colSpan={4} className="receita-cst-detalhes">
              <div>
                <Detalhes titulo="PIS/Pasep · M410" cst={cst} detalhes={pis?.detalhes} />
                <Detalhes titulo="Cofins · M810" cst={cst} detalhes={cofins?.detalhes} />
              </div>
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div> : <p className="fraco">Nenhuma receita não tributada escriturada no mês selecionado.</p>}
  </div>;
}
