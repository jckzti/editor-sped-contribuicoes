import { useState } from 'react';
import { get, leiaute, type Escrituracao } from '../core/modelo';
import { executar } from '../core/operacao';
import { gravarSaldo, identificarSaldo, localizarSaldo, prepararCamposSaldo, SALDOS_CALCULADOS, type RegistroSaldo } from '../core/saldosCredores';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, periodoLegivel } from './formato';
import { abrirPlanilhaPropria, lerFolhaPropria } from './planilhaPropria';

type Pasta = ReturnType<typeof abrirPlanilhaPropria>;
type Folha = ReturnType<typeof lerFolhaPropria>;

export function prepararPlanilhaSaldo(e: Escrituracao, reg: RegistroSaldo, folha: Folha, mapa: Record<string, number>) {
  const editaveis = leiaute.registros[reg].campos.slice(1)
    .map(({ nome }) => nome).filter((c) => !(SALDOS_CALCULADOS as readonly string[]).includes(c));
  const vistos = new Set<string>();
  return folha.linhas.map((linha) => {
    try {
      const entrada = Object.fromEntries(Object.entries(mapa).filter(([, i]) => i >= 0).map(([c, i]) => [
        c, (c === 'PER_APU_CRED' ? linha.datas.get(i) ?? linha.campos[i] ?? '' : linha.campos[i] ?? '').replace(/^[:']+/, ''),
      ]));
      const identidade = identificarSaldo(e, entrada);
      const existente = localizarSaldo(e, reg, identidade);
      const anteriores = existente ? Object.fromEntries(editaveis.map((c) => [c, get(existente, c)])) : {};
      const informados = Object.fromEntries(Object.entries(entrada).filter(([, v]) => v !== ''));
      const campos = prepararCamposSaldo(e, reg, { ...anteriores, ...informados });
      const chave = JSON.stringify(['PER_APU_CRED', 'ORIG_CRED', 'CNPJ_SUC', 'COD_CRED'].map((c) => campos[c]));
      if (vistos.has(chave)) throw new Error('Registro repetido na planilha.');
      vistos.add(chave);
      return { linha: linha.linha, campos, existente };
    } catch (ex) {
      return { linha: linha.linha, erro: (ex as Error).message };
    }
  });
}

export function ImportarPlanilhaSaldo({ e, reg, mudou, fechar }: {
  e: Escrituracao; reg: RegistroSaldo; mudou: () => void; fechar: () => void;
}) {
  const [pasta, setPasta] = useState<Pasta>();
  const [nome, setNome] = useState('');
  const [folha, setFolha] = useState<Folha>();
  const [mapa, setMapa] = useState<Record<string, number>>({});
  const [previa, setPrevia] = useState<ReturnType<typeof prepararPlanilhaSaldo>>();
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState('');
  const campos = leiaute.registros[reg].campos.slice(1);
  const escolherFolha = (p: Pasta, n: string) => {
    setNome(n);
    setFolha(undefined);
    setPrevia(undefined);
    setErro('');
    try {
      const dados = lerFolhaPropria(p, n);
      const titulo = (s: string) => s.trim().toUpperCase().replace(new RegExp('^' + reg + '[. _]+'), '');
      setMapa(Object.fromEntries(campos.map(({ nome: c }) => [c, dados.titulos.findIndex((t) => titulo(t) === c)])));
      setFolha(dados);
    } catch (ex) { setErro((ex as Error).message); }
  };
  const abrir = async (arquivo?: File) => {
    setPasta(undefined);
    setFolha(undefined);
    setErro('');
    if (!arquivo) return;
    try {
      const p = abrirPlanilhaPropria(await arquivo.arrayBuffer());
      setPasta(p);
      escolherFolha(p, p.SheetNames[0] ?? '');
    } catch (ex) { setErro((ex as Error).message); }
  };
  const aptas = previa?.filter((l) => l.campos) ?? [];
  const aplicar = () => {
    if (!folha) return;
    try {
      const atual = prepararPlanilhaSaldo(e, reg, folha, mapa);
      if (JSON.stringify(atual.map((l) => [l.linha, l.campos, l.erro, !!l.existente])) !==
          JSON.stringify(previa?.map((l) => [l.linha, l.campos, l.erro, !!l.existente]))) {
        setPrevia(atual);
        throw new Error('A escrituração mudou. Confira a prévia atualizada antes de confirmar.');
      }
      let incluidos = 0;
      let alterados = 0;
      executar('Importar saldos credores ' + reg, () => {
        for (const l of atual) {
          if (!l.campos || !gravarSaldo(e, reg, l.campos, l.existente, 'excel')) continue;
          if (l.existente) alterados++;
          else incluidos++;
        }
      });
      if (incluidos || alterados) mudou();
      setResumo(incluidos + ' incluído(s) · ' + alterados + ' alterado(s) · ' + (atual.length - aptas.length) + ' pendência(s).');
      setErro('');
    } catch (ex) { setErro((ex as Error).message); }
  };

  return <Dialogo titulo={'Importar planilha própria · ' + reg} tamanho="largo" aoFechar={fechar} rodape={resumo
    ? <button onClick={fechar}>Fechar</button>
    : <>
      <button onClick={fechar}>Cancelar</button>
      {previa
        ? <><button onClick={() => setPrevia(undefined)}>Voltar ao mapeamento</button>
          <button className="primario" disabled={!aptas.length} onClick={aplicar}>Confirmar importação</button></>
        : <button className="primario" disabled={!folha?.linhas.length} onClick={() => folha && setPrevia(prepararPlanilhaSaldo(e, reg, folha, mapa))}>Conferir prévia</button>}
    </>}>
    <p><strong>Destino</strong> · {periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {resumo && <p role="status">{resumo}</p>}
    {!previa && <>
      <p>Use uma linha por registro. Em registros existentes, células vazias e colunas não mapeadas preservam os valores já gravados. Para zerar um valor, informe 0.</p>
      <div className="barra-secao envolve">
        <label>Arquivo Excel <input type="file" accept=".xlsx,.xls" onChange={(ev) => void abrir(ev.currentTarget.files?.[0])} /></label>
        {pasta && <label>Folha <select value={nome} onChange={(ev) => escolherFolha(pasta, ev.currentTarget.value)}>
          {pasta.SheetNames.map((n) => <option key={n}>{n}</option>)}
        </select></label>}
      </div>
      {folha && <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Campo no editor</th><th>Coluna do Excel</th><th>Exemplo</th></tr></thead>
        <tbody>{campos.map(({ nome: c, obrig }) => <tr key={c}>
          <th scope="row"><label htmlFor={'saldo-mapa-' + c}>{c}{obrig === 'S' && !['VL_TOT_CRED_APU', 'SD_CRED_DISP_EFD'].includes(c) ? ' *' : ''}</label></th>
          <td><select id={'saldo-mapa-' + c} value={mapa[c] ?? -1} onChange={(ev) => {
            const i = Number(ev.currentTarget.value);
            setMapa((m) => ({ ...m, [c]: i }));
          }}>
            <option value={-1}>Não mapear</option>
            {folha.titulos.map((t, i) => <option key={i} value={i}>{t || 'Coluna ' + (i + 1)}</option>)}
          </select></td>
          <td>{folha.linhas[0]?.campos[mapa[c]] || '—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}
    {previa && <>
      <p>{aptas.filter((l) => !l.existente).length} inclusão(ões) · {aptas.filter((l) => l.existente).length} registro(s) existente(s) · {previa.length - aptas.length} pendência(s)</p>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Linha</th><th>Resultado</th><th>Detalhe</th></tr></thead>
        <tbody>{previa.map((l) => <tr key={l.linha}><td>{l.linha}</td>
          <td>{l.erro ? 'Pendência' : l.existente ? 'Alterar' : 'Incluir'}</td>
          <td>{l.erro ?? [l.campos?.PER_APU_CRED, l.campos?.COD_CRED, 'Saldo R$ ' + l.campos?.SLD_CRED_FIM].join(' · ')}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </Dialogo>;
}
