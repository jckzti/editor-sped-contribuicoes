import { useEffect, useRef, useState } from 'react';
import { configPadrao } from '../core/apuracao';
import type { Escrituracao } from '../core/modelo';
import { analisarContas, fontesContas } from './analiseContas';
import { Dialogo } from './Dialogo';
import { exportarExcel } from './exportarExcel';
import { periodoLegivel, plural } from './formato';
import { carregarArquivosSalvos, listarArquivosSalvos } from './persistencia';

export function AnaliseContas({ escrituracoes, mudou }: { escrituracoes: Escrituracao[]; mudou: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<ReturnType<typeof analisarContas>>();
  const [erro, setErro] = useState('');
  const emCurso = useRef<AbortController | null>(null);
  useEffect(() => () => emCurso.current?.abort(), [escrituracoes]);

  const executarAnalise = async () => {
    if (emCurso.current) return;
    const controle = new AbortController();
    emCurso.current = controle;
    setOcupado(true);
    setErro('');
    try {
      const raizes = new Set(escrituracoes.map((e) => e.cnpj.slice(0, 8)));
      const abertos = new Set(escrituracoes.map((e) => e.id));
      const catalogo = await listarArquivosSalvos();
      const fontes: ReturnType<typeof fontesContas> = [];
      const config = configPadrao();
      for (const arquivo of catalogo) {
        if (controle.signal.aborted) return;
        if (abertos.has(arquivo.id) || !raizes.has(arquivo.cnpj.slice(0, 8))) continue;
        const { escrituracoes: salvas } = await carregarArquivosSalvos([arquivo.id], config, [], false);
        fontes.push(...salvas.flatMap(fontesContas));
      }
      if (controle.signal.aborted) return;
      const analise = analisarContas(escrituracoes, fontes);
      setResultado(analise);
      if (analise.incluidas) mudou();
    } catch (motivo) {
      if (!controle.signal.aborted) setErro(motivo instanceof Error ? motivo.message : String(motivo));
    } finally {
      emCurso.current = null;
      setOcupado(false);
    }
  };

  const baixar = () => {
    if (!resultado?.pendencias.length) return;
    exportarExcel('analise-contas-0500', 'Contas pendentes',
      ['Período', 'CNPJ do estabelecimento', 'Arquivo', 'Código da conta', 'Registros', 'Ocorrências', 'Motivo'],
      resultado.pendencias.map((p) => [periodoLegivel(p.periodo), p.cnpj, p.arquivo, p.codigo, p.registros, p.ocorrencias, p.motivo]));
  };

  return <>
    <button data-tour="analise-contas" disabled={ocupado || !escrituracoes.length} onClick={() => void executarAnalise()}>
      {ocupado ? 'Analisando contas…' : 'Análise Contas'}
    </button>
    {(resultado || erro) && <Dialogo titulo="Análise Contas" aoFechar={() => { setResultado(undefined); setErro(''); }} rodape={
      !!resultado?.pendencias.length && <button className="primario" onClick={baixar}>Baixar relatório Excel</button>
    }>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {resultado && <p role="status">
        {plural(resultado.incluidas, 'conta incluída', 'contas incluídas')} no 0500 · {plural(resultado.pendencias.length, 'pendência', 'pendências')}.
      </p>}
    </Dialogo>}
  </>;
}
