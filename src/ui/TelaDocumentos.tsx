import { createPortal } from 'react-dom';
/**
 * Aba Documentos: a tela principal. Mostra todas as linhas de todos os meses
 * carregados em uma grade só, com filtros, totais e ação em lote.
 *
 * Desempenho: filtrar, ordenar e somar só acontecem quando filtros, busca,
 * ordenação, tipo de linha ou a versão dos dados mudam. A grade lê cada célula
 * por índice, sem criar array por linha; a seleção só é materializada ao clicar
 * em uma ação.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { linhasPendentesDeApuracao, registrosPendentesDeApuracao, type RevisaoErroApuracao } from './apuracaoUi';
import { temPendenciaSpedFiscal, type TipoPendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { prepararTotaisNotas } from '../core/atualizarTotaisNotas';
import { AtualizarTotaisNotas } from './AtualizarTotaisNotas';
import { AnaliseDuplicidadesC175 } from './DialogoDuplicidadesC175';
import { editarCampos } from '../core/edicao';
import { coluna, colunas, filtrar, linhasDe, linhasDeTodas, ordenar, somar, valorExibicao, type Coluna, type LinhaQualquer, type TipoLinhaTodos } from '../core/linhas';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { avisosUltimaOperacao } from '../core/operacao';
import type { Acao, ResultadoRegra } from '../core/regras';
import { resumirAcoes } from './acoes';
import { alvosDasColunas, chaveDeEdicao, COLUNAS_CALCULADAS, colunasPadrao, colunasVisiveis, dicaDaCelula, estadoDaCelula, estadoDaLinha, textoDaCelula } from './celulas';
import { ConstrutorFiltros } from './ConstrutorFiltros';
import { explicacaoTipoVazio, inteiro, ROTULO_TIPO, totalDaColuna } from './formato';
import { montarFiltros, type FormFiltro } from './filtros';
import { Grade, type ColunaGrade } from './Grade';
import { IncluirServico } from './IncluirServico';
import { ImportarPlanilhaPropria } from './ImportarPlanilhaPropria';
import { ImportarSpedFiscal } from './ImportarSpedFiscal';
import { IncluirImobilizado } from './IncluirImobilizado';
import { IncluirNfce } from './IncluirNfce';
import { IncluirF100 } from './IncluirF100';
import { IncluirRegistro } from './IncluirRegistro';
import { exportarGradeExcel, prepararExcel, type PreviaExcel } from './importarExcel';
import { Dialogo } from './Dialogo';
import { indicesSelecionados, selecaoDaGrade, selecaoVazia, tamanhoSelecao, type SelecaoLinhas } from './selecao';
import { ImportarDocumentos } from './ImportarDocumentos';
import { PainelLote } from './PainelLote';
import { textoAviso } from './apuracaoUi';
import { AvisosDoMotor } from './Previa';
import type { Preferencias } from './preferencias';

/** Mesma linha do arquivo (o objeto de linha é refeito a cada alteração; os registros, não). */
const mesmaLinha = (x: LinhaQualquer, y: LinhaQualquer) => x.reg === y.reg && x.pis === y.pis && x.cofins === y.cofins && x.e === y.e;

const APRESENTACAO_IMOBILIZADO: Record<string, { rotulo: string; largura: number }> = {
  NAT_BC_CRED: { rotulo: 'Nat. do crédito', largura: 116 },
  IDENT_BEM_IMOB: { rotulo: 'Tipo do bem', largura: 110 },
  MES_OPER_AQUIS: { rotulo: 'Mês da aquisição', largura: 142 },
  VL_OPER_AQUIS: { rotulo: 'Valor de aquisição', largura: 152 },
  VL_OPER_DEP: { rotulo: 'Encargo do mês', largura: 130 },
  PARC_OPER_NAO_BC_CRED: { rotulo: 'Parcela sem crédito', largura: 158 },
  VL_BC_CRED: { rotulo: 'Base total', largura: 105 },
  IND_NR_PARC: { rotulo: 'Parcelas', largura: 100 },
  VL_BC_PIS: { rotulo: 'Base de cálculo Pis', largura: 154 },
  VL_BC_COFINS: { rotulo: 'Base de cálculo Cofins', largura: 180 },
  CST_COFINS: { rotulo: 'CST Cofins', largura: 104 },
  ALIQ_COFINS: { rotulo: 'Alíq. Cofins', largura: 111 },
  VL_COFINS: { rotulo: 'Valor Cofins', largura: 115 },
};

/** Acima disso, somar a seleção toda na hora atrasaria o clique. */
const LIMITE_SOMA_SELECAO = 100_000;

/** Última ação em lote aplicada (com o filtro de então, para "Salvar como regra"). */
export interface AplicadoLote {
  resultado: ResultadoRegra;
  acoes: Acao[];
  avisos: string[];
  tipo: TipoLinhaTodos;
  filtros: FormFiltro[];
  busca: string;
  /**
   * A seleção era exatamente o que o filtro mostrava (selecionar tudo, sem desmarcar
   * nada). Só assim "salvar como regra" repete o mesmo efeito: a regra guarda o
   * FILTRO, não as linhas clicadas uma a uma.
   */
  selecaoEraOFiltro: boolean;
}

/**
 * Estado da aba que precisa sobreviver à troca de aba (filtro, busca, ordenação e o
 * aviso da última ação): fica no App, não aqui.
 */
export interface EstadoDocumentos {
  filtros: FormFiltro[];
  busca: string;
  ordem: { coluna: string; desc: boolean } | null;
  aplicado: AplicadoLote | null;
  revisarErroApuracao?: RevisaoErroApuracao;
  localizarNota0111?: { escrituracaoId: string; nota: Registro };
  revisarSpedFiscal?: TipoPendenciaSpedFiscal;
}

export const estadoDocumentosInicial = (): EstadoDocumentos => ({ filtros: [], busca: '', ordem: null, aplicado: null });

export interface TelaDocumentosProps {
  cfopNatBc: Record<string, string>;
  estado: EstadoDocumentos;
  aoMudarEstado: (m: Partial<EstadoDocumentos>) => void;
  escrituracoes: Escrituracao[];
  versao: number;
  mudou: () => void;
  prefs: Preferencias;
  aoMudarPrefs: (p: Partial<Preferencias>) => void;
  /** Tipos de linha oferecidos no seletor desta tela (Documentos ou Cadastros). */
  tipos: readonly TipoLinhaTodos[];
  ramosDaAba?: HTMLElement | null;
  /** Tipo mostrado agora e troca (cada tela guarda o seu nas preferências). */
  tipo: TipoLinhaTodos;
  aoTrocarTipo: (t: TipoLinhaTodos) => void;
  /** Tela de cadastros: sem "Alterar tributação" e sem importar documentos. */
  cadastro?: boolean;
  acaoCadastro?: React.ReactNode;
  aoSalvarComoRegra: (tipo: TipoLinhaTodos, filtros: FormFiltro[], busca: string, acoes: Acao[]) => void;
}

export function TelaDocumentos({ cfopNatBc, estado, aoMudarEstado, escrituracoes, versao, mudou, prefs, aoMudarPrefs, aoSalvarComoRegra, tipos, ramosDaAba, tipo, aoTrocarTipo, cadastro, acaoCadastro }: TelaDocumentosProps) {
  const { filtros, busca, ordem, aplicado } = estado;
  const setFiltros = (f: FormFiltro[]) => {
    setSelecao(selecaoVazia());
    aoMudarEstado({ filtros: f });
  };
  const setBusca = (b: string) => {
    setSelecao(selecaoVazia());
    aoMudarEstado({ busca: b });
  };
  const setOrdem = (o: EstadoDocumentos['ordem']) => aoMudarEstado({ ordem: o });
  const setAplicado = (a: AplicadoLote | null) => aoMudarEstado({ aplicado: a });
  const [selecaoSalva, setSelecao] = useState<SelecaoLinhas>(selecaoVazia);
  const [importando, setImportando] = useState(false);

  // contagem de cada tipo de linha (para o seletor): soma os tamanhos, sem juntar arrays
  const contagens = useMemo(() => {
    const out = {} as Record<TipoLinhaTodos, number>;
    for (const t of tipos) out[t] = escrituracoes.reduce((n, e) => n + linhasDe(e, t).length, 0);
    return out;
  }, [escrituracoes, versao, tipos]);

  const revisandoFiscal = estado.revisarSpedFiscal === tipo;
  const revisaoErro = estado.revisarErroApuracao?.tipo === tipo ? estado.revisarErroApuracao : undefined;
  const nota0111 = !cadastro ? estado.localizarNota0111 : undefined;
  const linhasBase = useMemo(() => {
    if (nota0111) {
      const e = escrituracoes.find((a) => a.id === nota0111.escrituracaoId);
      return e ? linhasDe(e, tipo).filter((l) => l.doc === nota0111.nota) : [];
    }
    if (revisaoErro) {
      const e = escrituracoes.find((a) => a.id === revisaoErro.escrituracaoId);
      return e ? linhasPendentesDeApuracao(e, tipo, registrosPendentesDeApuracao(e, cfopNatBc, revisaoErro.codigos)) : [];
    }
    const todas = linhasDeTodas(escrituracoes, tipo);
    return revisandoFiscal ? todas.filter((l) => temPendenciaSpedFiscal(l.reg)) : todas;
  }, [escrituracoes, tipo, versao, revisandoFiscal, revisaoErro, cfopNatBc, nota0111]);

  const filtrosMotor = useMemo(() => montarFiltros(filtros), [filtros]);

  const { filtradas, filtroValido } = useMemo(() => {
    try {
      return { filtradas: filtrar(linhasBase, filtrosMotor, busca), filtroValido: true };
    } catch {
      return { filtradas: linhasBase, filtroValido: false };
    }
  }, [linhasBase, filtrosMotor, busca]);

  const linhas = useMemo(() => (ordem ? ordenar(filtradas, [{ coluna: ordem.coluna, desc: ordem.desc }]) : filtradas), [filtradas, ordem]);

  const totais = useMemo(() => somar(linhas), [linhas]);

  // A seleção é por índice: só vale para este conjunto de linhas, nesta ordem. Filtro,
  // busca, ordenação ou tipo de linha que mudam o conjunto limpam a seleção. Uma nova
  // renderização com as mesmas linhas (ex.: depois de editar uma célula, que só sobe a
  // `versao`) mantém a seleção. Como cada alteração refaz os objetos de linha, compara-se
  // o registro do arquivo que cada linha aponta (milissegundos, mesmo com centenas de milhares).
  const linhasAnteriores = useRef(linhas);
  const selecao = selecaoDaGrade(selecaoSalva, linhasAnteriores.current, linhas, mesmaLinha);
  useEffect(() => {
    linhasAnteriores.current = linhas;
    if (selecao !== selecaoSalva) setSelecao(selecao);
  }, [linhas, selecao, selecaoSalva]);

  const todasColunas = useMemo(() => colunas(tipo), [tipo]);
  const visiveis = useMemo(
    () => colunasVisiveis(tipo, todasColunas, prefs.colunas[tipo]),
    [tipo, todasColunas, prefs.colunas],
  );

  const colunasGrade = useMemo<ColunaGrade[]>(
    () =>
      visiveis.map((c) => {
        const calculada = COLUNAS_CALCULADAS[tipo]?.[c.id];
        const apresentacao = (tipo === 'imobDepreciacao' || tipo === 'imobAquisicao') && APRESENTACAO_IMOBILIZADO[c.id.split('.')[1]];
        return {
          id: c.id,
          rotulo: apresentacao ? apresentacao.rotulo : c.rotulo,
          tipo: c.tipo,
          largura: apresentacao ? apresentacao.largura : c.largura,
          editavel: c.editavel,
          calculada: !!calculada,
          ajuda: calculada ? `Calculado pelo sistema: ${calculada}. ${c.descricao ?? ''}` : (c.descricao ?? c.rotulo),
        };
      }),
    [visiveis, tipo],
  );

  const alvos = useMemo(() => alvosDasColunas(tipo), [tipo]);
  const colunasPorId = useMemo(() => new Map(todasColunas.map((c) => [c.id, c])), [todasColunas]);

  const quantidadeSelecionada = tamanhoSelecao(selecao, linhas.length);
  const entradaExcel = useRef<HTMLInputElement>(null);
  const [incluir, setIncluir] = useState(false);
  const [atualizacaoNotas, setAtualizacaoNotas] = useState<{
    previa: ReturnType<typeof prepararTotaisNotas>; linhas: typeof filtradas; versao: number;
  }>();
  const [notasAtualizadas, setNotasAtualizadas] = useState(0);
  const [analiseC175, setAnaliseC175] = useState<number>();
  const [duplicidadesExcluidas, setDuplicidadesExcluidas] = useState(0);
  const [importarPropria, setImportarPropria] = useState(false);
  const [importarFiscal, setImportarFiscal] = useState(false);
  const [previaExcel, setPreviaExcel] = useState<{ previa?: PreviaExcel; erro?: string; versao?: number } | null>(null);
  const nomeAbaExcel = cadastro ? 'Cadastros' : tipo === 'nfce' ? 'NFC-e (C175)' : 'Documentos';
  const aoExportarExcel = () => {
    const periodo = escrituracoes.length === 1 ? escrituracoes[0].periodo : 'multiplos-periodos';
    exportarGradeExcel(`${nomeAbaExcel.toLowerCase()}-${tipo}-${periodo}`, nomeAbaExcel, tipo, linhas);
  };
  const aoImportarExcel = async (arquivo: File) => {
    try {
      setPreviaExcel({ previa: prepararExcel(await arquivo.arrayBuffer(), arquivo.name, nomeAbaExcel, tipo, linhasBase, escrituracoes), versao });
    } catch (erro) {
      setPreviaExcel({ erro: (erro as Error).message });
    }
  };
  const totaisSelecao = useMemo(() => {
    if (!quantidadeSelecionada || quantidadeSelecionada > LIMITE_SOMA_SELECAO) return null;
    const idx = indicesSelecionados(selecao, linhas.length);
    const sel: LinhaQualquer[] = new Array(idx.length);
    for (let i = 0; i < idx.length; i++) sel[i] = linhas[idx[i]];
    return somar(sel);
  }, [selecao, linhas, quantidadeSelecionada]);

  const linhasSelecionadas = (): LinhaQualquer[] => {
    const idx = indicesSelecionados(selecao, linhas.length);
    const sel: LinhaQualquer[] = new Array(idx.length);
    for (let i = 0; i < idx.length; i++) sel[i] = linhas[idx[i]];
    return sel;
  };

  const trocarTipo = (t: TipoLinhaTodos) => {
    aoTrocarTipo(t);
    aoMudarEstado({ filtros: [], busca: '', ordem: null });
    setSelecao(selecaoVazia());
  };

  const alternarColuna = (id: string) => {
    const atuais = visiveis.map((c) => c.id);
    const novas = atuais.includes(id) ? atuais.filter((x) => x !== id) : todasColunas.filter((c) => atuais.includes(c.id) || c.id === id).map((c) => c.id);
    aoMudarPrefs({ colunas: { ...prefs.colunas, [tipo]: novas } });
  };

  const aoEditar = (iLinha: number, colunaId: string, novo: string): string | void => {
    const l = linhas[iLinha];
    const chave = chaveDeEdicao(tipo, colunaId);
    if (!l) return 'Linha não encontrada.';
    if (!chave) return 'Esta coluna não pode ser editada (vem do cadastro ou da nota).';
    const res = editarCampos(l, { [chave]: novo }, `Edição de ${coluna(tipo, colunaId)?.rotulo ?? colunaId}`);
    if (!res.ok) return res.erros[0]?.mensagem ?? 'Valor inválido.';
    mudou();
  };

  if (!escrituracoes.length) return null;

  const botaoTipo = (t: TipoLinhaTodos) => (
    <button key={t} type="button" aria-pressed={t === tipo} className={t === tipo ? 'ativa' : ''} onClick={() => trocarTipo(t)}>
      {ROTULO_TIPO[t]} <span className="num">({inteiro(contagens[t])})</span>
    </button>
  );
  const grupos = [
    { bloco: 'A', tipos: ['servico'] },
    { bloco: 'C', tipos: ['item', 'nota', 'nfce', 'energia'] },
    { bloco: 'D', tipos: ['frete'] },
    { bloco: 'F', tipos: ['f100', 'imobDepreciacao', 'imobAquisicao'] },
  ] as const;

  return (
    <>
      {ramosDaAba ? createPortal(
        <div className="seletor arvore-tipos" data-tour="tipo-linha">
          {acaoCadastro}
          {cadastro ? tipos.map(botaoTipo) : grupos.map(({ bloco, tipos: registros }) => (
            <div key={bloco} className="arvore-grupo">
              <span>Bloco {bloco}</span>
              {registros.filter((t) => tipos.includes(t)).map(botaoTipo)}
            </div>
          ))}
        </div>, ramosDaAba,
      ) : <div className="seletor" data-tour="tipo-linha">{acaoCadastro}{tipos.map(botaoTipo)}</div>}
      <div className="barra-secao envolve">
        <span className="espaco" />
        <details className="menu-colunas">
          <summary>Colunas ({visiveis.length} de {todasColunas.length})</summary>
          <div className="menu-colunas-lista">
            <button type="button" disabled={visiveis.length === todasColunas.length}
              onClick={() => aoMudarPrefs({ colunas: { ...prefs.colunas, [tipo]: todasColunas.map((c) => c.id) } })}>
              Selecionar todas
            </button>
            {todasColunas.map((c: Coluna) => (
              <label key={c.id}>
                <input type="checkbox" checked={visiveis.some((v) => v.id === c.id)} disabled={c.id === 'origemInclusao'} onChange={() => alternarColuna(c.id)} />
                {c.rotulo} <span className="fraco">{c.id}</span>
              </label>
            ))}
            <button className="ligacao" onClick={() => aoMudarPrefs({ colunas: { ...prefs.colunas, [tipo]: colunasPadrao(tipo) } })}>
              voltar ao padrão
            </button>
          </div>
        </details>
        <button disabled={!escrituracoes.length} onClick={() => setIncluir(true)}>Incluir</button>
        {tipo === 'nota' && <button type="button" className="primario" disabled={!filtradas.length || !filtroValido}
          onClick={() => {
            setNotasAtualizadas(0);
            setAtualizacaoNotas({ previa: prepararTotaisNotas(filtradas), linhas: filtradas, versao });
          }}>Atualizar</button>}
        {tipo === 'nfce' && <button onClick={() => { setDuplicidadesExcluidas(0); setAnaliseC175(versao); }}>Análise de duplicidades</button>}
        <button onClick={aoExportarExcel}>
          Exportar Excel ({inteiro(linhas.length)})
        </button>
        <button onClick={() => entradaExcel.current?.click()}>Importar de Excel</button>
        {(tipo === 'item' || tipo === 'nfce' || tipo === 'participante' || tipo === 'produto' || tipo === 'unidade' || tipo === 'conta' || tipo === 'servico' || tipo === 'frete' || tipo === 'energia' || tipo === 'f100' || tipo === 'imobDepreciacao' || tipo === 'imobAquisicao') && <button onClick={() => setImportarPropria(true)}>Importar planilha própria</button>}
        {(cadastro || tipo === 'nota' || tipo === 'item' || tipo === 'frete' || tipo === 'energia') && <button onClick={() => setImportarFiscal(true)}>Importar do SPED Fiscal</button>}
        <input type="file" hidden accept=".xlsx" ref={entradaExcel} onChange={(ev) => {
          const arquivo = ev.currentTarget.files?.[0];
          ev.currentTarget.value = '';
          if (arquivo) void aoImportarExcel(arquivo);
        }} />
      </div>

      {(tipo === 'item' || tipo === 'nfce' || tipo === 'participante' || tipo === 'produto' || tipo === 'unidade' || tipo === 'conta' || tipo === 'servico' || tipo === 'frete' || tipo === 'energia' || tipo === 'f100' || tipo === 'imobDepreciacao' || tipo === 'imobAquisicao') && importarPropria && <ImportarPlanilhaPropria key={tipo} cadastroPlanilha={tipo === 'participante' ? '0150' : tipo === 'produto' ? '0200' : tipo === 'unidade' ? '0190' : tipo === 'conta' ? '0500' : undefined} nfce={tipo === 'nfce'} servicos={tipo === 'servico'} fretes={tipo === 'frete'} energia={tipo === 'energia'} operacoes={tipo === 'f100' ? 'F100' : tipo === 'imobDepreciacao' ? 'F120' : tipo === 'imobAquisicao' ? 'F130' : undefined} escrituracoes={escrituracoes} versao={versao}
        aoImportar={mudou} aoFechar={() => setImportarPropria(false)} />}
      {importarFiscal && <ImportarSpedFiscal tipo={cadastro ? (tipo === 'conta' ? 'contas' : tipo === 'unidade' ? 'unidades' : 'cadastros') : tipo === 'frete' || tipo === 'energia' ? tipo : 'nota'} escrituracoes={escrituracoes} versao={versao}
        aoIncluir={mudou} aoFechar={() => setImportarFiscal(false)} />}
      {tipo === 'nota' && atualizacaoNotas && <AtualizarTotaisNotas previa={atualizacaoNotas.previa}
        vigente={atualizacaoNotas.versao === versao && atualizacaoNotas.linhas === filtradas}
        aoFechar={() => setAtualizacaoNotas(undefined)}
        aoAplicar={(n) => { setAtualizacaoNotas(undefined); setNotasAtualizadas(n); mudou(); }} />}
      {tipo === 'nota' && notasAtualizadas > 0 && <p className="aviso info" role="status">{notasAtualizadas} nota(s) com PIS e Cofins atualizados.</p>}
      {tipo === 'nfce' && analiseC175 !== undefined && <AnaliseDuplicidadesC175 escrituracoes={escrituracoes}
        vigente={analiseC175 === versao} aoFechar={() => setAnaliseC175(undefined)}
        aoExcluir={(n) => { setAnaliseC175(undefined); setDuplicidadesExcluidas(n); mudou(); }} />}
      {tipo === 'nfce' && duplicidadesExcluidas > 0 && <p className="aviso info" role="status">{inteiro(duplicidadesExcluidas)} registro(s) C175 excluído(s). A ação pode ser desfeita.</p>}
      {incluir && tipo === 'nfce' && <IncluirNfce escrituracoes={escrituracoes}
        aoFechar={() => setIncluir(false)} aoIncluir={() => { mudou(); setIncluir(false); }} />}
      {incluir && tipo === 'f100' && <IncluirF100 escrituracoes={escrituracoes} versao={versao}
        aoFechar={() => setIncluir(false)} aoIncluir={() => { mudou(); setIncluir(false); }} />}
      {incluir && tipo === 'servico' && <IncluirServico escrituracoes={escrituracoes} versao={versao}
        aoFechar={() => setIncluir(false)} aoIncluir={() => { mudou(); setIncluir(false); }} />}
      {incluir && (tipo === 'imobDepreciacao' || tipo === 'imobAquisicao') && <IncluirImobilizado
        registro={tipo === 'imobDepreciacao' ? 'F120' : 'F130'} escrituracoes={escrituracoes} versao={versao}
        aoFechar={() => setIncluir(false)} aoIncluir={() => { mudou(); setIncluir(false); }} />}
      {incluir && tipo !== 'nfce' && tipo !== 'f100' && tipo !== 'servico' && tipo !== 'imobDepreciacao' && tipo !== 'imobAquisicao' && <IncluirRegistro cfopNatBc={cfopNatBc} escrituracoes={escrituracoes} cadastro={cadastro ? (tipo === 'conta' ? '0500' : tipo === 'unidade' ? '0190' : tipo === 'participante' ? '0150' : '0200') : undefined}
        versao={versao} aoFechar={() => setIncluir(false)} aoIncluir={() => { mudou(); setIncluir(false); }} />}
      {previaExcel && (
        <Dialogo titulo="Importar de Excel" tamanho="largo" aoFechar={() => setPreviaExcel(null)} rodape={
          <button className="primario" disabled={!previaExcel.previa?.mudancas.length || !!previaExcel.previa.erros.length} onClick={() => {
            try {
              if (previaExcel.versao !== versao) throw new Error('Os dados mudaram desde a prévia. Importe a planilha novamente.');
              previaExcel.previa?.aplicar();
              mudou();
              setPreviaExcel(null);
            } catch (erro) {
              setPreviaExcel({ erro: (erro as Error).message });
            }
          }}>Aplicar importação</button>
        }>
          {previaExcel.erro && <p role="alert">{previaExcel.erro}</p>}
          {previaExcel.previa && (
            <>
              <p>{inteiro(previaExcel.previa.mudancas.length)} alteração(ões) ou inclusão(ões) previstas.</p>
              {!!previaExcel.previa.erros.length && <p role="alert">Corrija os erros antes de aplicar a importação.</p>}
              <ul>
                {previaExcel.previa.erros.map((erro, i) => <li key={`erro-${i}`}>{erro}</li>)}
                {previaExcel.previa.avisos.map((aviso, i) => <li key={`aviso-${i}`}>{aviso}</li>)}
                {previaExcel.previa.mudancas.map((mudanca, i) => <li key={`mudanca-${i}`}>{mudanca}</li>)}
              </ul>
            </>
          )}
        </Dialogo>
      )}

      {revisandoFiscal && <div className="aviso alerta barra-secao envolve" role="status">
        <span>{linhasBase.length ? 'Somente registros importados do SPED Fiscal com tributação pendente.' : 'Tributação preenchida. Volte a Apuração para recalcular.'}</span>
        <button onClick={() => aoMudarEstado({ revisarSpedFiscal: undefined })}>Mostrar todos os registros</button>
      </div>}

      {nota0111 && <div className="aviso alerta barra-secao envolve" role="status">
        <span>Nota {get(nota0111.nota, 'NUM_DOC')} · {nota0111.nota.reg} · {linhasBase.length ? 'Registro localizado na revisão do 0111.' : 'Sem itens nesta nota. Importe os itens correspondentes pela planilha própria.'}</span>
        <button onClick={() => aoMudarEstado({ localizarNota0111: undefined })}>Mostrar todos os registros</button>
      </div>}
      {revisaoErro && <div className="aviso alerta barra-secao envolve" role="status">
        <span>{linhasBase.length ? 'Somente registros do período ligados ao erro de apuração selecionado.' : 'Sem registros pendentes para esse erro. Volte a Apuração para recalcular.'}</span>
        <button onClick={() => aoMudarEstado({ revisarErroApuracao: undefined })}>Mostrar todos os registros</button>
      </div>}

      <ConstrutorFiltros
        tipo={tipo}
        filtros={filtros}
        aoMudar={setFiltros}
        busca={busca}
        aoMudarBusca={setBusca}
        contagem={{ filtradas: linhas.length, total: linhasBase.length }}
      />

      {aplicado && aplicado.tipo === tipo && (
        <div className="aviso info barra-secao envolve">
          <span>
            Aplicado em {inteiro(aplicado.resultado.linhas)} linha(s): {resumirAcoes(tipo, aplicado.acoes)}.
            {aplicado.resultado.excluidas > 0 && ` ${inteiro(aplicado.resultado.excluidas)} linha(s) excluída(s).`}
          </span>
          <span className="espaco" />
          {aplicado.selecaoEraOFiltro ? (
            <button
              data-tour="salvar-como-regra"
              onClick={() => aoSalvarComoRegra(aplicado.tipo, aplicado.filtros, aplicado.busca, aplicado.acoes)}
              title="Abre a aba Regras com este filtro e esta ação, para repetir em outros meses ou em outro cliente"
            >
              Salvar como regra
            </button>
          ) : (
            <span className="fraco" title="A regra guarda o filtro, não as linhas clicadas: filtre as linhas desejadas e use o selecionar tudo">
              linhas escolhidas à mão: para salvar como regra, filtre e selecione tudo
            </span>
          )}
          <button className="ligacao" onClick={() => setAplicado(null)}>
            ok
          </button>
        </div>
      )}
      {aplicado && aplicado.tipo === tipo && <AvisosDoMotor avisos={aplicado.avisos} titulo="Avisos da alteração aplicada" />}

      {(tipo === 'imobDepreciacao' || tipo === 'imobAquisicao') && (
        <div className="aviso info">
          <strong>Imobilizado: o que é dado de entrada e o que o sistema calcula.</strong>{' '}
          {tipo === 'imobDepreciacao'
            ? 'Dado de entrada: encargo de depreciação do mês, parcela sem direito a crédito, CST, alíquotas e o restante. Calculado (cabeçalhos em azul-claro): base = encargo − parcela sem crédito; valor = base × alíquota.'
            : 'Dado de entrada: valor de aquisição, parcela sem direito a crédito, nº de parcelas (IND_NR_PARC), CST, alíquotas e o restante. Calculado (cabeçalhos em azul-claro): base do crédito = aquisição − parcela sem crédito; base do mês = base do crédito ÷ nº de meses (1 = 1, 2 = 12, 3 = 24, 4 = 48, 5 = 6); valor = base do mês × alíquota. Com IND_NR_PARC 9 (outra periodicidade) o arquivo não diz o nº de meses: a base do mês é digitada e a ação avisa.'}{' '}
          Editar um dado de entrada refaz as colunas calculadas na hora (dá para desfazer).
        </div>
      )}

      <Grade
        colunas={colunasGrade}
        totalLinhas={linhas.length}
        valor={(i, colunaId) => textoDaCelula(linhas[i], colunaId, alvos.get(colunaId))}
        valorEdicao={(i, colunaId) => valorExibicao(linhas[i], colunaId)}
        dica={(i, colunaId) => dicaDaCelula(linhas[i], colunasPorId.get(colunaId), alvos.get(colunaId))}
        estadoCelula={(i, colunaId) => estadoDaCelula(linhas[i], alvos.get(colunaId))}
        estadoLinha={(i) => estadoDaLinha(linhas[i])}
        selecao={selecao}
        aoMudarSelecao={setSelecao}
        aoEditar={aoEditar}
        ordem={ordem}
        aoOrdenar={(c) => setOrdem(ordem?.coluna === c ? (ordem.desc ? null : { coluna: c, desc: true }) : { coluna: c, desc: false })}
        rodape={(colunaId) => totalDaColuna(colunaId, totais, colunasGrade[0]?.id ?? '')}
        vazio={linhasBase.length ? 'Nenhuma linha atende aos filtros.' : explicacaoTipoVazio(tipo, escrituracoes.length)}
      />

      {quantidadeSelecionada > 0 && (
        <PainelLote
          tipo={tipo}
          cadastro={cadastro}
          quantidade={quantidadeSelecionada}
          linhasSelecionadas={linhasSelecionadas}
          totais={totaisSelecao}
          colunasVisiveis={visiveis}
          aoLimpar={() => setSelecao(selecaoVazia())}
          aoAplicar={(resultado, acoes) => {
            setAplicado({
              resultado,
              acoes,
              avisos: [...resultado.avisos.map(textoAviso), ...avisosUltimaOperacao().map((a) => a.mensagem)],
              tipo,
              filtros,
              busca,
              selecaoEraOFiltro: selecao.tudo && selecao.indices.size === 0,
            });
            setSelecao(selecaoVazia());
            mudou();
          }}
        />
      )}

      {importando && (
        <ImportarDocumentos
          escrituracoes={escrituracoes}
          aoFechar={() => setImportando(false)}
          aoImportar={mudou}
        />
      )}
    </>
  );
}
