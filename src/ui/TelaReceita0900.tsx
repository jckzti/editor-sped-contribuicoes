import { useState } from 'react';
import { deEscala, paraEscala } from '../core/dec';
import { get, listar, type Escrituracao, type Registro } from '../core/modelo';
import { alterar } from '../core/mutacao';
import { executar } from '../core/operacao';
import { BLOCOS_0900, lerValores0900, prepararValores0900 } from '../core/receita0900';
import type { RelatorioRecalculo } from '../core/recalcular';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, numeroLegivel, periodoLegivel } from './formato';

const diferenca = (total: string, demais: string) =>
  /^\d+(?:,\d+)?$/.test(total) && /^(?:\d+(?:,\d+)?)?$/.test(demais)
    ? numeroLegivel(deEscala(paraEscala(total, 2) - paraEscala(demais, 2), 2)) : '—';
const exibicao = (v: string) => numeroLegivel(v) || '—';

function Editar0900({ e, r, fechar, mudou }: { e: Escrituracao; r: Registro; fechar: () => void; mudou: () => void }) {
  const [dados, setDados] = useState(() => lerValores0900(r));
  const [previa, setPrevia] = useState<{ campo: string; anterior: string; valor: string }[]>();
  const [erro, setErro] = useState('');
  const revisar = () => {
    try {
      const campos = prepararValores0900(dados);
      setPrevia(Object.entries(campos).map(([campo, valor]) => ({ campo, valor, anterior: get(r, campo) })));
      setErro('');
    } catch (ex) { setErro((ex as Error).message); }
  };
  const gravar = () => {
    if (!previa) return;
    if (!listar(e, '0900').includes(r) || previa.some(({ campo, anterior }) => get(r, campo) !== anterior)) {
      setErro('O 0900 mudou. Feche e abra novamente para revisar.');
      return;
    }
    const mudancas = previa.filter(({ anterior, valor }) => anterior !== valor);
    if (mudancas.length) {
      executar('Editar Composição Receita (0900)', () => {
        for (const { campo, valor } of mudancas) alterar(e, r, campo, valor);
      });
      mudou();
    }
    fechar();
  };
  const rotulo = (campo: string) => {
    const categoria = campo.includes('NRB') ? 'Demais receitas' : 'Receita total';
    return categoria + (campo.includes('BLOCO') ? ' · Bloco ' + campo.at(-1) : ' do período');
  };
  return <Dialogo titulo={previa ? 'Revisão do Registro 0900' : 'Editar valores do 0900'} tamanho="largo" aoFechar={fechar} rodape={<>
    <button type="button" onClick={previa ? () => { setPrevia(undefined); setErro(''); } : fechar}>{previa ? 'Voltar' : 'Cancelar'}</button>
    <button type="button" className="primario" onClick={previa ? gravar : revisar}>{previa ? 'Confirmar gravação' : 'Revisar alterações'}</button>
  </>}>
    <p>{periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
    {previa ? <div className="tabela-rolagem"><table className="tabela compacta">
      <thead><tr><th>Campo</th><th className="num">Anterior</th><th className="num">Novo</th></tr></thead>
      <tbody>{previa.filter(({ anterior, valor }) => anterior !== valor).map(({ campo, anterior, valor }) =>
        <tr key={campo}><th scope="row">{rotulo(campo)}</th><td className="num">{exibicao(anterior)}</td><td className="num">{exibicao(valor)}</td></tr>)}</tbody>
    </table></div> : <div className="tabela-rolagem"><table className="tabela compacta">
      <thead><tr><th>Bloco</th><th>Receita total (R$)</th><th>Demais receitas (R$)</th></tr></thead>
      <tbody>{BLOCOS_0900.map((b) => <tr key={b}><th scope="row">{b}</th>
        {(['total', 'demais'] as const).map((campo) => <td key={campo}><input inputMode="decimal"
          aria-label={(campo === 'total' ? 'Receita total' : 'Demais receitas') + ' do bloco ' + b}
          value={dados[b][campo]} onChange={(ev) => {
            const valor = ev.currentTarget.value;
            setDados((antes) => ({ ...antes, [b]: { ...antes[b], [campo]: valor } }));
          }} /></td>)}
      </tr>)}</tbody>
    </table></div>}
    {previa?.every(({ anterior, valor }) => anterior === valor) && <p>Nenhuma alteração para gravar.</p>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
  </Dialogo>;
}

export function TelaReceita0900({ escrituracoes, relatorios, mudou }: {
  escrituracoes: Escrituracao[]; relatorios: RelatorioRecalculo[] | null; mudou: () => void;
}) {
  const [id, setId] = useState('');
  const [editando, setEditando] = useState(false);
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  const e = ordenadas.find((x) => x.id === id) ?? ordenadas.at(-1);
  if (!e) return <p>Nenhuma escrituração aberta.</p>;
  const registros = listar(e, '0900');
  const r = registros.length === 1 ? registros[0] : undefined;
  const valores = r ? lerValores0900(r) : undefined;
  const aviso = relatorios?.find((x) => x.escrituracaoId === e.id)?.avisos.find((a) => a.codigo === 'RECEITA_0900_PENDENTE');
  return <div className="receita-nt">
    <div className="barra-secao envolve"><label>Escrituração <select value={e.id}
      onChange={(ev) => { setId(ev.currentTarget.value); setEditando(false); }}>
      {ordenadas.map((x) => <option key={x.id} value={x.id}>{periodoLegivel(x.periodo)} · {x.nome} · {cnpjLegivel(x.cnpj)}
        {ordenadas.some((outra) => outra !== x && outra.periodo === x.periodo && outra.cnpj === x.cnpj) ? ' · ' + x.nomeArquivo : ''}
      </option>)}
    </select></label></div>
    {aviso && <p className="aviso alerta" role="status">{aviso.mensagem}</p>}
    <section className="receita-nt-painel">
      <div className="barra-secao envolve"><h3>Composição das receitas do período</h3>
        {r && <button type="button" className="primario" onClick={() => setEditando(true)}>Editar valores</button>}
      </div>
      <p className="fraco">A composição é atualizada ao concluir o recálculo da apuração quando as receitas podem ser classificadas.</p>
      {valores && r ? <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Bloco</th><th className="num">Receita total (R$)</th><th className="num">Demais receitas (R$)</th><th className="num">Receita bruta (R$)</th></tr></thead>
        <tbody>{BLOCOS_0900.map((b) => <tr key={b}><th scope="row">{b}</th>
          <td className="num">{exibicao(valores[b].total)}</td><td className="num">{exibicao(valores[b].demais)}</td>
          <td className="num">{diferenca(valores[b].total, valores[b].demais)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total do período</th>
          <td className="num">{exibicao(get(r, 'REC_TOTAL_PERIODO'))}</td>
          <td className="num">{exibicao(get(r, 'REC_TOTAL_NRB_PERIODO'))}</td>
          <td className="num">{diferenca(get(r, 'REC_TOTAL_PERIODO'), get(r, 'REC_TOTAL_NRB_PERIODO'))}</td></tr></tfoot>
      </table></div> : <p>{registros.length ? 'Há mais de um registro 0900 nesta escrituração.' : 'Nenhum registro 0900 na escrituração selecionada.'}</p>}
    </section>
    {editando && r && <Editar0900 key={e.id} e={e} r={r} mudou={mudou} fechar={() => setEditando(false)} />}
  </div>;
}
