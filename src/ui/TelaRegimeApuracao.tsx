import { useState } from 'react';
import { filhosDe, get, listar, type Escrituracao, type Registro } from '../core/modelo';
import { alterar } from '../core/mutacao';
import { executar } from '../core/operacao';
import { cnpjLegivel, periodoLegivel } from './formato';

const CAMPOS = [
  { id: 'COD_INC_TRIB', rotulo: 'Incidência tributária', opcoes: {
    '1': 'Exclusivamente não cumulativo', '2': 'Exclusivamente cumulativo', '3': 'Não cumulativo e cumulativo',
  } },
  { id: 'IND_APRO_CRED', rotulo: 'Método de apropriação de créditos comuns', opcoes: {
    '1': 'Apropriação direta', '2': 'Rateio proporcional pela receita bruta',
  } },
  { id: 'COD_TIPO_CONT', rotulo: 'Tipo de contribuição apurada', opcoes: {
    '1': 'Exclusivamente à alíquota básica', '2': 'Alíquotas específicas',
  } },
  { id: 'IND_REG_CUM', rotulo: 'Critério do regime cumulativo', opcoes: {
    '1': 'Caixa consolidado (F500)', '2': 'Competência consolidada (F550)', '9': 'Competência detalhada (A, C, D e F)',
  } },
] satisfies { id: string; rotulo: string; opcoes: Record<string, string> }[];

type Alteracao0110 = { id: string; novo: string };

export function gravarRegimeApuracao(e: Escrituracao, registro: Registro, alteracoes: Alteracao0110[]) {
  executar('Alterar regime de apuração (0110)', () => {
    for (const { id, novo } of alteracoes) alterar(e, registro, id, novo);
  });
}

type Props = { escrituracoes: Escrituracao[]; versao: number; mudou: () => void };

export function TelaRegimeApuracao({ escrituracoes, versao, mudou }: Props) {
  const [id, setId] = useState(escrituracoes[0]?.id ?? '');
  const [mensagem, setMensagem] = useState('');
  const e = escrituracoes.find((m) => m.id === id) ?? escrituracoes[0];
  const registros = e ? listar(e, '0110') : [];
  return <section className="apuracao regime-apuracao">
    <label>Período da escrituração
      <select value={e?.id ?? ''} onChange={(ev) => { setId(ev.currentTarget.value); setMensagem(''); }}>
        {escrituracoes.map((m) => <option key={m.id} value={m.id}>{periodoLegivel(m.periodo)} · {cnpjLegivel(m.cnpj)}</option>)}
      </select>
    </label>
    {mensagem && <p role="status">{mensagem}</p>}
    {e && registros.length === 1
      ? <EditarRegime key={e.id + ':' + versao} e={e} registro={registros[0]} aoGravar={() => {
        setMensagem('Registro 0110 salvo para ' + periodoLegivel(e.periodo) + '.');
        mudou();
      }} />
      : <p>{registros.length ? 'O período contém mais de um registro 0110. Confira a escrituração.' : 'O período selecionado não tem registro 0110 para editar.'}</p>}
  </section>;
}

function EditarRegime({ e, registro, aoGravar }: { e: Escrituracao; registro: Registro; aoGravar: () => void }) {
  const [valores, setValores] = useState(() => Object.fromEntries(CAMPOS.map(({ id }) => [id, get(registro, id)])));
  const [revisar, setRevisar] = useState(false);
  const [erro, setErro] = useState('');
  const aplica = (id: string) => id !== 'IND_APRO_CRED' && id !== 'IND_REG_CUM'
    || (id === 'IND_APRO_CRED' ? ['1', '3'].includes(valores.COD_INC_TRIB) : valores.COD_INC_TRIB === '2');
  const alteracoes = CAMPOS.map(({ id, rotulo }) => ({
    id, rotulo, anterior: get(registro, id), novo: aplica(id) ? valores[id] : '',
  })).filter(({ anterior, novo }) => anterior !== novo);
  const valido = Object.hasOwn(CAMPOS[0].opcoes, valores.COD_INC_TRIB) &&
    CAMPOS.every(({ id, opcoes }) => !aplica(id) || !valores[id] || Object.hasOwn(opcoes, valores[id]));
  const temRateio = filhosDe(registro, '0111').length > 0;
  const usaRateio = aplica('IND_APRO_CRED') && valores.IND_APRO_CRED === '2';

  return <>
    <div className="regime-campos">
      {CAMPOS.map(({ id, rotulo, opcoes }) => <label key={id}>{rotulo}
        <small className="fraco">{id}{id === 'IND_REG_CUM' ? ' · Lucro presumido exclusivamente cumulativo' : ''}</small>
        <select value={aplica(id) ? valores[id] : ''} disabled={!aplica(id) || revisar} onChange={(ev) => {
          const valor = ev.currentTarget.value;
          setValores((atual) => ({ ...atual, [id]: valor }));
          setErro('');
        }}>
          <option value="">{aplica(id) ? 'Selecione' : 'Não se aplica'}</option>
          {aplica(id) && valores[id] && !Object.hasOwn(opcoes, valores[id]) && <option value={valores[id]}>{valores[id]} · Código inválido</option>}
          {Object.entries(opcoes).map(([codigo, descricao]) => <option key={codigo} value={codigo}>{codigo} · {descricao}</option>)}
        </select>
      </label>)}
    </div>
    {usaRateio && !temRateio &&
      <p className="aviso alerta">O período não tem o registro de receita bruta 0111 necessário ao recálculo por rateio proporcional.</p>}
    {!usaRateio && temRateio && alteracoes.some(({ id }) => id === 'COD_INC_TRIB' || id === 'IND_APRO_CRED') &&
      <p className="aviso alerta">O período tem um 0111. A edição grava apenas o 0110. Confira o registro de receita bruta para o regime escolhido.</p>}
    {revisar ? <section className="aviso info" aria-label="Revisão do registro 0110">
      <h2>Revisar alteração · {periodoLegivel(e.periodo)}</h2>
      <ul>{alteracoes.map(({ id, rotulo, anterior, novo }) =>
        <li key={id}>{rotulo}: {anterior || 'Em branco'} → {novo || 'Em branco'}</li>)}</ul>
      <p>A confirmação grava o registro 0110 neste período. Confira a apuração após salvar.</p>
      <div className="barra-secao envolve">
        <button onClick={() => setRevisar(false)}>Voltar</button>
        <button className="primario" onClick={() => {
          try {
            gravarRegimeApuracao(e, registro, alteracoes);
            aoGravar();
          } catch (motivo) { setErro((motivo as Error).message); }
        }}>Confirmar gravação</button>
      </div>
    </section> : <div className="barra-secao envolve">
      <button className="primario" disabled={!valido || !alteracoes.length} onClick={() => setRevisar(true)}>Revisar alteração</button>
    </div>}
    {erro && <p role="alert">{erro}</p>}
  </>;
}
