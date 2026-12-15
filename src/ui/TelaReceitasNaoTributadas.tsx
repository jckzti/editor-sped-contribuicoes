import { useState } from 'react';
import { centavos } from '../core/dec';
import { filhosDe, get, listar, type Escrituracao, type Registro } from '../core/modelo';
import { Dialogo } from './Dialogo';
import { cstReceita, excluirReceita, gravarDetalheReceita, gravarPrincipal, prepararDetalheReceita,
  prepararPrincipal, totalAposExclusao } from './editarReceitaNaoTributada';
import { brl, cnpjLegivel, periodoLegivel } from './formato';
import catalogo from './naturezasReceita.json';

const CSTS: Readonly<Record<string, string>> = {
  '04': 'Revenda monofásica', '05': 'Substituição tributária', '06': 'Alíquota zero',
  '07': 'Isenção', '08': 'Sem incidência', '09': 'Suspensão',
};
const naturezas: Readonly<Record<string, Readonly<Record<string, string>>>> = catalogo.descricoes;
const moeda = (v: string) => brl(centavos(v));
type Principal = 'M400' | 'M800';
type Alvo = { pai?: Registro; detalhe?: Registro; filho?: boolean; excluir?: boolean };

function EditarReceita({ e, reg, alvo, fechar, confirmou }: {
  e: Escrituracao; reg: Principal; alvo: Alvo; fechar: () => void; confirmou: (registro?: Registro) => void;
}) {
  const { pai, detalhe, filho, excluir } = alvo;
  const registro = filho ? detalhe : pai;
  const campoCodigo = filho ? 'NAT_REC' : cstReceita(reg);
  const campoValor = filho ? 'VL_REC' : 'VL_TOT_REC';
  const nomeCodigo = filho ? 'Natureza da receita' : 'CST';
  const nomeValor = filho ? 'Receita (R$)' : 'Receita bruta (R$)';
  const opcoes = filho && pai ? naturezas[get(pai, cstReceita(reg))] ?? {} : CSTS;
  const valorAtual = (campo: string) => registro ? get(registro, campo) : '';
  const [codigo, setCodigo] = useState(valorAtual(campoCodigo));
  const [valor, setValor] = useState(registro ? moeda(valorAtual(campoValor)) : '');
  const [conta, setConta] = useState(valorAtual('COD_CTA'));
  const [descricao, setDescricao] = useState(valorAtual('DESC_COMPL'));
  const [revisao, setRevisao] = useState<string[][]>();
  const [erro, setErro] = useState('');
  const tipoFilho = reg === 'M400' ? 'M410' : 'M810';
  const qtd = pai && !filho ? filhosDe(pai, tipoFilho).length : 0;
  const titulo = (excluir ? 'Excluir' : registro ? 'Editar' : 'Incluir') + ' · ' + (filho ? tipoFilho : reg);

  const processar = () => {
    setErro('');
    try {
      if (excluir && pai) {
        excluirReceita(e, pai, detalhe);
        confirmou(filho ? pai : undefined);
      } else if (revisao) {
        if (filho && pai) gravarDetalheReceita(e, pai, detalhe, codigo, valor, conta, descricao);
        else gravarPrincipal(e, reg, pai, codigo, valor, conta, descricao);
        confirmou(pai ?? listar(e, reg).find((r) => get(r, cstReceita(reg)) === codigo && get(r, 'COD_CTA') === conta.trim()));
      } else {
        const detalheRev = filho && pai ? prepararDetalheReceita(e, pai, detalhe, codigo, valor, conta, descricao) : undefined;
        const principal = !detalheRev ? prepararPrincipal(e, reg, pai, codigo, valor, conta, descricao) : undefined;
        const linhas = [
          [nomeCodigo, valorAtual(campoCodigo), codigo],
          [nomeValor, registro ? moeda(valorAtual(campoValor)) : '', moeda(detalheRev?.valor ?? principal!.VL_TOT_REC)],
          ['Conta contábil', valorAtual('COD_CTA'), detalheRev?.conta ?? principal!.COD_CTA],
          ['Descrição complementar', valorAtual('DESC_COMPL'), detalheRev?.complemento ?? principal!.DESC_COMPL],
        ];
        if (detalheRev && pai) linhas.push(['Total do ' + reg, moeda(get(pai, 'VL_TOT_REC')), moeda(detalheRev.total)]);
        setRevisao(linhas);
      }
    } catch (ex) { setErro((ex as Error).message); }
  };

  return <Dialogo titulo={titulo} aoFechar={fechar} rodape={<>
    <button type="button" onClick={revisao ? () => setRevisao(undefined) : fechar}>{revisao ? 'Voltar' : 'Cancelar'}</button>
    <button type="button" className="primario" onClick={processar}>
      {excluir ? 'Confirmar exclusão' : revisao ? 'Confirmar gravação' : 'Revisar'}
    </button>
  </>}>
    <p>Período {periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
    {excluir ? <p>Excluir {filho ? 'a natureza' : 'o CST'} {valorAtual(campoCodigo)}?
      {qtd > 0 && <> A exclusão inclui {qtd} natureza(s) vinculada(s).</>}
      {pai && detalhe && <> Novo total do {reg} após a exclusão: {moeda(totalAposExclusao(pai, detalhe))}.</>}
    </p> : revisao ? <table className="tabela compacta">
      <thead><tr><th>Campo</th><th>Anterior</th><th>Novo</th></tr></thead>
      <tbody>{revisao.map(([nome, antes, depois]) => <tr key={nome}><th scope="row">{nome}</th><td>{antes || '—'}</td><td>{depois || '—'}</td></tr>)}</tbody>
    </table> : <div className="receita-nt-campos">
      <label>{nomeCodigo}<select value={codigo} onChange={(ev) => setCodigo(ev.currentTarget.value)}>
        <option value="">Selecione</option>
        {codigo && !Object.hasOwn(opcoes, codigo) && <option value={codigo}>{codigo}</option>}
        {Object.entries(opcoes).map(([id, nome]) => <option key={id} value={id}>{id} · {nome}</option>)}
      </select></label>
      <label>{nomeValor}<input inputMode="decimal" value={valor} onChange={(ev) => setValor(ev.currentTarget.value)} /></label>
      <label>Conta contábil<input value={conta} onChange={(ev) => setConta(ev.currentTarget.value)} /></label>
      <label>Descrição complementar<input value={descricao} onChange={(ev) => setDescricao(ev.currentTarget.value)} /></label>
    </div>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
  </Dialogo>;
}

export function TelaReceitasNaoTributadas({ escrituracoes, versao, mudou }: { escrituracoes: Escrituracao[]; versao: number; mudou: () => void }) {
  const [escolha, setEscolha] = useState('');
  const [reg, setReg] = useState<Principal>('M400');
  const [selecionado, setSelecionado] = useState<Registro>();
  const [alvo, setAlvo] = useState<Alvo>();
  const [status, setStatus] = useState('');
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  const e = ordenadas.find((m) => m.id === escolha) ?? ordenadas.at(-1);
  if (!e) return <p className="fraco">Nenhum mês aberto.</p>;

  const pais = listar(e, reg);
  const pai = selecionado && pais.includes(selecionado) ? selecionado : pais[0];
  const tipoFilho = reg === 'M400' ? 'M410' : 'M810';
  const cst = pai ? get(pai, cstReceita(reg)) : '';
  const detalhes = pai ? filhosDe(pai, tipoFilho) : [];
  const total = detalhes.reduce((soma, f) => soma + centavos(get(f, 'VL_REC')), 0);
  const diferenca = pai ? centavos(get(pai, 'VL_TOT_REC')) - total : 0;
  const limpar = () => { setSelecionado(undefined); setAlvo(undefined); setStatus(''); };
  return <div className="apuracao receita-nt">
    <div className="barra-secao envolve">
      <label>Período <select value={e.id} onChange={(ev) => { setEscolha(ev.currentTarget.value); limpar(); }}>
        {ordenadas.map((m) => <option key={m.id} value={m.id}>{periodoLegivel(m.periodo)} · {cnpjLegivel(m.cnpj)}
          {ordenadas.some((outro) => outro !== m && outro.periodo === m.periodo && outro.cnpj === m.cnpj) && ' · ' + m.nomeArquivo}
        </option>)}
      </select></label>
      <label>Contribuição <select value={reg} onChange={(ev) => { setReg(ev.currentTarget.value === 'M400' ? 'M400' : 'M800'); limpar(); }}>
        <option value="M400">PIS/Pasep · M400 e M410</option><option value="M800">Cofins · M800 e M810</option>
      </select></label>
    </div>
    <section className="receita-nt-painel">
      <div className="barra-secao envolve"><h3>Receitas por CST · {reg}</h3>
        <button type="button" className="primario" onClick={() => setAlvo({})}>Incluir registro</button></div>
      {pais.length ? <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>CST</th><th className="num">Receita bruta (R$)</th><th>Conta contábil</th><th>Descrição complementar</th><th>Ações</th></tr></thead>
        <tbody>{pais.map((r, i) => {
          const codigo = get(r, cstReceita(reg));
          return <tr key={i}><th scope="row"><button type="button" className="ligacao" aria-pressed={pai === r}
            onClick={() => setSelecionado(r)}>{codigo || '—'} · {CSTS[codigo] ?? 'CST escriturado'}</button></th>
            <td className="num">{moeda(get(r, 'VL_TOT_REC'))}</td><td>{get(r, 'COD_CTA') || '—'}</td><td>{get(r, 'DESC_COMPL') || '—'}</td>
            <td><button type="button" onClick={() => setAlvo({ pai: r })}>Editar</button>{' '}
              <button type="button" onClick={() => setAlvo({ pai: r, excluir: true })}>Excluir</button></td></tr>;
        })}</tbody>
      </table></div> : <p className="fraco">Nenhuma receita não tributada no período.</p>}
    </section>
    {pai && <section className="receita-nt-painel">
      <div className="barra-secao envolve"><h3>Naturezas da receita · {tipoFilho} · CST {cst || '—'}</h3>
        <button type="button" className="primario" disabled={!naturezas[cst]} onClick={() => setAlvo({ pai, filho: true })}>Incluir natureza</button></div>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Natureza da receita</th><th className="num">Receita (R$)</th><th>Conta contábil</th><th>Descrição complementar</th><th>Ações</th></tr></thead>
        <tbody>{detalhes.map((detalhe, i) => {
          const codigo = get(detalhe, 'NAT_REC');
          return <tr key={i}><td>{codigo} {naturezas[cst]?.[codigo] ?? ''}</td><td className="num">{moeda(get(detalhe, 'VL_REC'))}</td>
            <td>{get(detalhe, 'COD_CTA') || '—'}</td><td>{get(detalhe, 'DESC_COMPL') || '—'}</td>
            <td><button type="button" onClick={() => setAlvo({ pai, detalhe, filho: true })}>Editar</button>{' '}
              <button type="button" onClick={() => setAlvo({ pai, detalhe, filho: true, excluir: true })}>Excluir</button></td></tr>;
        })}</tbody>
        <tfoot><tr><th scope="row">Total das naturezas</th><td className="num">{brl(total)}</td><td colSpan={3} /></tr></tfoot>
      </table></div>
      {diferenca !== 0 && <p className="fraco">Diferença entre a receita bruta e a soma das naturezas: {brl(diferenca)}.</p>}
    </section>}
    {alvo && <EditarReceita key={e.id + ':' + versao} e={e} reg={reg} alvo={alvo} fechar={() => setAlvo(undefined)}
      confirmou={(r) => { setAlvo(undefined); setSelecionado(r); setStatus('Alteração gravada.'); mudou(); }} />}
    <p role="status">{status}</p>
  </div>;
}
