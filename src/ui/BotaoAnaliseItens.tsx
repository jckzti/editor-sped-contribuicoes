import { useEffect, useRef, useState } from 'react';
import { configPadrao } from '../core/apuracao';
import type { Escrituracao } from '../core/modelo';
import { analisarItens, copiarItensConfirmados, fontesItens, type CadastroAnalisado } from './analiseItens';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, periodoLegivel } from './formato';
import { carregarArquivosSalvos, listarArquivosSalvos } from './persistencia';

export function AnaliseItens({ escrituracoes, mudou, tipo = '0200' }: { escrituracoes: Escrituracao[]; mudou: () => void; tipo?: CadastroAnalisado }) {
  const participante = tipo === '0150';
  const titulo = participante ? 'Análise Participantes' : 'Análise Itens';
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<ReturnType<typeof analisarItens>>();
  const [origens, setOrigens] = useState<Record<number, number>>({});
  const [marcados, setMarcados] = useState<Record<number, boolean>>({});
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState('');
  const emCurso = useRef<AbortController | null>(null);
  useEffect(() => () => emCurso.current?.abort(), [escrituracoes]);
  const analisar = async () => {
    if (emCurso.current) return;
    const controle = new AbortController();
    emCurso.current = controle;
    setOcupado(true);
    setErro('');
    setResumo('');
    setResultado(undefined);
    setOrigens({});
    setMarcados({});
    try {
      const raizes = new Set(escrituracoes.map((e) => e.cnpj.slice(0, 8)));
      const abertos = new Set(escrituracoes.map((e) => e.id));
      const fontes: ReturnType<typeof fontesItens> = [];
      const config = configPadrao();
      for (const arquivo of await listarArquivosSalvos()) {
        if (controle.signal.aborted) return;
        if (abertos.has(arquivo.id) || !raizes.has(arquivo.cnpj.slice(0, 8))) continue;
        const salvo = await carregarArquivosSalvos([arquivo.id], config, [], false);
        fontes.push(...salvo.escrituracoes.flatMap((e) => fontesItens(e, tipo)));
      }
      if (!controle.signal.aborted) setResultado(analisarItens(escrituracoes, fontes, tipo));
    } catch (ex) {
      if (!controle.signal.aborted) setErro((ex as Error).message);
    } finally {
      emCurso.current = null;
      setOcupado(false);
    }
  };

  const indice = (p: NonNullable<typeof resultado>[number], i: number) => p.origens.length === 1 ? 0 : origens[i] ?? -1;
  const selecionados = (resultado ?? []).flatMap((pendencia, i) => {
    const origem = pendencia.origens[indice(pendencia, i)];
    return marcados[i] && origem && !pendencia.motivo ? [{ pendencia, origem }] : [];
  });
  const fechar = () => { setResultado(undefined); setErro(''); setResumo(''); };
  const confirmar = () => {
    try {
      const total = copiarItensConfirmados(selecionados);
      setResumo(total + ' cadastro(s) copiado(s).');
      setErro('');
      if (total) mudou();
    } catch (ex) { setErro((ex as Error).message); }
  };

  return <>
    <button type="button" disabled={ocupado || !escrituracoes.length} onClick={() => void analisar()}>
      {ocupado ? 'Analisando cadastros…' : titulo}
    </button>
    {(resultado || erro) && <Dialogo titulo={titulo + ' · Cadastro ' + tipo} tamanho="largo" aoFechar={fechar} rodape={<>
      <button onClick={fechar}>{resumo ? 'Fechar' : 'Cancelar'}</button>
      {!resumo && <button className="primario" disabled={!selecionados.length} onClick={confirmar}>Confirmar cópia ({selecionados.length})</button>}
    </>}>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {resumo ? <p role="status">{resumo}</p> : resultado && <>
        <p>{resultado.length ? resultado.length + ' cadastro(s) faltante(s). Selecione os cadastros que deseja copiar.' : 'Nenhum código sem cadastro foi encontrado.'}</p>
        {!!resultado.length && <>
          {!participante && <p className="fraco">Se a unidade de inventário estiver ausente no destino, ela será copiada junto quando existir no cadastro de origem.</p>}
          <div className="tabela-rolagem"><table className="tabela compacta">
            <thead><tr><th>Copiar?</th><th>{participante ? 'Cód. participante' : 'Cód. item'}</th><th>Destino sem cadastro</th><th>Cadastro de origem</th></tr></thead>
            <tbody>{resultado.map((p, i) => {
              const origem = p.origens[indice(p, i)];
              const rotulo = (f: typeof p.origens[number]) =>
                periodoLegivel(f.periodo) + ' · ' + cnpjLegivel(f.cnpj) + ' · ' + (participante ? [f.item.NOME, f.item.CNPJ || f.item.CPF].filter(Boolean).join(' · ') : f.item.DESCR_ITEM + ' · ' + f.item.UNID_INV);
              return <tr key={i}>
                <td><input type="checkbox" aria-label={'Autorizar cópia do código ' + p.codigo} disabled={!origem || !!p.motivo}
                  checked={!!marcados[i]} onChange={(ev) => { const marcado = ev.currentTarget.checked; setMarcados((m) => ({ ...m, [i]: marcado })); }} /></td>
                <th scope="row">{p.codigo}</th>
                <td>{periodoLegivel(p.e.periodo)} · {cnpjLegivel(p.cnpj)}<br /><small>{p.e.nomeArquivo}</small></td>
                <td>{p.motivo || (p.origens.length === 1 ? rotulo(p.origens[0]) : <select aria-label={'Origem do código ' + p.codigo}
                  value={indice(p, i)} onChange={(ev) => {
                    const id = Number(ev.currentTarget.value);
                    setOrigens((o) => ({ ...o, [i]: id }));
                    setMarcados((m) => ({ ...m, [i]: false }));
                  }}>
                  <option value={-1}>Escolha a origem</option>
                  {p.origens.map((f, j) => <option key={j} value={j}>{rotulo(f)} · {f.arquivo}</option>)}
                </select>)}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </>}
      </>}
    </Dialogo>}
  </>;
}
