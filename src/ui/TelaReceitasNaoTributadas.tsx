import { useMemo, useState } from 'react';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { centavos } from '../core/dec';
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
  return <section className="receita-nt-painel">
    <div className="barra-secao envolve">
      <h3>CST {cst || '—'} · {DESCRICOES_CST[cst] ?? 'CST escriturado'}</h3>
      {podeEditar && <button className="primario" onClick={() => editar({ titulo, cst, pais })}>Incluir natureza</button>}
    </div>
    {detalhes.length ? <table className="tabela compacta" aria-label={titulo + ' · CST ' + cst}>
      <thead><tr><th scope="col">Natureza da receita</th><th scope="col" className="num">Receita (R$)</th><th scope="col">Ação</th></tr></thead>
      <tbody>{detalhes.map(({ natureza, complemento, valor, registro }, i) => {
        const descricao = naturezas[cst]?.[natureza];
        return <tr key={i}>
          <td>{natureza || 'Sem código'} · {descricao ?? (complemento || 'Descrição indisponível')}
            {descricao && complemento && complemento !== descricao && <div className="fraco">{complemento}</div>}
          </td>
          <td className="num">{brl(valor)}</td>
          <td>{podeEditar && registro?.pai && <button
            onClick={() => editar({ titulo, cst, pais: [registro.pai!], detalhe: registro })}>Editar</button>}</td>
        </tr>;
      })}</tbody>
      <tfoot><tr><th scope="row">Total do CST {cst} · {pais[0]?.reg}</th><td className="num">{brl(dados?.total ?? 0)}</td><td /></tr></tfoot>
    </table> : <p className="fraco">Nenhum detalhamento para este CST no mês.</p>}
  </section>;
}

function EditarNatureza({ e, alvo, fechar, confirmar }: { e: Escrituracao; alvo: Edicao; fechar: () => void; confirmar: () => void }) {
  const [indice, setIndice] = useState(0);
  const [natureza, setNatureza] = useState(alvo.detalhe ? get(alvo.detalhe, 'NAT_REC').trim() : Object.keys(naturezas[alvo.cst] ?? {})[0] ?? '');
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
  return <section className="receita-nt-painel" aria-labelledby="receita-nt-edicao">
    <h3 id="receita-nt-edicao">{revisao ? 'Revisão da gravação · ' + periodoLegivel(e.periodo) : titulo}</h3>
    {revisao ? <table className="tabela compacta">
      <thead><tr><th>Campo</th><th>Anterior</th><th>Novo</th></tr></thead>
      <tbody>
        <tr><th scope="row">Natureza da receita</th><td>{alvo.detalhe ? get(alvo.detalhe, 'NAT_REC') : '—'}</td><td>{natureza}</td></tr>
        <tr><th scope="row">Receita</th><td>{alvo.detalhe ? brl(centavos(get(alvo.detalhe, 'VL_REC'))) : '—'}</td><td>{brl(centavos(revisao.valor))}</td></tr>
        <tr><th scope="row">Total do {pai.reg} selecionado</th><td>{brl(centavos(get(pai, 'VL_TOT_REC')))}</td><td>{brl(centavos(revisao.total))}</td></tr>
      </tbody>
    </table> : <div className="receita-nt-campos">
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
      <label>Receita (R$)<input autoFocus value={valor} inputMode="decimal" onChange={(ev) => setValor(ev.currentTarget.value)} /></label>
    </div>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    <div className="receita-nt-acoes">
      <button onClick={revisao ? () => setRevisao(undefined) : fechar}>{revisao ? 'Voltar' : 'Cancelar'}</button>
      <button className="primario" onClick={() => processar(!!revisao)}>{revisao ? 'Confirmar gravação' : 'Revisar'}</button>
    </div>
  </section>;
}

export function TelaReceitasNaoTributadas({ escrituracoes, versao, mudou }: { escrituracoes: Escrituracao[]; versao: number; mudou: () => void }) {
  const [escolha, setEscolha] = useState('');
  const [alvo, setAlvo] = useState<Edicao>();
  const [tributo, setTributo] = useState<'pis' | 'cofins'>('pis');
  const [cst, setCst] = useState('');
  const [status, setStatus] = useState('');
  const ordenadas = useMemo(() => [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo)
    || a.cnpj.localeCompare(b.cnpj)), [escrituracoes]);
  const e = ordenadas.find((m) => m.id === escolha) ?? ordenadas.at(-1);
  const linhas = useMemo(() => e ? receitasNaoTributadas(e, true) : [], [e, versao]);
  const multiempresa = ordenadas.some((m) => m.cnpj !== e?.cnpj);
  const periodosRepetidos = new Set(ordenadas.map((m) => m.periodo)).size !== ordenadas.length;
  const disponiveis = linhas.filter((linha) => linha[tributo]);
  const ativa = disponiveis.find((linha) => linha.cst === cst) ?? disponiveis[0];
  const titulo = tributo === 'pis' ? 'PIS/Pasep · M410' : 'Cofins · M810';
  const limparEdicao = () => { setAlvo(undefined); setStatus(''); };

  if (!e) return <p className="fraco">Nenhum mês aberto.</p>;
  return <div className="apuracao receita-nt">
    <div className="barra-secao envolve">
      <label>Período
        <select value={e.id} onChange={(ev) => { setEscolha(ev.currentTarget.value); setCst(''); limparEdicao(); }}>
          {ordenadas.map((m) => <option key={m.id} value={m.id}>
            {periodoLegivel(m.periodo)}
            {multiempresa && ' · ' + cnpjLegivel(m.cnpj)}
            {periodosRepetidos && ' · ' + m.nomeArquivo}
          </option>)}
        </select>
      </label>
      <label>Contribuição
        <select value={tributo} onChange={(ev) => { setTributo(ev.currentTarget.value === 'pis' ? 'pis' : 'cofins'); limparEdicao(); }}>
          <option value="pis">PIS/Pasep · M410</option>
          <option value="cofins">Cofins · M810</option>
        </select>
      </label>
      {disponiveis.length > 1 && <label>CST
        <select value={ativa?.cst} onChange={(ev) => { setCst(ev.currentTarget.value); limparEdicao(); }}>
          {disponiveis.map((linha) => <option key={linha.cst} value={linha.cst}>{linha.cst || '—'} · {DESCRICOES_CST[linha.cst] ?? 'CST escriturado'}</option>)}
        </select>
      </label>}
    </div>
    {ativa ? <Detalhes titulo={titulo} cst={ativa.cst} dados={ativa[tributo]} editar={(edicao) => { setAlvo(edicao); setStatus(''); }} />
      : <p className="fraco">Nenhuma receita não tributada para esta contribuição no período.</p>}
    {alvo && <EditarNatureza key={ativa?.[tributo]?.detalhes.findIndex((linha) => linha.registro === alvo.detalhe)} e={e} alvo={alvo} fechar={limparEdicao}
      confirmar={() => { setAlvo(undefined); setStatus('Alteração gravada.'); mudou(); }} />}
    <p role="status">{status}</p>
  </div>;
}
