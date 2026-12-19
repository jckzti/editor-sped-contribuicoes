import { useEffect, useRef, useState } from 'react';
import { configPadrao } from '../core/apuracao';
import type { Escrituracao } from '../core/modelo';
import { ANALISE_CADASTRO, analisarItens, camposDivergentes, copiarCadastrosAutomaticos, copiarItensConfirmados, fontesItens, type CadastroAnalisado } from './analiseItens';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, periodoLegivel } from './formato';
import { carregarArquivosSalvos, listarArquivosSalvos } from './persistencia';

export function AnaliseItens({ escrituracoes, mudou, tipo = '0200' }: { escrituracoes: Escrituracao[]; mudou: () => void; tipo?: CadastroAnalisado }) {
  const participante = tipo === '0150';
  const { titulo, codigo } = ANALISE_CADASTRO[tipo];
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<ReturnType<typeof analisarItens>>();
  const [origens, setOrigens] = useState<Record<number, number>>({});
  const [marcados, setMarcados] = useState<Record<number, boolean>>({});
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState('');
  const [automaticos, setAutomaticos] = useState(0);
  const emCurso = useRef<AbortController | null>(null);
  useEffect(() => () => emCurso.current?.abort(), [escrituracoes]);
  const analisar = async () => {
    if (emCurso.current) return;
    const controle = new AbortController();
    emCurso.current = controle;
    setOcupado(true);
    setErro('');
    setResumo('');
    setAutomaticos(0);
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
      if (!controle.signal.aborted) {
        const pendencias = analisarItens(escrituracoes, fontes, tipo);
        const resultado = copiarCadastrosAutomaticos(pendencias);
        setResultado(resultado.pendencias);
        setAutomaticos(resultado.total);
        if (resultado.total) mudou();
      }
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
  const fechar = () => { setResultado(undefined); setErro(''); setResumo(''); setAutomaticos(0); };
  const confirmar = () => {
    try {
      const total = copiarItensConfirmados(selecionados);
      setResumo(total + ' cadastro(s) copiado(s).');
      if (tipo !== '0190') {
        const confirmados = new Set(selecionados.map((s) => s.pendencia));
        setResultado((anteriores) => anteriores?.filter((p) => !confirmados.has(p)));
        setOrigens({}); setMarcados({});
      }
      setErro('');
      if (total) mudou();
    } catch (ex) { setErro((ex as Error).message); }
  };

  return <>
    <button type="button" disabled={ocupado || !escrituracoes.length} onClick={() => void analisar()}>
      {ocupado ? 'Analisando cadastros…' : titulo}
    </button>
    {(resultado || erro) && <Dialogo titulo={titulo + ' · Cadastro ' + tipo} tamanho="largo" aoFechar={fechar} rodape={<>
      <button onClick={fechar}>{resumo || automaticos || !resultado?.length ? 'Fechar' : 'Cancelar'}</button>
      {(!resumo || tipo !== '0190') && !!resultado?.length && <button className="primario" disabled={!selecionados.length} onClick={confirmar}>Confirmar cópia ({selecionados.length})</button>}
    </>}>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {!!automaticos && <p className="aviso info" role="status">{automaticos} cadastro(s) copiado(s) automaticamente da origem mais antiga. A operação pode ser desfeita.</p>}
      {resumo && <p role="status">{resumo}</p>}
      {(!resumo || tipo !== '0190') && resultado && <>
        <p>{resultado.length ? resultado.length + ' cadastro(s) faltante(s). ' + (tipo === '0190' ? 'Selecione os cadastros que deseja copiar.' : 'Confira as divergências e os cadastros sem origem disponível.') : automaticos || resumo ? 'Nenhuma pendência restante.' : 'Nenhum código sem cadastro foi encontrado.'}</p>
        {!!resultado.length && <>
          {tipo === '0200' && <p className="fraco">Se a unidade de inventário estiver ausente no destino, ela será copiada junto quando existir no cadastro de origem.</p>}
          <div className="tabela-rolagem"><table className="tabela compacta">
            <thead><tr><th>Copiar?</th><th>{codigo}</th><th>Destino sem cadastro</th><th>Cadastro de origem</th></tr></thead>
            <tbody>{resultado.map((p, i) => {
              const origem = p.origens[indice(p, i)];
              const divergentes = tipo === '0190' ? [] : camposDivergentes(p);
              const rotulo = (f: typeof p.origens[number]) =>
                periodoLegivel(f.periodo) + ' · ' + cnpjLegivel(f.cnpj) + ' · ' + (participante ? [f.item.NOME, f.item.CNPJ || f.item.CPF].filter(Boolean).join(' · ') : tipo === '0190' ? f.item.DESCR : f.item.DESCR_ITEM + ' · ' + f.item.UNID_INV);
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
                  {p.origens.map((f, j) => <option key={j} value={j}>{rotulo(f)} · {divergentes.map((c) => c + ': ' + (f.item[c] || '—')).join(' · ')} · {f.arquivo}</option>)}
                </select>)}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </>}
      </>}
    </Dialogo>}
  </>;
}
