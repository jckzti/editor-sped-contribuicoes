import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { idx, percorrer, valorOriginal, type Escrituracao } from '../core/modelo';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, inteiro, periodoLegivel } from './formato';

export function contarLinhasSped(e: Escrituracao): { original: number | null; atual: number } {
  const encerramento = e.raiz.filhos.find((r) => r.reg === '9999');
  const declarado = encerramento ? valorOriginal(encerramento, idx('9999', 'QTD_LIN')).trim() : '';
  const numero = Number(declarado);
  const original = /^\d+$/.test(declarado) && Number.isSafeInteger(numero) && numero > 0 ? numero : null;
  let atual = 0;
  for (const _ of percorrer(e.raiz)) atual++;
  return { original, atual };
}

interface Props {
  escrituracoes: Escrituracao[];
  versao: number;
  aoFechar: () => void;
  aoGerar: (selecionadas: Escrituracao[]) => void;
}

export function GerarSpedPeriodos({ escrituracoes, versao, aoFechar, aoGerar }: Props) {
  const [marcados, setMarcados] = useState(() => new Set(escrituracoes.map((e) => e.id)));
  const linhas = useMemo(() => escrituracoes.map((e) => ({ e, ...contarLinhasSped(e) })), [escrituracoes, versao]);
  const selecionadas = linhas.filter(({ e }) => marcados.has(e.id));
  const totalAtual = selecionadas.reduce((soma, linha) => soma + linha.atual, 0);
  const totalOriginal = selecionadas.some((linha) => linha.original === null)
    ? null : selecionadas.reduce((soma, linha) => soma + (linha.original ?? 0), 0);
  const todas = selecionadas.length === linhas.length;
  const cnpjs = new Set(escrituracoes.map((e) => e.cnpj));
  const repetidos = new Set(escrituracoes.map((e) => e.cnpj + e.periodo)).size < escrituracoes.length;
  const exibir = (n: number | null) => n === null ? '—' : inteiro(n);

  return <Dialogo titulo="Gerar SPED" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button onClick={aoFechar}>Cancelar</button>
    <button className="primario" disabled={!selecionadas.length} onClick={() => aoGerar(selecionadas.map(({ e }) => e))}>Gerar SPED</button>
  </>}>
    <div className="barra-secao envolve">
      <p>Escolha os períodos que deseja gerar.</p>
      <label><input type="checkbox" checked={todas} ref={(el) => { if (el) el.indeterminate = !todas && selecionadas.length > 0; }}
        onChange={(evento) => setMarcados(evento.currentTarget.checked ? new Set(linhas.map(({ e }) => e.id)) : new Set())} /> Selecionar todos</label>
    </div>
    <div className="tabela-rolagem">
      <table className="tabela compacta" aria-label="Linhas por período">
        <thead><tr><th scope="col">Selecionar</th><th scope="col">Período</th>
          <th scope="col" className="num">Linhas originais</th><th scope="col" className="num">Linhas atuais</th></tr></thead>
        <tbody>{linhas.map(({ e, original, atual }) => {
          const nome = [periodoLegivel(e.periodo), cnpjs.size > 1 && cnpjLegivel(e.cnpj), repetidos && e.nomeArquivo].filter(Boolean).join(' · ');
          return <tr key={e.id}>
            <td><input type="checkbox" aria-label={'Selecionar ' + nome} checked={marcados.has(e.id)} onChange={(evento) => {
              const proximos = new Set(marcados);
              if (evento.currentTarget.checked) proximos.add(e.id);
              else proximos.delete(e.id);
              setMarcados(proximos);
            }} /></td>
            <td>{nome}</td><td className="num">{exibir(original)}</td><td className="num">{exibir(atual)}</td>
          </tr>;
        })}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>Total dos selecionados</th><td className="num">{exibir(totalOriginal)}</td>
          <td className="num">{exibir(totalAtual)}</td></tr></tfoot>
      </table>
    </div>
    <p className="fraco" role="status">{selecionadas.length} de {linhas.length} períodos selecionados.</p>
    {linhas.some((linha) => linha.original === null) && <p className="fraco">— indica que o total original não está disponível.</p>}
    <p className="fraco">Se houver recálculo na geração, a contagem final do arquivo pode mudar.</p>
  </Dialogo>;
}

export function BotaoGerarSped({ escrituracoes, versao, aoGerar }: Omit<Props, 'aoFechar'>) {
  const [aberto, setAberto] = useState(false);
  return <>
    <button className="arvore-gerar" data-tour="baixar-arquivos" aria-haspopup="dialog"
      title="Escolher os períodos para gerar o SPED" disabled={!escrituracoes.length} onClick={() => setAberto(true)}>
      Gerar SPED
    </button>
    {aberto && createPortal(<GerarSpedPeriodos escrituracoes={escrituracoes} versao={versao}
      aoFechar={() => setAberto(false)} aoGerar={(lista) => { setAberto(false); aoGerar(lista); }} />, document.body)}
  </>;
}
