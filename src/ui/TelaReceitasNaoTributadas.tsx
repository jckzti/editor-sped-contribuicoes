import { Fragment, useMemo, useState } from 'react';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { centavos } from '../core/dec';
import { Dialogo } from './Dialogo';
import { gravarDetalheReceita, prepararDetalheReceita } from './editarReceitaNaoTributada';
import { brl, cnpjLegivel, periodoLegivel } from './formato';
import { receitasNaoTributadas, type ReceitaTributo } from './receitasNaoTributadas';
import catalogo from './naturezasReceita.json';

const DESCRICOES_CST: Readonly<Record<string, string>> = {
  '04': 'Revenda monofásica', '05': 'Substituição tributária', '06': 'Alíquota zero',
  '07': 'Isenção', '08': 'Sem incidência', '09': 'Suspensão',
};
const naturezas: Readonly<Record<string, Readonly<Record<string, string>>>> = catalogo.descricoes;

type Edicao = { titulo: string; cst: string; pais: Registro[]; detalhe?: Registro };

function Detalhes({ titulo, cst, dados, editar }: { titulo: string; cst: string; dados?: ReceitaTributo; editar: (alvo: Edicao) => void }) {
  const detalhes = dados?.detalhes ?? [];
  const pais = dados?.pais ?? [];
  const podeEditar = pais.length > 0 && !!naturezas[cst];
  return <section>
    <div className="barra-secao envolve">
      <h4>{titulo}</h4>
      {podeEditar && <button onClick={() => editar({ titulo, cst, pais })}>Incluir natureza</button>}
    </div>
    {detalhes.length ? <table className="tabela compacta" aria-label={titulo + ' · CST ' + cst}>
      <thead><tr><th scope="col">Natureza da receita</th><th scope="col" className="num">Receita</th><th scope="col">Ação</th></tr></thead>
      <tbody>{detalhes.map(({ natureza, complemento, valor, registro }, i) => {
        const descricao = naturezas[cst]?.[natureza];
        return <tr key={i}>
          <td>{natureza || 'Sem código'} · {descricao ?? (complemento || 'Descrição indisponível')}
            {descricao && complemento && complemento !== descricao && <div className="fraco">{complemento}</div>}
          </td>
          <td className="num">{brl(valor)}</td>
          <td>{podeEditar && registro?.pai && <button className="ligacao"
            onClick={() => editar({ titulo, cst, pais: [registro.pai!], detalhe: registro })}>Editar</button>}</td>
        </tr>;
      })}</tbody>
    </table> : <p className="fraco">Nenhum detalhamento para este CST no mês.</p>}
  </section>;
}

function EditarNatureza({ e, alvo, fechar, confirmar }: { e: Escrituracao; alvo: Edicao; fechar: () => void; confirmar: () => void }) {
  const [indice, setIndice] = useState(0);
  const [natureza, setNatureza] = useState(alvo.detalhe ? get(alvo.detalhe, 'NAT_REC').trim() : '');
  const [valor, setValor] = useState(alvo.detalhe ? brl(centavos(get(alvo.detalhe, 'VL_REC'))) : '');
  const [revisao, setRevisao] = useState<ReturnType<typeof prepararDetalheReceita>>();
  const [erro, setErro] = useState('');
  const pai = alvo.pais[indice];
  const titulo = alvo.detalhe ? 'Editar natureza' : 'Incluir natureza';
  const processar = (gravar: boolean) => {
    try {
      setErro('');
      if (gravar) {
        gravarDetalheReceita(e, pai, alvo.detalhe, natureza, valor);
        confirmar();
      } else setRevisao(prepararDetalheReceita(e, pai, alvo.detalhe, natureza, valor));
    } catch (motivo) { setErro((motivo as Error).message); }
  };
  return <Dialogo titulo={titulo} subtitulo={alvo.titulo + ' · ' + periodoLegivel(e.periodo) + ' · CST ' + alvo.cst}
    aoFechar={fechar} rodape={<>
      <button onClick={revisao ? () => setRevisao(undefined) : fechar}>{revisao ? 'Voltar' : 'Cancelar'}</button>
      <button className="primario" onClick={() => processar(!!revisao)}>{revisao ? 'Confirmar gravação' : 'Revisar alteração'}</button>
    </>}>
    {revisao ? <table className="tabela compacta">
      <thead><tr><th>Campo</th><th>Anterior</th><th>Novo</th></tr></thead>
      <tbody>
        <tr><th scope="row">Natureza da receita</th><td>{alvo.detalhe ? get(alvo.detalhe, 'NAT_REC') : '—'}</td><td>{natureza}</td></tr>
        <tr><th scope="row">Receita</th><td>{alvo.detalhe ? brl(centavos(get(alvo.detalhe, 'VL_REC'))) : '—'}</td><td>{brl(centavos(revisao.valor))}</td></tr>
        <tr><th scope="row">Total do {pai.reg} selecionado</th><td>{brl(centavos(get(pai, 'VL_TOT_REC')))}</td><td>{brl(centavos(revisao.total))}</td></tr>
      </tbody>
    </table> : <div className="regime-campos">
      {alvo.pais.length > 1 && <label>Registro principal
        <select value={indice} onChange={(ev) => setIndice(Number(ev.currentTarget.value))}>
          {alvo.pais.map((r, i) => <option key={i} value={i}>{r.reg} {i + 1} · {brl(centavos(get(r, 'VL_TOT_REC')))}{get(r, 'COD_CTA') && ' · Conta ' + get(r, 'COD_CTA')}</option>)}
        </select>
      </label>}
      <label>Natureza da receita
        <select value={natureza} onChange={(ev) => setNatureza(ev.currentTarget.value)}>
          <option value="">Selecione</option>
          {Object.entries(naturezas[alvo.cst] ?? {}).map(([id, descricao]) => <option key={id} value={id}>{id} · {descricao}</option>)}
        </select>
      </label>
      <label>Receita (R$)<input value={valor} inputMode="decimal" onChange={(ev) => setValor(ev.currentTarget.value)} /></label>
    </div>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
  </Dialogo>;
}

export function TelaReceitasNaoTributadas({ escrituracoes, versao, mudou }: { escrituracoes: Escrituracao[]; versao: number; mudou: () => void }) {
  const [escolha, setEscolha] = useState('');
  const [alvo, setAlvo] = useState<Edicao>();
  const [aberto, setAberto] = useState<string>();
  const ordenadas = useMemo(() => [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo)
    || a.cnpj.localeCompare(b.cnpj)), [escrituracoes]);
  const e = ordenadas.find((m) => m.id === escolha) ?? ordenadas.at(-1);
  const linhas = useMemo(() => e ? receitasNaoTributadas(e, true) : [], [e, versao]);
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
                <Detalhes titulo="PIS/Pasep · M410" cst={cst} dados={pis} editar={setAlvo} />
                <Detalhes titulo="Cofins · M810" cst={cst} dados={cofins} editar={setAlvo} />
              </div>
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div> : <p className="fraco">Nenhuma receita não tributada escriturada no mês selecionado.</p>}
    {alvo && <EditarNatureza e={e} alvo={alvo} fechar={() => setAlvo(undefined)} confirmar={() => { setAlvo(undefined); mudou(); }} />}
  </div>;
}
