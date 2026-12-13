import { useState } from 'react';
import { centavos, deEscala, paraEscala } from '../core/dec';
import { campoAlterado, get, idx, listar, type Escrituracao, type Registro } from '../core/modelo';
import { alterar } from '../core/mutacao';
import { executar } from '../core/operacao';
import { normalizarNumero } from '../core/util';
import { brl, cnpjLegivel, periodoLegivel } from './formato';

const CAMPOS_RATEIO = [
  ['REC_BRU_NCUM_TRIB_MI', 'Mercado interno tributado'],
  ['REC_BRU_NCUM_NT_MI', 'Mercado interno não tributado'],
  ['REC_BRU_NCUM_EXP', 'Exportação'],
  ['REC_BRU_CUM', 'Cumulativa'],
  ['REC_BRU_TOTAL', 'Receita total'],
] as const;

function ResumoRateio({ escrituracoes }: { escrituracoes: Escrituracao[] }) {
  const mostrarEmpresa = new Set(escrituracoes.map((e) => e.cnpj)).size > 1;
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  return (
    <div className="tabela-rolagem">
      <table className="tabela compacta">
        <caption>Receita bruta por mês · valores do 0111 em R$</caption>
        <thead><tr><th scope="col">Mês</th>{mostrarEmpresa && <th scope="col">Empresa</th>}
          {CAMPOS_RATEIO.map(([campo, rotulo]) => <th key={campo} scope="col" className="num">{rotulo}</th>)}
          <th scope="col">Situação</th>
        </tr></thead>
        <tbody>{ordenadas.map((e) => {
          const r = listar(e, '0111')[0];
          const ajustado = r && CAMPOS_RATEIO.some(([campo]) => campoAlterado(r, idx(r.reg, campo)));
          return <tr key={e.id}>
            <th scope="row">{periodoLegivel(e.periodo)}</th>
            {mostrarEmpresa && <td>{e.nome} ({cnpjLegivel(e.cnpj)})</td>}
            {CAMPOS_RATEIO.map(([campo]) => <td key={campo} className="num">{r ? brl(centavos(get(r, campo))) : '—'}</td>)}
            <td>{!r ? 'Sem registro 0111' : ajustado ? 'Ajustado' : 'Original'}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  );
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

type Props = {
  escrituracoes: Escrituracao[];
  versao: number;
  mudou: () => void;
  aoRecalcular: () => void;
};

export function TelaRateio({ escrituracoes, versao, mudou, aoRecalcular }: Props) {
  const [id, setId] = useState(escrituracoes[0]?.id ?? '');
  const [mensagem, setMensagem] = useState('');
  const e = escrituracoes.find((m) => m.id === id) ?? escrituracoes[0];
  const registros = e ? listar(e, '0111') : [];
  return <section className="apuracao regime-apuracao" data-tour="rateio-0111">
    {mensagem && <p role="status">{mensagem}</p>}
    <EditorRateio key={(e?.id ?? '') + ':' + versao} e={e} registro={registros.length === 1 ? registros[0] : undefined}
      escrituracoes={escrituracoes} aoSelecionar={(novo) => { setId(novo); setMensagem(''); }}
      aoGravar={() => { setMensagem('Registro 0111 salvo. A apuração precisa ser recalculada.'); mudou(); }}
      aoRecalcular={aoRecalcular} />
    <ResumoRateio escrituracoes={escrituracoes} />
  </section>;
}

function EditorRateio({ e, registro, escrituracoes, aoSelecionar, aoGravar, aoRecalcular }: {
  e?: Escrituracao; registro?: Registro; escrituracoes: Escrituracao[];
  aoSelecionar: (id: string) => void; aoGravar: () => void; aoRecalcular: () => void;
}) {
  const iniciais = PARCELAS.map(([campo]) => registro ? get(registro, campo) : '');
  const [entradas, setEntradas] = useState(iniciais);
  const [revisao, setRevisao] = useState(false);
  const [erro, setErro] = useState('');
  const alterado = entradas.some((valor, i) => valor !== iniciais[i]);
  let valores: Record<string, string> | undefined;
  let pendencia = '';
  if (registro) {
    try { valores = prepararValoresRateio(entradas); }
    catch (motivo) { pendencia = (motivo as Error).message; }
  }
  const alteracoes = registro && valores ? CAMPOS_RATEIO.filter(([campo]) => {
    const anterior = get(registro, campo);
    return anterior === '' || centavos(anterior) !== centavos(valores[campo]);
  }) : [];
  return <>
    <div className="barra-secao envolve">
      <label>Período da escrituração
        <select value={e?.id ?? ''} disabled={alterado || revisao} onChange={(ev) => aoSelecionar(ev.currentTarget.value)}>
          {escrituracoes.map((m) => <option key={m.id} value={m.id}>{periodoLegivel(m.periodo)} · {cnpjLegivel(m.cnpj)}</option>)}
        </select>
      </label>
      <button disabled={alterado || revisao || !escrituracoes.length} onClick={aoRecalcular}>Recalcular apuração</button>
    </div>
    {registro ? <>
      <h2>Receita bruta do período</h2>
      <div className="regime-campos">
        {PARCELAS.map(([campo, rotulo], i) => <label key={campo}>{rotulo}
          <input type="text" inputMode="decimal" value={entradas[i]} disabled={revisao} onChange={(ev) => {
            const valor = ev.currentTarget.value;
            setEntradas((atuais) => atuais.map((anterior, j) => i === j ? valor : anterior));
            setErro('');
          }} />
        </label>)}
      </div>
      <p><strong>Receita bruta total:</strong> <output>{valores ? brl(centavos(valores[TOTAL])) : '—'}</output></p>
      {pendencia && <p role="status">{pendencia}</p>}
      {alterado && <p className="fraco">Grave ou descarte as alterações para trocar de período ou recalcular.</p>}
      <p className="fraco">O recálculo usa o critério de receita bruta da empresa. O ajuste pela variação dos documentos pode substituir os valores salvos no 0111.</p>
      {revisao && valores && e ? <section className="aviso info" aria-label="Revisão do registro 0111">
        <h2>Revisar alteração · {periodoLegivel(e.periodo)}</h2>
        <table className="tabela compacta">
          <thead><tr><th>Campo</th><th>Valor gravado</th><th>Novo valor</th></tr></thead>
          <tbody>{alteracoes.map(([campo, rotulo]) => <tr key={campo}>
            <th scope="row">{rotulo}</th>
            <td>{get(registro, campo) ? brl(centavos(get(registro, campo))) : 'Em branco'}</td>
            <td>{brl(centavos(valores[campo]))}</td>
          </tr>)}</tbody>
        </table>
        <div className="barra-secao envolve">
          <button onClick={() => setRevisao(false)}>Voltar</button>
          <button className="primario" onClick={() => {
            try { gravarRateio(e, registro, entradas); aoGravar(); }
            catch (motivo) { setErro((motivo as Error).message); }
          }}>Confirmar gravação</button>
        </div>
      </section> : <div className="barra-secao envolve">
        <button disabled={!alterado} onClick={() => { setEntradas(iniciais); setErro(''); }}>Descartar alterações</button>
        <button className="primario" disabled={!alteracoes.length} onClick={() => setRevisao(true)}>Revisar alteração</button>
      </div>}
      {erro && <p role="alert">{erro}</p>}
    </> : <p>O período selecionado precisa ter um único registro 0111 para edição.</p>}
  </>;
}
