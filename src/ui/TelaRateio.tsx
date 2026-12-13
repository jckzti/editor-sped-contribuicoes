import { useState } from 'react';
import { centavos, deEscala, paraEscala } from '../core/dec';
import { campoAlterado, get, idx, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { alterar, inserir } from '../core/mutacao';
import { executar } from '../core/operacao';
import { normalizarNumero } from '../core/util';
import { CRITERIO_POR_ID } from './criterios';
import { brl, cnpjLegivel, periodoLegivel } from './formato';

const CAMPOS_RATEIO = [
  ['REC_BRU_NCUM_TRIB_MI', 'Mercado interno tributado · não cumulativo'],
  ['REC_BRU_NCUM_NT_MI', 'Mercado interno não tributado · não cumulativo'],
  ['REC_BRU_NCUM_EXP', 'Exportação · não cumulativa'],
  ['REC_BRU_CUM', 'Receita cumulativa'],
  ['REC_BRU_TOTAL', 'Receita bruta total'],
] as const;

const TITULOS_RESUMO = ['Interno tributado', 'Interno não tributado', 'Exportação', 'Cumulativa', 'Receita bruta total'];

function ResumoRateio({ escrituracoes }: { escrituracoes: Escrituracao[] }) {
  const mostrarEmpresa = new Set(escrituracoes.map((e) => e.cnpj)).size > 1;
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  return <section className="rateio-cartao">
    <h2>Resumo por período</h2>
    <div className="tabela-rolagem">
      <table className="tabela compacta rateio-resumo">
        <thead><tr><th scope="col">Período</th>{mostrarEmpresa && <th scope="col">Empresa</th>}
          {CAMPOS_RATEIO.map(([campo, rotulo], i) => <th key={campo} scope="col" className="num" title={rotulo}>{TITULOS_RESUMO[i]}</th>)}</tr></thead>
        <tbody>{ordenadas.map((e) => {
          const registros = listar(e, '0111');
          const r = registros.length === 1 ? registros[0] : undefined;
          const ajustado = r && CAMPOS_RATEIO.some(([campo]) => campoAlterado(r, idx(r.reg, campo)));
          const situacao = registros.length > 1 ? 'Mais de um registro 0111' : !r ? 'Sem registro 0111' : r.estado === 'novo' ? 'Incluído' : ajustado ? 'Ajustado' : '';
          return <tr key={e.id}>
            <th scope="row">{periodoLegivel(e.periodo)}{situacao && <small className="fraco rateio-situacao">{situacao}</small>}</th>
            {mostrarEmpresa && <td>{e.nome} ({cnpjLegivel(e.cnpj)})</td>}
            {CAMPOS_RATEIO.map(([campo]) => <td key={campo} className="num">{r ? brl(centavos(get(r, campo))) : '—'}</td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

const PARCELAS = CAMPOS_RATEIO.slice(0, 4);
const TOTAL = 'REC_BRU_TOTAL';

export function prepararValoresRateio(entradas: string[]) {
  const valores = PARCELAS.map(([campo], i) => {
    const valor = normalizarNumero(entradas[i]);
    if (!valor || !/^\d+(?:[.]\d{0,2})?$/.test(valor)) {
      throw new Error('Informe as quatro parcelas com valores não negativos e até duas casas decimais.');
    }
    return [campo, paraEscala(valor, 2)] as const;
  });
  const total = valores.reduce((soma, [, valor]) => soma + valor, 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('O total excede o limite de valores do editor.');
  return Object.fromEntries([...valores, [TOTAL, total] as const].map(([campo, valor]) => [campo, deEscala(valor, 2)]));
}

export function gravarRateio(e: Escrituracao, registro: Registro, entradas: string[]) {
  const valores = prepararValoresRateio(entradas);
  executar('Alterar receita bruta do rateio (0111)', () => {
    for (const [campo, valor] of Object.entries(valores)) alterar(e, registro, campo, valor);
  });
}

function paiParaIncluirRateio(e: Escrituracao) {
  const registros = listar(e, '0110');
  if (registros.length !== 1 || listar(e, '0111').length) return undefined;
  const [pai] = registros;
  return ['1', '3'].includes(get(pai, 'COD_INC_TRIB')) && get(pai, 'IND_APRO_CRED') === '2' ? pai : undefined;
}

export function incluirRateio(e: Escrituracao, entradas: string[]) {
  const pai = paiParaIncluirRateio(e);
  if (!pai) throw new Error('Para incluir o 0111, o período precisa estar sem esse registro e ter um único 0110 com rateio proporcional.');
  const valores = prepararValoresRateio(entradas);
  executar('Incluir receita bruta do rateio (0111)', () => inserir(e, pai, novoRegistro('0111', valores)));
}

type Props = {
  escrituracoes: Escrituracao[];
  versao: number;
  mudou: () => void;
  aoRecalcular: () => boolean;
  criterioDaEmpresa?: (cnpj: string) => 'manter' | 'ajustar-pelo-delta' | undefined;
};

export function TelaRateio({ escrituracoes, versao, mudou, aoRecalcular, criterioDaEmpresa }: Props) {
  const [id, setId] = useState<string>();
  const [mensagem, setMensagem] = useState('');
  const e = escrituracoes.find((m) => m.id === id)
    ?? escrituracoes.find((m) => listar(m, '0111').length === 1) ?? escrituracoes[0];
  const registros = e ? listar(e, '0111') : [];
  const criterio = e && criterioDaEmpresa?.(e.cnpj);
  const rotuloCriterio = CRITERIO_POR_ID.receitaBruta0111.opcoes.find(({ valor }) => valor === criterio)?.rotulo;
  return <section className="apuracao regime-apuracao rateio-0111" data-tour="rateio-0111">
    {mensagem && <p role="status">{mensagem}</p>}
    <EditorRateio key={(e?.id ?? '') + ':' + versao} e={e} registro={registros.length === 1 ? registros[0] : undefined}
      escrituracoes={escrituracoes} aoSelecionar={(novo) => { setId(novo); setMensagem(''); }}
      aoGravar={() => {
        setMensagem('Registro 0111 ' + (registros.length ? 'alterado' : 'incluído') + '. A apuração precisa ser recalculada.');
        mudou();
      }}
      rotuloCriterio={rotuloCriterio} aoRecalcular={() => {
        setMensagem('');
        if (aoRecalcular()) setMensagem('Apuração recalculada. Confira os valores do 0111 no resumo por período.');
      }} />
    <ResumoRateio escrituracoes={escrituracoes} />
  </section>;
}

function EditorRateio({ e, registro, escrituracoes, aoSelecionar, aoGravar, aoRecalcular, rotuloCriterio }: {
  e?: Escrituracao; registro?: Registro; escrituracoes: Escrituracao[];
  rotuloCriterio?: string;
  aoSelecionar: (id: string) => void; aoGravar: () => void; aoRecalcular: () => void;
}) {
  const iniciais = PARCELAS.map(([campo]) => registro && get(registro, campo) ? brl(centavos(get(registro, campo))) : '');
  const [editando, setEditando] = useState(false);
  const [entradas, setEntradas] = useState(iniciais);
  const [revisao, setRevisao] = useState(false);
  const [erro, setErro] = useState('');
  const podeIncluir = !registro && !!e && !!paiParaIncluirRateio(e);
  const tituloRevisao = registro ? 'Revisar alteração' : 'Revisar inclusão';
  let valores: Record<string, string> | undefined;
  let pendencia = '';
  if (editando) {
    try { valores = prepararValoresRateio(entradas); }
    catch (motivo) { pendencia = (motivo as Error).message; }
  }
  const alteracoes = valores ? CAMPOS_RATEIO.filter(([campo]) => {
    if (!registro) return true;
    const anterior = get(registro, campo);
    return anterior === '' || centavos(anterior) !== centavos(valores[campo]);
  }) : [];
  return <>
    <div className="barra-secao envolve rateio-barra">
      <label>Período da escrituração
        <select value={e?.id ?? ''} disabled={editando} onChange={(ev) => aoSelecionar(ev.currentTarget.value)}>
          {escrituracoes.map((m) => <option key={m.id} value={m.id}>{periodoLegivel(m.periodo)} · {cnpjLegivel(m.cnpj)}{listar(m, '0111').length === 0 ? ' · Sem 0111' : ''}</option>)}
        </select>
      </label>
      <button className="primario" disabled={editando || podeIncluir || !escrituracoes.length} onClick={aoRecalcular}>Recalcular apuração</button>
    </div>
    {rotuloCriterio && <p className="rateio-criterio">Critério da empresa · <strong>{rotuloCriterio}</strong></p>}
    <section className="rateio-cartao">
      <h2>Receita bruta do período</h2>
      {!editando ? (
        registro ? <button onClick={() => setEditando(true)}>Editar valores</button>
          : podeIncluir ? <>
            <p className="aviso alerta">O período usa rateio proporcional, mas ainda não tem registro 0111.</p>
            <button className="primario" onClick={() => setEditando(true)}>Incluir 0111</button>
          </> : <p>{e && listar(e, '0111').length > 1
            ? 'Há mais de um registro 0111 neste período. Confira a escrituração antes de editar.'
            : 'Este período está sem 0111. Para incluir, confira se há um único 0110 com rateio proporcional.'}</p>
      ) : <>
        {!registro && <p>Informe as quatro parcelas. Use 0,00 quando não houver receita naquela categoria.</p>}
        <div className="regime-campos">
          {PARCELAS.map(([campo, rotulo], i) => <label key={campo}>{rotulo}
            <input type="text" inputMode="decimal" value={entradas[i]} disabled={revisao} onChange={(ev) => {
              const valor = ev.currentTarget.value;
              setEntradas((atuais) => atuais.map((anterior, j) => i === j ? valor : anterior));
              setErro('');
            }} />
          </label>)}
        </div>
        <div className="rateio-total"><strong>Receita bruta total</strong><output>{valores ? brl(centavos(valores[TOTAL])) : '—'}</output></div>
        {pendencia && (registro || entradas.some(Boolean)) && <p role="status">{pendencia}</p>}
        {!revisao && <div className="rateio-acoes">
          <button onClick={() => { setEntradas(iniciais); setErro(''); setEditando(false); }}>Cancelar</button>
          <button className="primario" disabled={!alteracoes.length} onClick={() => setRevisao(true)}>{tituloRevisao}</button>
        </div>}
      </>}
    </section>
    {revisao && valores && e && <section className="rateio-cartao" aria-label="Revisão do registro 0111">
      <h2>{tituloRevisao} · {periodoLegivel(e.periodo)}</h2>
      <table className="tabela compacta">
        <thead><tr><th>Campo</th><th>Valor gravado</th><th>Novo valor</th></tr></thead>
        <tbody>{alteracoes.map(([campo, rotulo]) => <tr key={campo}>
          <th scope="row">{rotulo}</th>
          <td>{registro && get(registro, campo) ? brl(centavos(get(registro, campo))) : '—'}</td>
          <td>{brl(centavos(valores[campo]))}</td>
        </tr>)}</tbody>
      </table>
      <div className="rateio-acoes">
        <button onClick={() => setRevisao(false)}>Voltar</button>
        <button className="primario" onClick={() => {
          try {
            if (registro) gravarRateio(e, registro, entradas);
            else incluirRateio(e, entradas);
            aoGravar();
          } catch (motivo) { setErro((motivo as Error).message); }
        }}>Confirmar gravação</button>
      </div>
    </section>}
    {erro && <p role="alert">{erro}</p>}
  </>;
}
