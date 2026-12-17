import { useState } from 'react';
import { centavos, fmtCentavos } from '../core/dec';
import { get, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import { excluirSaldo, gravarSaldo, lerSaldoCredor, prepararCamposSaldo, SALDOS_CALCULADOS, saldoCredorEditado, TIPOS_CREDITO, totaisSaldo, type RegistroSaldo } from '../core/saldosCredores';
import { Dialogo } from './Dialogo';
import { ImportarPlanilhaSaldo } from './ImportarPlanilhaSaldo';
import { brl, cnpjLegivel, periodoLegivel } from './formato';

const COLUNAS = [
  ['credito', 'Valor do crédito'],
  ['utilizadoAnterior', 'Utilizado em meses anteriores'],
  ['saldoAnterior', 'Saldo Anterior'],
  ['utilizadoMes', 'Utilizado no mês'],
  ['ressarcimento', 'Pedido de ressarcimento no mês'],
  ['saldo', 'Saldo a utilizar'],
] as const;
const ROTULOS: Record<string, string> = {
  PER_APU_CRED: 'Período de apuração do crédito',
  ORIG_CRED: 'Origem do crédito',
  CNPJ_SUC: 'CNPJ do cedente do crédito',
  COD_CRED: 'Tipo do crédito',
  VL_CRED_APU: 'Crédito apurado no período',
  VL_CRED_EXT_APU: 'Crédito extemporâneo',
  VL_TOT_CRED_APU: 'Total do crédito apurado',
  VL_CRED_DESC_PA_ANT: 'Desconto em períodos de apuração anteriores',
  VL_CRED_PER_PA_ANT: 'Ressarcimento em períodos anteriores',
  VL_CRED_DCOMP_PA_ANT: 'Compensação intermediária em períodos anteriores',
  SD_CRED_DISP_EFD: 'Saldo disponível neste período',
  VL_CRED_DESC_EFD: 'Desconto no mês da escrituração',
  VL_CRED_PER_EFD: 'Ressarcimento neste período',
  VL_CRED_DCOMP_EFD: 'Compensação intermediária neste período',
  VL_CRED_TRANS: 'Crédito transferido por sucessão',
  VL_CRED_OUT: 'Crédito utilizado por outras formas',
  SLD_CRED_FIM: 'Saldo para períodos futuros',
};

export function FormularioSaldo({ e, tributo, registro, aoFechar, mudou }: {
  e: Escrituracao; tributo: RegistroSaldo; registro?: Registro; aoFechar: () => void; mudou: () => void;
}) {
  const campos = leiaute.registros[tributo].campos.slice(1);
  const [dados, setDados] = useState<Record<string, string>>(() => Object.fromEntries(
    campos.filter(({ nome }) => !(SALDOS_CALCULADOS as readonly string[]).includes(nome)).map(({ nome }) => {
      if (!registro) return [nome, nome === 'ORIG_CRED' ? '01' : nome === 'VL_CRED_DESC_PA_ANT' ? '0,00' : ''];
      const valor = get(registro, nome);
      return [nome, nome === 'PER_APU_CRED' ? valor.slice(0, 2) + '/' + valor.slice(2) : valor];
    }),
  ));
  const [erro, setErro] = useState('');
  const [revisao, setRevisao] = useState<'gravar' | 'excluir'>();
  const titulo = (registro ? 'Editar' : 'Incluir') + ' · ' + (tributo === '1100' ? 'PIS/Pasep (1100)' : 'Cofins (1500)');
  const periodo = dados.PER_APU_CRED.trim().replace('/', '');
  const creditoDoMes = periodo.slice(2) + periodo.slice(0, 2) === e.periodo || periodo === e.periodo.slice(0, 4) + '-' + e.periodo.slice(4);
  const calculados: Record<string, number> = totaisSaldo(dados);
  const mudar = (c: string, v: string) => {
    setErro('');
    setDados((d) => creditoDoMes && c === 'VL_CRED_DESC_EFD'
      ? { ...d, VL_CRED_DESC_PA_ANT: v, VL_CRED_DESC_EFD: '' }
      : { ...d, [c]: v, ...(c === 'ORIG_CRED' && v === '01' ? { CNPJ_SUC: '' } : {}) });
  };
  const aplicar = () => {
    try {
      if (revisao === 'excluir' && registro) {
        excluirSaldo(e, tributo, registro);
        mudou();
      } else {
        const valores = prepararCamposSaldo(e, tributo, dados);
        if (!revisao) { setRevisao('gravar'); return; }
        if (gravarSaldo(e, tributo, valores, registro)) mudou();
      }
      aoFechar();
    } catch (ex) { setErro((ex as Error).message); }
  };
  return <Dialogo titulo={titulo} tamanho="largo" aoFechar={aoFechar} rodape={<>
    {registro && !revisao && <button type="button" onClick={() => { setErro(''); setRevisao('excluir'); }}>Excluir registro</button>}
    <button type="button" onClick={() => revisao ? setRevisao(undefined) : aoFechar()}>{revisao ? 'Voltar' : 'Cancelar'}</button>
    <button type="button" className="primario" onClick={aplicar}>
      {revisao === 'excluir' ? 'Confirmar exclusão' : revisao ? 'Confirmar gravação' : 'Revisar'}
    </button>
  </>}>
    <p><strong>Mês da escrituração</strong> · {periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
    {revisao === 'excluir' ? <p>Excluir o crédito {dados.COD_CRED} de {dados.PER_APU_CRED} desta escrituração?{registro?.filhos.length ? " Os registros detalhados vinculados também serão excluídos." : ""}</p>
      : <div className="saldo-credor-campos">
        {campos.map(({ nome, valores, obrig }) => {
          const opcoes = nome === 'COD_CRED' ? TIPOS_CREDITO : valores;
          const id = 'saldo-' + nome;
          const anteriorInaplicavel = creditoDoMes && nome === 'VL_CRED_DESC_PA_ANT';
          const descontoDoMes = creditoDoMes && nome === 'VL_CRED_DESC_EFD';
          const descontoEfd = centavos(dados.VL_CRED_DESC_EFD);
          // No mês de origem, o leiaute registra o desconto do próprio crédito no campo 09.
          const valor = descontoDoMes
            ? descontoEfd ? fmtCentavos(centavos(dados.VL_CRED_DESC_PA_ANT) + descontoEfd) : dados.VL_CRED_DESC_PA_ANT
            : dados[nome];
          const calculado = Object.hasOwn(calculados, nome);
          return <div className="saldo-credor-campo" key={nome}>
            <label htmlFor={id}>{ROTULOS[nome]}{(obrig === 'S' || descontoDoMes) && !calculado && !anteriorInaplicavel ? ' *' : ''}</label>
            {anteriorInaplicavel ? <output id={id}>—</output> : calculado ? <output id={id}>{brl(calculados[nome])}</output> : revisao
              ? <span id={id}>{valor || '—'}</span> : opcoes
                ? <select id={id} value={dados[nome]} onChange={(ev) => mudar(nome, ev.currentTarget.value)}>
                  <option value="">Selecione</option>
                  {dados[nome] && !Object.hasOwn(opcoes, dados[nome]) && <option value={dados[nome]}>{dados[nome]}</option>}
                  {Object.entries(opcoes).map(([c, v]) => <option key={c} value={c}>{c} · {v}</option>)}
                </select>
                : <input id={id} type="text" inputMode={nome.startsWith('VL_') ? 'decimal' : 'numeric'}
                  placeholder={nome === 'PER_APU_CRED' ? 'MM/AAAA' : nome.startsWith('VL_') ? '0,00' : undefined}
                  disabled={nome === 'CNPJ_SUC' && dados.ORIG_CRED !== '02'}
                  value={valor} onChange={(ev) => mudar(nome, ev.currentTarget.value)} />}
          </div>;
        })}
      </div>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
  </Dialogo>;
}


export function TelaSaldosCredores({ escrituracoes, mudou }: { escrituracoes: Escrituracao[]; mudou: () => void }) {
  const [mes, setMes] = useState('');
  const [tributo, setTributo] = useState<'1100' | '1500'>('1100');
  const [acao, setAcao] = useState<'incluir' | 'importar'>();
  const [editar, setEditar] = useState<Registro | null>(null);
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  const e = ordenadas.find((x) => x.id === mes) ?? ordenadas[ordenadas.length - 1];
  if (!e) return <p className="fraco">Nenhum mês carregado.</p>;
  const identificar = new Set(ordenadas.map((x) => x.periodo)).size < ordenadas.length;
  const variasEmpresas = ordenadas.some((x) => x.cnpj !== e.cnpj);
  const linhas = listar(e, tributo).map((r, i) => ({ r, i, saldo: lerSaldoCredor(e, r) }))
    .sort((a, b) => a.saldo.periodo.localeCompare(b.saldo.periodo) || a.saldo.codigo.localeCompare(b.saldo.codigo));
  return <div className="apuracao" data-tour="saldos-credores">
    <div className="barra-secao envolve">
      <label>Mês da escrituração{' '}<select value={e.id} onChange={(ev) => { setMes(ev.currentTarget.value); setEditar(null); }}>
        {ordenadas.map((x) => <option key={x.id} value={x.id}>
          {periodoLegivel(x.periodo)}{variasEmpresas && ' · ' + x.nome + ' (' + cnpjLegivel(x.cnpj) + ')'}{identificar && ' · ' + x.nomeArquivo}
        </option>)}
      </select></label>
      <label>Tributo{' '}<select value={tributo} onChange={(ev) => { setTributo(ev.currentTarget.value === '1500' ? '1500' : '1100'); setEditar(null); }}>
        <option value="1100">PIS/Pasep (1100)</option><option value="1500">Cofins (1500)</option>
      </select></label>
      <button type="button" className="primario" onClick={() => setAcao('incluir')}>Incluir</button>
      <button type="button" onClick={() => setAcao('importar')}>Importar planilha própria</button>
    </div>
    {saldoCredorEditado(e) && <div className="aviso alerta" role="status">Este mês tem edição manual de saldo. O recálculo pode refazer créditos do próprio período e preserva os valores manuais de origem anterior, atualizando o desconto e o saldo final.</div>}
    {linhas.length ? <div className="tabela-rolagem" role="region" aria-label="Saldos credores do mês" tabIndex={0}>
      <table className="tabela compacta">
        <thead><tr>
          <th scope="col">Período do crédito</th><th scope="col">Tipo do crédito</th>
          {COLUNAS.map(([campo, rotulo]) => <th key={campo} scope="col" className="num">{rotulo}</th>)}
          <th scope="col">Ação</th>
        </tr></thead>
        <tbody>{linhas.map(({ r, i, saldo }) => <tr key={i}>
          <th scope="row">{periodoLegivel(saldo.periodo)}</th>
          <td>{saldo.codigo} · {TIPOS_CREDITO[saldo.codigo] ?? 'Descrição indisponível'}</td>
          {COLUNAS.map(([campo]) => <td key={campo} className="num">{brl(saldo[campo])}</td>)}
          <td><button type="button" aria-label={'Editar crédito ' + saldo.codigo + ' de ' + periodoLegivel(saldo.periodo)} onClick={() => setEditar(r)}>Editar</button></td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>Total do mês</th>
          {COLUNAS.map(([campo]) => <td key={campo} className="num forte">{brl(linhas.reduce((s, l) => s + l.saldo[campo], 0))}</td>)}
          <td />
        </tr></tfoot>
      </table>
    </div> : <p className="fraco">Nenhum registro {tributo} no mês selecionado.</p>}
    {editar && linhas.some((l) => l.r === editar) && <FormularioSaldo e={e} tributo={tributo} registro={editar} aoFechar={() => setEditar(null)} mudou={mudou} />}
    {acao === 'incluir' && <FormularioSaldo e={e} tributo={tributo} aoFechar={() => setAcao(undefined)} mudou={mudou} />}
    {acao === 'importar' && <ImportarPlanilhaSaldo e={e} reg={tributo} fechar={() => setAcao(undefined)} mudou={mudou} />}
  </div>;
}
