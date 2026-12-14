/**
 * Estado da sessão para o React.
 *
 * O motor altera a árvore de registros no lugar (sem criar objetos novos), então a
 * interface não pode depender de identidade de objeto para re-renderizar: guardamos
 * um contador de VERSÃO que sobe depois de qualquer operação (edição, regra,
 * importação, desfazer, refazer, recálculo) e entra nas dependências dos `useMemo`.
 *
 * Também fica aqui o estado da APURAÇÃO: o bloco M só é refeito em `recalcular`, e o
 * recálculo não entra no histórico. Qualquer mudança no histórico (editar, aplicar,
 * importar, desfazer, refazer) ou nas opções da apuração deixa o bloco M desatualizado
 * até o próximo recálculo; o download recalcula antes quando isso acontece.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { recalcularApuracao as apurar, type ConfigApuracao } from '../core/apuracao';
import { prepararSaldosSalvos } from './saldosSalvos';
import type { Escrituracao } from '../core/modelo';
import { aoMudarHistorico, desfazer, historico, limparHistorico, refazer, usoHistorico, type UsoHistorico } from '../core/operacao';
import { recalcular, type RelatorioRecalculo } from '../core/recalcular';
import { adicionarArquivo, criarSessao, abrirEscrituracao, removerEscrituracao, type Sessao } from '../core/sessao';
import { fraseHistorico } from './apuracaoUi';
import { criteriosDe, definirCriterio, type EscolhasCriterios, type IdCriterio } from '../core/apuracao';
import { estadoDe } from '../core/estado';
import {
  carregarArquivosSalvos,
  excluirArquivosSalvos,
  type ExclusaoBiblioteca,
  guardarArquivo,
  guardarSessaoAtiva,
  listarArquivosSalvos,
  type ArquivoCatalogo,
} from './persistencia';

const AVISO_EXCLUSAO_EM_OUTRA_ABA = 'Um ou mais períodos foram excluídos em outra aba. As edições desses períodos não foram salvas.';

export interface ErroArquivo {
  nomeArquivo: string;
  mensagem: string;
}

export interface EstadoSessao {
  sessao: Sessao;
  escrituracoes: Escrituracao[];
  /** Sobe a cada operação: use nas dependências dos `useMemo`. */
  versao: number;
  /** Chame depois de qualquer alteração feita pelo motor. */
  mudou: () => void;
  carregando: string | null;
  restaurando: boolean;
  catalogo: ArquivoCatalogo[];
  empresaAtiva: string | null;
  erroPersistencia: string | null;
  errosArquivo: ErroArquivo[];
  limparErrosArquivo: () => void;
  carregarArquivos: (arquivos: File[]) => Promise<void>;
  importarNaBiblioteca: (arquivos: File[]) => Promise<void>;
  excluirDaBiblioteca: (alvo: ExclusaoBiblioteca) => Promise<void>;
  abrirPeriodos: (ids: string[]) => Promise<void>;
  voltarParaBiblioteca: () => Promise<void>;
  fechar: (id: string) => void;
  desfazerAgora: () => void;
  refazerAgora: () => void;
  podeDesfazer: boolean;
  podeRefazer: boolean;
  descricaoDesfazer: string;
  descricaoRefazer: string;
  /** "Desfazer disponível para as últimas N ações (...)". */
  fraseHistorico: string;
  uso: UsoHistorico;
  /** Relatório do último recálculo (null = ainda não recalculado nesta sessão). */
  relatorios: RelatorioRecalculo[] | null;
  /** Houve edição (ou mudança de opção) depois do último recálculo: o bloco M está velho. */
  apuracaoDesatualizada: boolean;
  /**
   * Recalcula totais, cadastros, bloco M e contadores, empresa por empresa (cada CNPJ com os
   * seus critérios). `cnpjs` limita as empresas (padrão: todas). Lança erro se faltar
   * critério ou se o motor falhar: quem chama confere `criteriosPendentes` antes.
   */
  recalcularApuracao: (cnpjs?: Set<string>) => Promise<RelatorioRecalculo[]>;
  /** Grava os critérios confirmados na rotina; se algum mudou, a apuração fica desatualizada. */
  confirmarCriterios: (escolhas: Record<string, EscolhasCriterios>) => void;
  mudarConfig: (m: Partial<ConfigApuracao>) => void;
}

/** Devolve o fio de execução ao navegador (para a tela não congelar entre arquivos). */
function respirar(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

export function useSessao(): EstadoSessao {
  const ref = useRef<Sessao | null>(null);
  ref.current ??= criarSessao();
  const sessao = ref.current;

  const [versao, setVersao] = useState(0);
  const [carregando, setCarregando] = useState<string | null>(null);
  const [errosArquivo, setErrosArquivo] = useState<ErroArquivo[]>([]);
  const [hist, setHist] = useState(() => ({ lista: historico(), uso: usoHistorico() }));
  const [relatorios, setRelatorios] = useState<RelatorioRecalculo[] | null>(null);
  const [desatualizada, setDesatualizada] = useState(false);
  const [restaurando, setRestaurando] = useState(true);
  const [catalogo, setCatalogo] = useState<ArquivoCatalogo[]>([]);
  const [empresaAtiva, setEmpresaAtiva] = useState<string | null>(null);
  const [erroPersistencia, setErroPersistencia] = useState<string | null>(null);
  const recalculouRef = useRef(false);
  const recalculoEmCurso = useRef(false);

  const mudou = useCallback(() => setVersao((v) => v + 1), []);

  // A abertura começa pelo catálogo leve; os arquivos só entram na memória depois da escolha.
  useEffect(() => {
    let ativo = true;
    void listarArquivosSalvos().then((itens) => {
      if (!ativo) return;
      setCatalogo(itens);
      setRestaurando(false);
    }).catch((err) => {
      if (!ativo) return;
      setErroPersistencia((err as Error)?.message ?? String(err));
      setRestaurando(false);
    });
    return () => { ativo = false; };
  }, [sessao, mudou]);

  useEffect(() => {
    if (restaurando || !empresaAtiva) return;
    let ativo = true;
    const timer = window.setTimeout(() => {
      void guardarSessaoAtiva(sessao, desatualizada, relatorios).then(async (excluidos) => {
        const itens = await listarArquivosSalvos();
        if (ativo) {
          setCatalogo(itens);
          setErroPersistencia(excluidos.length ? AVISO_EXCLUSAO_EM_OUTRA_ABA : null);
        }
      }).catch((err) => {
        if (ativo) setErroPersistencia((err as Error)?.message ?? String(err));
      });
    }, 250);
    return () => { ativo = false; window.clearTimeout(timer); };
  }, [sessao, versao, restaurando, empresaAtiva, sessao.config, sessao.regras, desatualizada, relatorios]);

  useEffect(() => {
    if (usoHistorico().operacoes) limparHistorico();
    setHist({ lista: historico(), uso: usoHistorico() });
  }, []);

  // Toda mudança no histórico é uma mudança nos documentos (ou a volta de uma): o bloco M
  // gravado na árvore deixa de corresponder a eles até recalcular.
  useEffect(
    () =>
      aoMudarHistorico(() => {
        setHist({ lista: historico(), uso: usoHistorico() });
        setDesatualizada(true);
      }),
    [],
  );

  const carregarArquivos = useCallback(
    async (arquivos: File[]) => {
      const erros: ErroArquivo[] = [];
      for (let i = 0; i < arquivos.length; i++) {
        const f = arquivos[i];
        setCarregando(`Lendo ${i + 1} de ${arquivos.length}: ${f.name}...`);
        await respirar();
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const lido = abrirEscrituracao(bytes, f.name);
          if (empresaAtiva && lido.cnpj !== empresaAtiva) throw new Error('Este arquivo é de outra empresa. Volte à lista e abra essa empresa antes de acrescentá-lo.');
          const configAntes = sessao.config;
          const e = adicionarArquivo(sessao, bytes, f.name);
          e.id = crypto.randomUUID();
          try {
            await guardarArquivo(e, sessao.escrituracoes.some((m) => m.alterada));
          } catch (err) {
            sessao.escrituracoes = sessao.escrituracoes.filter((m) => m !== e);
            sessao.config = configAntes;
            throw err;
          }
        } catch (err) {
          erros.push({ nomeArquivo: f.name, mensagem: (err as Error)?.message ?? String(err) });
        }
        setVersao((v) => v + 1);
      }
      setCarregando(null);
      // Com meses já editados, um mês novo muda o encadeamento do saldo credor.
      if (sessao.escrituracoes.some((e) => e.alterada)) setDesatualizada(true);
      if (erros.length) setErrosArquivo((e) => [...e, ...erros]);
    },
    [sessao, empresaAtiva],
  );

  const importarNaBiblioteca = useCallback(async (arquivos: File[]) => {
    const erros: ErroArquivo[] = [];
    const chaves = new Set(catalogo.map((m) => `${m.cnpj}|${m.periodo}`));
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i];
      setCarregando(`Lendo ${i + 1} de ${arquivos.length}: ${f.name}...`);
      await respirar();
      try {
        const temporaria = criarSessao(sessao.config);
        adicionarArquivo(temporaria, new Uint8Array(await f.arrayBuffer()), f.name);
        const e = temporaria.escrituracoes[0];
        const idPeriodo = `${e.cnpj}|${e.periodo}`;
        if (chaves.has(idPeriodo)) throw new Error(`Já existe um arquivo de ${e.nome} no período ${e.periodo}.`);
        e.id = crypto.randomUUID();
        await guardarArquivo(e);
        chaves.add(idPeriodo);
      } catch (err) {
        erros.push({ nomeArquivo: f.name, mensagem: (err as Error)?.message ?? String(err) });
      }
    }
    setCarregando(null);
    try {
      setCatalogo(await listarArquivosSalvos());
      setErroPersistencia(null);
    } catch (err) {
      setErroPersistencia((err as Error)?.message ?? String(err));
    }
    if (erros.length) setErrosArquivo((e) => [...e, ...erros]);
  }, [catalogo, sessao.config]);

  const excluirDaBiblioteca = useCallback(async (alvo: ExclusaoBiblioteca) => {
    setCarregando('Excluindo arquivos salvos...');
    setErroPersistencia(null);
    let excluiu = false;
    try {
      await excluirArquivosSalvos(alvo);
      excluiu = true;
      setCatalogo((itens) => itens.filter((m) => !alvo.ids.includes(m.id)));
    } catch (err) {
      setErroPersistencia((err as Error)?.message ?? String(err));
    }
    try {
      setCatalogo(await listarArquivosSalvos());
    } catch (err) {
      if (excluiu) setErroPersistencia((err as Error)?.message ?? String(err));
    } finally {
      setCarregando(null);
    }
  }, []);

  const abrirPeriodos = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const selecionados = catalogo.filter((m) => ids.includes(m.id));
    const cnpjs = new Set(selecionados.map((m) => m.cnpj));
    if (selecionados.length !== ids.length || cnpjs.size !== 1) {
      setErroPersistencia('Escolha períodos de uma única empresa. Atualize a lista e tente novamente.');
      return;
    }
    setCarregando('Abrindo os períodos escolhidos...');
    try {
      const salva = await carregarArquivosSalvos(ids, sessao.config, sessao.regras);
      sessao.config = salva.config;
      sessao.regras = salva.regras;
      sessao.escrituracoes = salva.escrituracoes;
      for (const e of sessao.escrituracoes) estadoDe(e);
      limparHistorico();
      setHist({ lista: historico(), uso: usoHistorico() });
      setRelatorios(salva.relatorios);
      setDesatualizada(salva.apuracaoDesatualizada);
      recalculouRef.current = salva.relatorios.length > 0;
      setEmpresaAtiva([...cnpjs][0]);
      setErroPersistencia(null);
      mudou();
    } catch (err) {
      setErroPersistencia((err as Error)?.message ?? String(err));
    } finally {
      setCarregando(null);
    }
  }, [catalogo, sessao, mudou]);

  const voltarParaBiblioteca = useCallback(async () => {
    if (empresaAtiva) {
      setCarregando('Salvando os períodos desta empresa...');
      try {
        const excluidos = await guardarSessaoAtiva(sessao, desatualizada, relatorios);
        setCatalogo(await listarArquivosSalvos());
        if (excluidos.length) setErroPersistencia(AVISO_EXCLUSAO_EM_OUTRA_ABA);
      } catch (err) {
        setErroPersistencia((err as Error)?.message ?? String(err));
        setCarregando(null);
        return;
      }
    }
    limparHistorico();
    sessao.escrituracoes = [];
    setRelatorios(null);
    setDesatualizada(false);
    recalculouRef.current = false;
    setEmpresaAtiva(null);
    setCarregando(null);
    setErrosArquivo([]);
    mudou();
  }, [empresaAtiva, sessao, desatualizada, relatorios, mudou]);

  const fechar = useCallback(
    (id: string) => {
      removerEscrituracao(sessao, id);
      mudou();
    },
    [sessao, mudou],
  );

  const desfazerAgora = useCallback(() => {
    desfazer();
    mudou();
  }, [mudou]);

  const refazerAgora = useCallback(() => {
    refazer();
    mudou();
  }, [mudou]);

  const recalcularApuracao = useCallback(
    async (cnpjs?: Set<string>) => {
      // O motor aplica os critérios de cada empresa (config.criteriosPorCnpj) e recusa a
      // empresa com critério pendente (aviso CRITERIOS_PENDENTES, recalculada: false).
      const meses = cnpjs ? sessao.escrituracoes.filter((e) => cnpjs.has(e.cnpj)) : [...sessao.escrituracoes];
      if (recalculoEmCurso.current) throw new Error('Já há um recálculo em andamento.');
      const config = sessao.config;
      recalculoEmCurso.current = true;
      try {
        const anteriores = await prepararSaldosSalvos(meses, config);
        const atuais = cnpjs ? sessao.escrituracoes.filter((e) => cnpjs.has(e.cnpj)) : sessao.escrituracoes;
        if (sessao.config !== config || atuais.length !== meses.length || meses.some((e, i) => e !== atuais[i])) {
          throw new Error('Os períodos abertos ou os critérios mudaram. Clique em Recalcular apuração novamente.');
        }
        const r = recalcular(meses, config, { todas: true, apuracao: (alvos, cfg) => apurar(alvos, cfg, anteriores) });
        recalculouRef.current = true;
        const feitos = new Set(r.map((x) => x.escrituracaoId));
        setRelatorios((ant) => [...(ant ?? []).filter((x) => !feitos.has(x.escrituracaoId)), ...r]);
        // outras empresas que não entraram neste recálculo não mudam o estado "desatualizado"
        if (!cnpjs || sessao.escrituracoes.every((e) => cnpjs.has(e.cnpj) || !e.alterada)) setDesatualizada(false);
        mudou();
        return r;
      } finally {
        recalculoEmCurso.current = false;
      }
    },
    [sessao, mudou],
  );

  const confirmarCriterios = useCallback(
    (escolhas: Record<string, EscolhasCriterios>) => {
      let cfg = sessao.config;
      let mudouAlgo = false;
      for (const [cnpj, e] of Object.entries(escolhas)) {
        const atual = criteriosDe(cfg, cnpj) as Record<IdCriterio, unknown>;
        for (const [id, v] of Object.entries(e) as [IdCriterio, EscolhasCriterios[IdCriterio]][]) {
          if (atual[id] === v) continue;
          cfg = definirCriterio(cfg, cnpj, id, v); // devolve configuração nova
          mudouAlgo = true;
        }
      }
      if (mudouAlgo) {
        sessao.config = cfg;
        // Só fica "desatualizada" se já houve recálculo ou edição: arquivo intocado continua
        // com o bloco M original, que é o que vai para o download.
        if (recalculouRef.current || sessao.escrituracoes.some((e) => e.alterada)) setDesatualizada(true);
      }
      mudou();
    },
    [sessao, mudou],
  );

  const mudarConfig = useCallback(
    (m: Partial<ConfigApuracao>) => {
      sessao.config = { ...sessao.config, ...m };
      setDesatualizada(true);
      mudou();
    },
    [sessao, mudou],
  );

  // `versao` entra de propósito: a lista é a mesma array mutada pelo motor.
  const escrituracoes = useMemo(() => sessao.escrituracoes.slice(), [sessao, versao]);

  const ultimo = hist.lista.desfazer[hist.lista.desfazer.length - 1];
  const proximo = hist.lista.refazer[hist.lista.refazer.length - 1];

  return {
    sessao,
    escrituracoes,
    versao,
    mudou,
    carregando,
    erroPersistencia,
    restaurando,
    catalogo,
    empresaAtiva,
    errosArquivo,
    limparErrosArquivo: () => setErrosArquivo([]),
    carregarArquivos,
    importarNaBiblioteca,
    excluirDaBiblioteca,
    abrirPeriodos,
    voltarParaBiblioteca,
    fechar,
    desfazerAgora,
    refazerAgora,
    podeDesfazer: hist.uso.paraDesfazer > 0,
    podeRefazer: hist.uso.paraRefazer > 0,
    descricaoDesfazer: ultimo ? `Desfazer: ${ultimo.descricao}` : 'Nada para desfazer',
    descricaoRefazer: proximo ? `Refazer: ${proximo.descricao}` : 'Nada para refazer',
    fraseHistorico: fraseHistorico(hist.uso),
    uso: hist.uso,
    relatorios,
    apuracaoDesatualizada: desatualizada && escrituracoes.length > 0,
    recalcularApuracao,
    confirmarCriterios,
    mudarConfig,
  };
}
