import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { normalizarCampo } from '../core/edicao';
import { get, type Escrituracao } from '../core/modelo';
import { indices } from '../core/cadastros';
import { CamposConta, CamposParticipante, CamposProduto, CamposUnidade } from './IncluirRegistro';
import { codigoCadastro, nomeCadastro, opcoesCadastro, prepararInclusao, type Valores } from './inclusaoManual';
import { exportarExcel } from './exportarExcel';
import { periodoIso, spedParaBr } from '../core/util';
import { aplicarMapeamentoNomeado, atualizarMapaSalvo, excluirMapeamentoNomeado, lerMapeamentosNomeados, salvarMapeamentoNomeado } from './mapeamentosPlanilha';
import { Dialogo } from './Dialogo';
import { ACOES_PLANILHA, abrirPlanilhaPropria, CAMPOS_PLANILHA, formatoPlanilha, lerFolhaPropria, prepararPlanilhaPropria, sugerirMapa, type AcaoPendencia, type PendenciaCadastroPlanilha, type TratamentoPendencia } from './planilhaPropria';
import { camposPlanilhaServico, FOLHAS_SERVICOS, prepararPlanilhaServicos, sugerirMapaServico, type FolhaServico, type TipoFolhaServico } from './planilhaServicos';
import { camposPlanilhaFrete, FOLHAS_FRETES, prepararPlanilhaFretes, sugerirMapaFrete, type FolhaFrete, type TipoFolhaFrete } from './planilhaFretes';
import { camposPlanilhaOperacao, FILHOS_OPERACAO, FOLHAS_OPERACOES, prepararPlanilhaOperacoes, sugerirMapaOperacao, type FolhaOperacao, type RegistroPrincipal, type TipoFolhaOperacao } from './planilhaOperacoes';

import { camposPlanilhaEnergia, FOLHAS_ENERGIA, prepararPlanilhaEnergia, sugerirMapaEnergia, type FolhaEnergia, type TipoFolhaEnergia } from './planilhaEnergia';

import { CAMPOS_PLANILHA_NFCE, CAMPOS_PLANILHA_NFCE_COMPLETA, CAMPOS_EXCLUSAO_NFCE, prepararExclusaoPlanilhaNfce, prepararPlanilhaNfce, sugerirMapaExclusaoNfce, sugerirMapaNfce } from './planilhaNfce';

import { camposPlanilhaCadastro, prepararPlanilhaCadastro, sugerirMapaCadastro, type CadastroPlanilha } from './planilhaCadastros';

type TipoFolha = TipoFolhaServico | TipoFolhaFrete | TipoFolhaOperacao | TipoFolhaEnergia;
type FolhaConfigurada = FolhaServico | FolhaFrete | FolhaOperacao;
type Acao = keyof typeof ACOES_PLANILHA;
type Previa = ReturnType<typeof prepararPlanilhaPropria>;
const TAMANHO_PAGINA = 100;
const ACOES_PENDENCIA = { corrigir: 'Corrigir', ignorar: 'Ignorar' } as const;
type Correcao = PendenciaCadastroPlanilha & { linha: number; cnpj: string; periodo: string; chaveAcesso: string };

function CorrigirCadastroPlanilha({ correcao, destino, aoSalvar, aoFechar }: {
  correcao: Correcao; destino: Escrituracao; aoSalvar: (codigo: string, criou: boolean) => void; aoFechar: () => void;
}) {
  const { registro, cnpj, periodo, codigo } = correcao;
  const campoCodigo = codigoCadastro[registro];
  const [valores, setValores] = useState<Valores>({ [campoCodigo]: codigo });
  const [erro, setErro] = useState('');
  const unidades = opcoesCadastro(destino, cnpj, '0190');
  const salvar = () => {
    try {
      const normalizado = normalizarCampo(registro, campoCodigo, valores[campoCodigo] ?? '');
      if ('erro' in normalizado) throw new Error(normalizado.erro);
      const codigoFinal = normalizado.valor;
      if (!codigoFinal) throw new Error('Informe o código do cadastro.');
      const existente = opcoesCadastro(destino, cnpj, registro)?.has(codigoFinal);
      if (!existente) prepararInclusao(destino, cnpj, [{ tipo: registro, valores, avulso: true }]).confirmar();
      aoSalvar(codigoFinal, !existente);
    } catch (e) { setErro((e as Error).message); }
  };
  return <Dialogo titulo={'Correção · ' + nomeCadastro[registro] + ' (' + registro + ')'}
    tamanho={registro === '0190' ? 'compacto' : 'normal'} subtitulo={cnpj + ' · ' + periodo + (codigo ? ' · Código ' + codigo : '')} aoFechar={aoFechar}
    rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" onClick={salvar}>Salvar e reavaliar</button></>}>
    {registro === '0150'
      ? <CamposParticipante valores={valores} mudar={setValores} codigoFixo={!!codigo} />
      : registro === '0200'
        ? <CamposProduto valores={valores} mudar={setValores} codigoFixo={!!codigo} />
        : registro === '0190'
          ? <CamposUnidade valores={valores} mudar={setValores} codigoFixo={!!codigo} />
          : <CamposConta valores={valores} mudar={setValores} codigoFixo={!!codigo} />}
    {registro === '0200' && <label className="produto-unidade-correcao">Unidade de inventário *
      <select value={valores.UNID_INV ?? ''} onChange={(ev) => setValores({ ...valores, UNID_INV: ev.currentTarget.value })}>
        <option value="">Selecione</option>
        {[...unidades ?? []].map(([unidade, reg]) => <option key={unidade} value={unidade}>{unidade} · {get(reg, 'DESCR')}</option>)}
      </select>
    </label>}
    {erro && <p role="alert" className="aviso erro">{erro}</p>}
  </Dialogo>;
}

export function resumoImportacao(previa: Previa) {
  const alteracoes = previa.linhas.filter((l) => l.resultado === 'Alterar nota sem itens' || l.resultado === 'Alterar item' || l.resultado === 'Alterar participante' || l.resultado === 'Alterar conta' || l.resultado === 'Alterar unidade');
  const inclusoes = previa.linhas.filter((l) => l.resultado === 'Incluir item' || l.resultado === 'Incluir nota e item' || l.resultado === 'Incluir participante' || l.resultado === 'Incluir conta' || l.resultado === 'Incluir unidade');
  const semItens = previa.linhas.filter((l) => l.resultado === 'Incluir nota sem itens');
  const complementos = previa.linhas.filter((l) => l.resultado === 'Incluir complemento' || l.resultado === 'Alterar complemento');
  const fretes = previa.linhas.filter((l) => /^(Incluir|Alterar) (frete|operação|documento)$/.test(l.resultado));
  const exclusoes = previa.linhas.filter((l) => l.resultado === 'Excluir C175' && !l.erro);
  const importadas = [...alteracoes, ...inclusoes, ...semItens, ...complementos, ...fretes, ...exclusoes];
  const conferidasComPendencia = previa.linhas.filter((l) => !l.erro && l.resultado === 'Sem alterações' && !!l.cadastros?.length);
  const c100NfceIncluidos = importadas.filter((l) => l.cabecalhoNfce === 'incluir').length;
  const c100NfceAlterados = importadas.filter((l) => l.cabecalhoNfce === 'alterar').length;
  const aptas = importadas.length + conferidasComPendencia.length;
  const notasConvertidas = alteracoes.filter((l) => l.normalizarNotaSemItens).length;
  const processosNaLinha = importadas.reduce((total, l) => total + (l.processosVinculados ?? 0), 0);
  const cadastros = [...importadas, ...conferidasComPendencia].flatMap((l) => (l.cadastros ?? []).map((cadastro) => ({ linha: l, cadastro })));
  return { alteracoes, inclusoes, exclusoes, semItens, complementos, fretes, importadas, aptas, c100NfceIncluidos, c100NfceAlterados, conferidasComPendencia, notasConvertidas, processosNaLinha, cadastros, recusadas: previa.linhas.filter((l) => l.erro) };
}

function baixarRelatorio(nome: string, folha: string, previa: Previa) {
  const resumo = resumoImportacao(previa);
  const servicos = previa.linhas.some((l) => l.folha);
  const direto = previa.linhas.some((l) => /^(?:[DF]|C500$)/.test(l.registro ?? ''));
  const rotulo = previa.linhas.some((l) => l.registro?.startsWith('F')) ? 'Operações' : previa.linhas.some((l) => l.registro === 'C500') ? 'Documentos de energia' : 'Fretes';
  const cadastroParticipantes = previa.linhas.some((l) => l.registro === '0150');
  const cadastroProdutos = previa.linhas.some((l) => l.registro === '0200');
  const cadastroContas = previa.linhas.some((l) => l.registro === '0500');
  const cadastroUnidades = previa.linhas.some((l) => l.registro === '0190');
  const cadastro = cadastroParticipantes || cadastroProdutos || cadastroContas || cadastroUnidades;
  const camposFolha = servicos ? ['Folha', 'Registro'] : [];
  const origemFolha = (l: Previa['linhas'][number]) => servicos ? [l.folha ?? '', l.registro ?? ''] : [];
  const titulos = [...camposFolha, 'Linha no Excel', 'Estabelecimento', 'Período', ...(cadastroParticipantes ? ['Participante', 'Código do participante'] : cadastroProdutos ? ['Descrição do item', 'Código do item'] : cadastroContas ? ['Nome da conta', 'Código · data · referencial'] : cadastroUnidades ? ['Descrição da unidade', 'Código da unidade'] : ['Nota', 'Chave de acesso', 'Item']), 'Resultado', 'Detalhe', 'Campos da planilha'];
  const registrar = (l: Previa['linhas'][number]) =>
    [...origemFolha(l), l.linhaExcel ?? l.linha, l.cnpj, l.periodo, l.nota, ...(cadastro ? [] : [l.chaveAcesso]), l.item, l.resultado, l.detalhe, l.dados ?? ''];
  const aba = (linhas: Previa['linhas']) => ({ titulos, linhas: linhas.map(registrar) });
  exportarExcel('relatorio-importacao-' + nome.replace(/\.xlsx?$/i, ''), 'Resumo', ['Informação', 'Valor'], [
    ['Arquivo', nome], ['Folha', folha],
    ...(direto ? [[rotulo + ' · Inclusões', previa.notasNovas], [rotulo + ' · Alterações', resumo.fretes.filter((l) => l.resultado.startsWith('Alterar')).length]]
      : cadastro ? [[cadastroUnidades ? 'Unidades alteradas' : cadastroContas ? 'Contas alteradas' : cadastroProdutos ? 'Itens alterados' : 'Participantes alterados', resumo.alteracoes.length], [cadastroUnidades ? 'Unidades incluídas' : cadastroContas ? 'Contas incluídas' : cadastroProdutos ? 'Itens incluídos' : 'Participantes incluídos', resumo.inclusoes.length]]
      : [['Itens alterados', resumo.alteracoes.length - resumo.notasConvertidas], ...(resumo.notasConvertidas ? [['Notas convertidas em C100 sem filhos', resumo.notasConvertidas]] : []), ['Itens incluídos', resumo.inclusoes.length], ...(!previa.linhas.some((l) => l.registro === 'C175') ? [['Notas incluídas', previa.notasNovas]] : [])]),
    ...(resumo.c100NfceIncluidos || resumo.c100NfceAlterados ? [['C100 incluídos', resumo.c100NfceIncluidos], ['C100 alterados', resumo.c100NfceAlterados]] : []),
    ...(servicos ? [['Complementos importados', resumo.complementos.length]] : []),
    ...(resumo.processosNaLinha ? [['Processos vinculados na mesma linha', resumo.processosNaLinha]] : []),
    ...(resumo.conferidasComPendencia.length ? [['Linhas conferidas sem alteração', resumo.conferidasComPendencia.length]] : []),
    ...(resumo.exclusoes.length ? [['C175 excluídos', resumo.exclusoes.length]] : []),
    ['Vínculos de cadastro pendentes', resumo.cadastros.length], ['Linhas não importadas', resumo.recusadas.length],
  ], {
    'Alterações': aba([...resumo.alteracoes, ...resumo.fretes.filter((l) => l.resultado.startsWith('Alterar'))]),
    'Inclusões': aba([...resumo.inclusoes, ...resumo.semItens, ...resumo.fretes.filter((l) => l.resultado.startsWith('Incluir'))]),
    ...(servicos ? { 'Complementos': aba(resumo.complementos) } : {}),
    'Cadastros pendentes': {
      titulos: [...camposFolha, 'Linha no Excel', 'Estabelecimento', 'Período', 'Nota', 'Chave de acesso', 'Item', 'Cadastro', 'Código'],
      linhas: resumo.cadastros.map(({ linha: l, cadastro }) => [...origemFolha(l), l.linhaExcel ?? l.linha, l.cnpj, l.periodo, l.nota, l.chaveAcesso, l.item, cadastro.registro, cadastro.codigo]),
    },
    ...(resumo.exclusoes.length ? { 'Exclusões': aba(resumo.exclusoes) } : {}),
    'Não importados': aba(resumo.recusadas),
    'Sem alterações': aba(previa.linhas.filter((l) => l.resultado === 'Sem alterações')),
  });
}
const chaveMapa = (titulos: string[], escopo = '') => 'sped:mapa-' + (escopo || 'c100-c170') + ':' + JSON.stringify(titulos);

function mapaInicial(titulos: string[], escopo = '', campos = CAMPOS_PLANILHA) {
  try {
    const antigo: unknown = JSON.parse(localStorage.getItem(chaveMapa(titulos, escopo)) ?? 'null');
    const salvo = Array.isArray(antigo) ? atualizarMapaSalvo(antigo, escopo) : null;
    if (Array.isArray(salvo) && salvo.length === titulos.length &&
      salvo.every((v) => v === '' || campos.some(({ id }) => id === v))) return salvo as string[];
  } catch { /* O formulário também funciona sem armazenamento local. */ }
  return titulos.map(() => '');
}

export function ImportarPlanilhaPropria({ escrituracoes, versao, aoImportar, aoFechar, cadastroPlanilha, nfce = false, servicos = false, fretes = false, energia = false, operacoes }: {
  escrituracoes: Escrituracao[]; versao: number; aoImportar: () => void; aoFechar: () => void; cadastroPlanilha?: CadastroPlanilha; nfce?: boolean; servicos?: boolean; fretes?: boolean; energia?: boolean; operacoes?: RegistroPrincipal;
}) {
  const [nfceComC100, setNfceComC100] = useState(false);
  const [nfceExcluir, setNfceExcluir] = useState(false);
  const [arquivo, setArquivo] = useState<{ nome: string; pasta: ReturnType<typeof abrirPlanilhaPropria> }>();
  const [folha, setFolha] = useState<ReturnType<typeof lerFolhaPropria>>();
  const [nomeFolha, setNomeFolha] = useState('');
  const [mapa, setMapa] = useState<string[]>([]);
  const [tipoFolha, setTipoFolha] = useState<TipoFolha>('Principal');
  const [folhasConfiguradas, setFolhasConfiguradas] = useState<Partial<Record<TipoFolha, FolhaConfigurada>>>({});
  const f100 = operacoes === 'F100';
  const processoNaLinha = operacoes ? FILHOS_OPERACAO[operacoes] : undefined;
  const [confirmaInclusoes, setConfirmaInclusoes] = useState(false);
  const [mostrarPosicoes, setMostrarPosicoes] = useState(false);
  const [paresVisiveis, setParesVisiveis] = useState(2);
  const processoMapeavel = processoNaLinha ?? (tipoFolha === 'Principal' ? fretes ? 'D111' : energia ? 'C509' : servicos ? 'A111' : undefined : undefined);
  const perfil = operacoes === 'F130' ? 'aquisicao' : operacoes === 'F120' ? 'depreciacao' : operacoes ? 'operacoes' : energia ? 'energia' : fretes ? 'fretes' : servicos ? 'servicos' : '';
  const tiposDisponiveis = operacoes ? FOLHAS_OPERACOES : energia ? FOLHAS_ENERGIA : fretes ? FOLHAS_FRETES : FOLHAS_SERVICOS;
  const escopoDaFolha = (tipo: TipoFolha) => perfil ? perfil + '-' + tipo.toLowerCase() : nfce ? nfceExcluir ? 'nfce-excluir' : nfceComC100 ? 'nfce-c100-c175' : 'nfce' : cadastroPlanilha === '0150' ? 'participantes' : cadastroPlanilha === '0200' ? 'produtos' : cadastroPlanilha === '0500' ? 'contas' : cadastroPlanilha === '0190' ? 'unidades' : '';
  const camposDaFolha = (tipo: TipoFolha, colunas = folha?.titulos.length ?? 0) => (operacoes ? camposPlanilhaOperacao(tipo as TipoFolhaOperacao, operacoes, colunas)
    : energia ? camposPlanilhaEnergia(tipo as TipoFolhaEnergia, colunas)
    : fretes ? camposPlanilhaFrete(tipo as TipoFolhaFrete, colunas)
    : servicos ? camposPlanilhaServico(tipo as TipoFolhaServico, colunas) : nfce ? nfceExcluir ? CAMPOS_EXCLUSAO_NFCE : nfceComC100 ? CAMPOS_PLANILHA_NFCE_COMPLETA : CAMPOS_PLANILHA_NFCE : cadastroPlanilha ? camposPlanilhaCadastro(cadastroPlanilha) : CAMPOS_PLANILHA).filter(({ id }) => id !== 'acao');
  const escopo = escopoDaFolha(tipoFolha);
  const campos = camposDaFolha(tipoFolha);
  const posicoesEnergia = energia ? campos.filter(({ id }) => id === 'posicao' || id.endsWith('.POSICAO')) : [];
  const posicoesOcultas = mostrarPosicoes ? [] : posicoesEnergia.filter(({ id }) => !mapa.includes(id));
  const [mapeamentos, setMapeamentos] = useState(() => lerMapeamentosNomeados(escopo, campos));
  const [idMapeamento, setIdMapeamento] = useState('');
  const [nomeMapeamento, setNomeMapeamento] = useState('');
  const [acaoMapa, setAcaoMapa] = useState<'salvar' | 'excluir'>();
  const [erroMapa, setErroMapa] = useState('');
  const caixaMapa = useRef<HTMLDialogElement>(null);
  const tabelaMapa = useRef<HTMLTableSectionElement>(null);
  const tituloCaixaMapa = useId();
  const modeloSelecionado = mapeamentos.find((m) => m.id === idMapeamento);
  useEffect(() => {
    if (acaoMapa && !caixaMapa.current?.open) caixaMapa.current?.showModal();
  }, [acaoMapa]);
  const [avisoMapa, setAvisoMapa] = useState('');
  const [acoes, setAcoes] = useState<Partial<Record<number, Acao>>>({});
  const [tratamentos, setTratamentos] = useState<Partial<Record<number, TratamentoPendencia>>>({});
  const [correcao, setCorrecao] = useState<Correcao>();
  const [linhasAntesDaCorrecao, setLinhasAntesDaCorrecao] = useState<Set<number>>();
  const [versaoPrevia, setVersaoPrevia] = useState<number>();
  const [lembrar, setLembrar] = useState(true);
  const [filtro, setFiltro] = useState('');
  const [pagina, setPagina] = useState(0);
  const [conclusao, setConclusao] = useState<Previa>();
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const previaAtiva = versaoPrevia !== undefined;
  const folhasDoLote = useMemo(() => {
    const configuradas = { ...folhasConfiguradas, [tipoFolha]: folha ? { tipo: tipoFolha, nome: nomeFolha, folha, mapa } : undefined };
    return tiposDisponiveis.flatMap((tipo) => configuradas[tipo] ? [configuradas[tipo]] : []);
  }, [folhasConfiguradas, tipoFolha, folha, nomeFolha, mapa, tiposDisponiveis]);
  const pronta = perfil ? folhasDoLote.some((f) => f.tipo === 'Principal' && f.folha.linhas.length > 0) : !!folha?.linhas.length;
  const analise = useMemo(() => {
    if (conclusao || !pronta || versaoPrevia !== versao) return null;
    try {
      if (perfil && new Set(folhasDoLote.map((f) => f.nome)).size !== folhasDoLote.length) {
        throw new Error('Selecione uma folha diferente para cada tipo de registro.');
      }
      return { previa: operacoes ? prepararPlanilhaOperacoes(folhasDoLote as FolhaOperacao[], escrituracoes, tratamentos, operacoes)
        : energia ? prepararPlanilhaEnergia(folhasDoLote as FolhaEnergia[], escrituracoes, acoes, tratamentos)
        : fretes ? prepararPlanilhaFretes(folhasDoLote as FolhaFrete[], escrituracoes, acoes, tratamentos)
        : servicos ? prepararPlanilhaServicos(folhasDoLote as FolhaServico[], escrituracoes, acoes, tratamentos)
        : cadastroPlanilha ? prepararPlanilhaCadastro(folha!, mapa, escrituracoes, cadastroPlanilha, acoes)
        : nfce ? nfceExcluir ? prepararExclusaoPlanilhaNfce(folha!, mapa, escrituracoes) : prepararPlanilhaNfce(folha!, mapa, escrituracoes, acoes, tratamentos, nfceComC100)
        : prepararPlanilhaPropria(folha!, mapa, escrituracoes, acoes, tratamentos) };
    }
    catch (e) { return { erro: (e as Error).message }; }
  }, [conclusao, folha, mapa, escrituracoes, acoes, tratamentos, versao, versaoPrevia, pronta, cadastroPlanilha, nfce, nfceComC100, nfceExcluir, servicos, fretes, energia, operacoes, perfil, folhasDoLote]);
  const previa = analise?.previa;
  const resumo = previa ? resumoImportacao(previa) : null;
  const resumoFinal = conclusao ? resumoImportacao(conclusao) : null;
  const pendentes = previa?.linhas.filter((l) => l.erro || l.cadastros?.length) ?? [];
  const totalLiberadas = linhasAntesDaCorrecao && previa
    ? previa.linhas.filter((l) => linhasAntesDaCorrecao.has(l.linha) && !l.erro && !l.cadastros?.length).length
    : undefined;
  const pendenciasIgnoraveis = f100 ? pendentes.filter((l) => l.cadastros?.length && !l.naoIgnoravel) : pendentes;
  const linhas = previa?.linhas.filter((l) => !filtro || (filtro === 'Pendência' ? l.erro || l.cadastros?.length : l.resultado === filtro)) ?? [];
  const resultados = previa ? [...new Set([...previa.linhas.map((l) => l.resultado), ...(pendentes.length ? ['Pendência'] : [])])] : [];
  const inclusoesParaConfirmar = operacoes ? previa?.notasNovas ?? 0 : 0;
  const conversoes = resumo?.notasConvertidas ?? 0;
  const confirmarNfce = !!resumo?.importadas.some((l) => nfceExcluir || nfceComC100 || l.consolidacaoNfce);
  const aguardandoConfirmacao = (inclusoesParaConfirmar > 0 || conversoes > 0 || confirmarNfce) && !confirmaInclusoes;
  const paginaAtual = Math.min(pagina, Math.max(0, Math.ceil(linhas.length / TAMANHO_PAGINA) - 1));
  const definirAcao = (linhasAlvo: typeof linhas, acao: AcaoPendencia) => {
    setConfirmaInclusoes(false);
    setTratamentos((anteriores) => {
      const novos = { ...anteriores };
      for (const l of linhasAlvo) if (l.linha) novos[l.linha] = { ...novos[l.linha], acao };
      return novos;
    });
  };
  const aplicar = () => {
    if (!previa || !resumo?.aptas || conclusao || versaoPrevia !== versao || aguardandoConfirmacao) return;
    try {
      previa.aplicar(true, confirmaInclusoes);
      setConclusao(previa);
      if (lembrar) {
        try {
          if (perfil) for (const f of folhasDoLote) {
            localStorage.setItem(chaveMapa(f.folha.titulos, escopoDaFolha(f.tipo)), JSON.stringify(f.mapa));
          }
          else if (folha) localStorage.setItem(chaveMapa(folha.titulos, escopo), JSON.stringify(mapa));
        }
        catch { /* A importação já foi aplicada. */ }
      }
      aoImportar();
    } catch (e) { setErro((e as Error).message); }
  };

  const abrirCaixaMapa = (acao: 'salvar' | 'excluir') => {
    setNomeMapeamento(modeloSelecionado?.nome ?? '');
    setErroMapa('');
    setAcaoMapa(acao);
  };
  const fecharCaixaMapa = () => {
    caixaMapa.current?.close();
    setAcaoMapa(undefined);
  };
  const confirmarMapa = () => {
    if (!folha) return;
    try {
      if (acaoMapa === 'excluir') {
        if (!modeloSelecionado) return;
        setMapeamentos(excluirMapeamentoNomeado(modeloSelecionado.id, escopo, campos));
        setIdMapeamento('');
        setAvisoMapa('Mapeamento “' + modeloSelecionado.nome + '” excluído.');
      } else {
        const { salvo, lista } = salvarMapeamentoNomeado(idMapeamento, nomeMapeamento, folha.titulos, mapa, escopo, campos);
        setMapeamentos(lista);
        setIdMapeamento(salvo.id);
        setAvisoMapa('Mapeamento salvo como “' + salvo.nome + '”.');
      }
      fecharCaixaMapa();
    } catch (e) { setErroMapa((e as Error).message); }
  };

  const selecionarFolha = (pasta: ReturnType<typeof abrirPlanilhaPropria>, nome: string, tipo = tipoFolha, salvo?: FolhaConfigurada) => {
    setNomeFolha(nome);
    if (perfil) setMapeamentos(lerMapeamentosNomeados(escopoDaFolha(tipo), camposDaFolha(tipo)));
    setIdMapeamento('');
    setNomeMapeamento('');
    setAvisoMapa('');
    setLinhasAntesDaCorrecao(undefined);
    setVersaoPrevia(undefined);
    setConfirmaInclusoes(false);
    setParesVisiveis(2);
    setMostrarPosicoes(false);
    setAcoes({});
    setTratamentos({});
    setFolha(undefined);
    setErro('');
    if (!nome) {
      setMapa([]);
      return;
    }
    try {
      const dados = salvo?.folha ?? lerFolhaPropria(pasta, nome);
      setFolha(dados);
      const camposDestino = camposDaFolha(tipo, dados.titulos.length);
      if (processoNaLinha || fretes || energia || servicos) setMapeamentos(lerMapeamentosNomeados(escopoDaFolha(tipo), camposDestino));
      setMapa(salvo?.mapa ?? mapaInicial(dados.titulos, escopoDaFolha(tipo), camposDestino));
    } catch (e) { setErro((e as Error).message); }
  };

  const destinoCorrecao = correcao && escrituracoes.find((e) =>
    periodoIso(e.periodo) === correcao.periodo && indices(e).estabs.has(correcao.cnpj));
  if (correcao && destinoCorrecao && versaoPrevia === versao) {
    return <CorrigirCadastroPlanilha correcao={correcao} destino={destinoCorrecao} aoFechar={() => setCorrecao(undefined)}
      aoSalvar={(codigo, criou) => {
        setLinhasAntesDaCorrecao(new Set(pendentes.map((l) => l.linha)));
        setErro('');
        setTratamentos((anteriores) => {
          const novos = { ...anteriores };
          for (const l of pendentes) {
            const mesmoDocumento = correcao.registro === '0150' && !!correcao.chaveAcesso && l.chaveAcesso === correcao.chaveAcesso;
            const mesmaReferencia = (!!correcao.codigo || mesmoDocumento) && l.periodo === correcao.periodo &&
              (l.cnpj === correcao.cnpj || (correcao.registro === '0500' && indices(destinoCorrecao).estabs.has(l.cnpj))) &&
              l.cadastros?.some((c) => c.registro === correcao.registro && c.codigo === correcao.codigo);
            if (l.linha !== correcao.linha && !mesmaReferencia) continue;
            novos[l.linha] = {
              ...anteriores[l.linha],
              codigos: { ...anteriores[l.linha]?.codigos, [correcao.registro]: codigo },
            };
          }
          return novos;
        });
        setCorrecao(undefined);
        setConfirmaInclusoes(false);
        if (criou) {
          setVersaoPrevia(versao + 1);
          aoImportar();
        }
      }} />;
  }

  return <Dialogo titulo="Importar planilha própria" tamanho="largo" aoFechar={acaoMapa ? fecharCaixaMapa : aoFechar} rodape={<>
    <button onClick={aoFechar}>{conclusao ? 'Fechar' : 'Cancelar'}</button>
    {conclusao ? <button className="primario" onClick={() => {
      try { baixarRelatorio(arquivo?.nome ?? 'planilha', perfil ? folhasDoLote.map((f) => f.nome).join(', ') : nomeFolha, conclusao); }
      catch (e) { setErro((e as Error).message); }
    }}>Baixar relatório Excel</button> : previaAtiva ? <>
      <button onClick={() => { setVersaoPrevia(undefined); setErro(''); }}>Voltar ao mapeamento</button>
      <button className="primario" onClick={aplicar} disabled={!resumo?.aptas || aguardandoConfirmacao}>{nfceExcluir ? 'Confirmar exclusão' : (previa?.pendencias || resumo?.cadastros.length) ? 'Aplicar linhas aptas' : 'Aplicar importação'}</button>
    </> : <>
      <span className="espaco" />
      <button type="button" disabled={lendo || !folha || !mapa.some(Boolean)} onClick={() => abrirCaixaMapa('salvar')}>Salvar</button>
      <button className="primario" disabled={lendo || !pronta} onClick={() => {
      setConfirmaInclusoes(false); setLinhasAntesDaCorrecao(undefined); setVersaoPrevia(versao); setFiltro(''); setPagina(0); setErro('');
    }}>Conferir prévia</button></>}
  </>}>
    {acaoMapa && <dialog ref={caixaMapa} className="planilha-caixa-mapa" aria-labelledby={tituloCaixaMapa}
      onCancel={(ev) => { ev.preventDefault(); fecharCaixaMapa(); }}>
      <form onSubmit={(ev) => { ev.preventDefault(); confirmarMapa(); }}>
        <h3 id={tituloCaixaMapa}>{acaoMapa === 'salvar' ? 'Salvar mapeamento' : 'Excluir mapeamento?'}</h3>
        {acaoMapa === 'salvar' ? <label>Nome do mapeamento
          <input autoFocus required type="text" maxLength={80} value={nomeMapeamento}
            onChange={(ev) => { setNomeMapeamento(ev.currentTarget.value); setErroMapa(''); }} />
        </label> : <p>Excluir “{modeloSelecionado?.nome}” dos mapeamentos salvos?</p>}
        {erroMapa && <p className="aviso erro" role="alert">{erroMapa}</p>}
        <div className="planilha-acoes-mapa">
          <button type="button" autoFocus={acaoMapa === 'excluir'} onClick={fecharCaixaMapa}>Cancelar</button>
          <button type="submit" className="primario">{acaoMapa === 'salvar' ? 'Confirmar' : 'Excluir'}</button>
        </div>
      </form>
    </dialog>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {analise?.erro && <p className="aviso erro" role="alert">{analise.erro}</p>}
    {!conclusao && previaAtiva && versao !== versaoPrevia && <p className="aviso erro" role="alert">Os dados mudaram. Volte ao mapeamento e gere uma nova prévia.</p>}
    {conclusao && resumoFinal && <>
      <h3>{nfceExcluir ? 'Exclusão concluída' : 'Importação concluída'}</h3>
      {operacoes ? <p role="status">{conclusao.notasNovas} operação(ões) incluída(s) · {resumoFinal.fretes.filter((l) => l.resultado === 'Alterar operação').length} alteração(ões) · {resumoFinal.complementos.length + resumoFinal.processosNaLinha} processo(s) vinculado(s).</p>
        : energia ? <p role="status">{conclusao.notasNovas} documento(s) incluído(s) · {resumoFinal.fretes.filter((l) => l.resultado === 'Alterar documento').length} documento(s) alterado(s) · {resumoFinal.complementos.length} complemento(s) importado(s).</p>
        : fretes ? <p role="status"><strong>{conclusao.notasNovas}</strong> frete(s) incluído(s) · <strong>{resumoFinal.fretes.filter((l) => l.resultado === 'Alterar frete').length}</strong> frete(s) alterado(s) · <strong>{resumoFinal.complementos.length}</strong> complemento(s) importado(s).</p>
        : cadastroPlanilha === '0190' ? <p role="status">{resumoFinal.inclusoes.length} unidade(s) incluída(s) · {resumoFinal.alteracoes.length} unidade(s) alterada(s).</p>
        : cadastroPlanilha === '0500' ? <p role="status">{resumoFinal.inclusoes.length} conta(s) incluída(s) · {resumoFinal.alteracoes.length} conta(s) alterada(s).</p>
        : cadastroPlanilha === '0200' ? <p role="status">{resumoFinal.inclusoes.length} item(ns) incluído(s) · {resumoFinal.alteracoes.length} item(ns) alterado(s).</p>
        : cadastroPlanilha === '0150' ? <p role="status">{resumoFinal.inclusoes.length} participante(s) incluído(s) · {resumoFinal.alteracoes.length} participante(s) alterado(s).</p>
        : nfceExcluir ? <p role="status">{resumoFinal.exclusoes.length} C175 excluído(s).</p>
        : nfce ? <p role="status">{nfceComC100 && <>{resumoFinal.c100NfceIncluidos} C100 incluído(s) · {resumoFinal.c100NfceAlterados} C100 alterado(s) · </>}{resumoFinal.inclusoes.length} C175 incluído(s) · {resumoFinal.alteracoes.length} C175 alterado(s).</p>
        : <p role="status"><strong>{resumoFinal.alteracoes.length - resumoFinal.notasConvertidas}</strong> item(ns) alterado(s){!!resumoFinal.notasConvertidas && <> · <strong>{resumoFinal.notasConvertidas}</strong> nota(s) convertida(s) em C100 sem filhos</>} · <strong>{resumoFinal.inclusoes.length}</strong> item(ns) incluído(s) · <strong>{conclusao.notasNovas}</strong> nota(s) incluída(s){servicos && <> · <strong>{resumoFinal.complementos.length}</strong> complemento(s) importado(s)</>}.</p>}
      {!!resumoFinal.conferidasComPendencia.length && <p>{resumoFinal.conferidasComPendencia.length} linha(s) já tinham os mesmos dados e foram conferidas sem alteração.</p>}
      {!!resumoFinal.cadastros.length && <p className="aviso alerta">{resumoFinal.cadastros.length} vínculo(s) de cadastro pendente(s) em linhas aptas. Confira a folha Cadastros pendentes do relatório.</p>}
      {!!resumoFinal.recusadas.length && <p>{resumoFinal.recusadas.length} linha(s) não importada(s). Os motivos estão no relatório.</p>}
    </>}
    {!conclusao && !previaAtiva && <section className="planilha-etapa-mapeamento" aria-label="Mapeamento de colunas">
      {f100 ? <p>Use uma linha por F100. Informe o Identificador do editor exportado na sessão atual para alterar. Um identificador vazio ou sem correspondência propõe uma inclusão. Mapeie o número e a origem de cada processo F111 na mesma linha do F100.</p>
        : operacoes ? <p>Use uma linha por {operacoes}. Um Identificador do editor localizado neste estabelecimento e período propõe alteração. Um identificador vazio ou sem correspondência propõe inclusão. Mapeie número e origem do {processoNaLinha} na mesma linha do {operacoes}.</p>
        : energia ? <p>Na folha Principal, mapeie C500, C501 (PIS/Pasep) e C505 (Cofins) na mesma linha. Quando houver processo referenciado, mapeie um par de número e origem C509 para cada processo nessa linha. Se o Excel já separa os complementos em folhas, use Tipo de folha. Formate a chave de acesso como texto no Excel.</p>
        : fretes ? <p>Na folha Principal, mapeie D100, D101 (PIS/Pasep) e D105 (Cofins) na mesma linha. Quando houver processo referenciado, mapeie um par de número e origem D111 para cada processo nessa linha. Se o Excel já separa os complementos em folhas, use Tipo de folha. Mantenha a chave do CT-e como texto.</p>
        : servicos ? <p>Na folha Principal, mapeie os dados da nota (A100) e do item (A170) na mesma linha. Se a nota tiver mais de um item, repita os dados do A100 e informe um número diferente para cada item. Para notas canceladas, use uma linha sem itens. Mapeie A110, A111 e A120 na mesma linha quando houver. Use um par de número e origem para cada processo A111. Informe cada complemento uma vez por nota. Para complementos em folhas separadas, use Tipo de folha. Mantenha a chave da NFS-e como texto.</p>
        : cadastroPlanilha === '0190' ? <p>Use uma linha por unidade. Informe o CNPJ do estabelecimento, o período, o código e a descrição da unidade. Em caso de repetição, prevalece a primeira ocorrência válida.</p>
        : cadastroPlanilha === '0500' ? <p>Use uma linha por conta. Informe o CNPJ de um estabelecimento da escrituração, o período, o código e a data de inclusão ou alteração. Repita também o código referencial para atualizar uma conta que já o possui.</p>
        : cadastroPlanilha === '0200' ? <p>Use uma linha por produto ou serviço. Informe o CNPJ do estabelecimento, o período e o código do item. Para incluir, informe também a descrição e o tipo. Se informar uma unidade de inventário, use um código cadastrado no 0190 do mesmo estabelecimento e período.</p>
        : cadastroPlanilha === '0150' ? <p>Use uma linha por participante (0150). Informe o CNPJ do estabelecimento, o período e o código do participante. Para incluir, informe também nome e país. Na alteração, campos vazios preservam os dados existentes.</p>
        : nfceExcluir ? <p>Informe uma linha por C175 a excluir, com CNPJ, período, chave da NFC-e, CFOP, CST e alíquotas de PIS e Cofins e valor da operação atuais. Mapeie outros campos quando precisar distinguir registros. A prévia só permite excluir correspondências únicas.</p>
        : nfceComC100 ? <p>Use uma linha por detalhamento C175 com o cabeçalho C100 na mesma folha. Informe a chave em texto e repita a mesma identificação e os mesmos dados de cabeçalho nas linhas da mesma nota.</p>
        : nfce ? <p>Use uma linha por detalhamento C175. Informe o CNPJ, o período e a chave de acesso de uma NFC-e já escriturada no C100. Mantenha a chave como texto no Excel. O editor confere CFOP, CST e alíquotas e propõe alterar o C175 existente quando a correspondência for única.</p>
        : <p>Selecione um Excel com uma linha por item ou por documento sem itens. Para cada campo do editor, selecione a coluna correspondente. Mantenha a chave de acesso como texto.</p>}
      {nfce && <label>Leiaute da planilha <select value={nfceExcluir ? 'excluir' : nfceComC100 ? 'completo' : 'c175'} onChange={(ev) => {
        const completo = ev.currentTarget.value === 'completo';
        const excluir = ev.currentTarget.value === 'excluir';
        const novoEscopo = excluir ? 'nfce-excluir' : completo ? 'nfce-c100-c175' : 'nfce';
        const novosCampos = (excluir ? CAMPOS_EXCLUSAO_NFCE : completo ? CAMPOS_PLANILHA_NFCE_COMPLETA : CAMPOS_PLANILHA_NFCE).filter(({ id }) => id !== 'acao');
        setNfceComC100(completo);
        setNfceExcluir(excluir);
        setMapeamentos(lerMapeamentosNomeados(novoEscopo, novosCampos));
        setIdMapeamento('');
        setAvisoMapa('');
        setAcoes({});
        setTratamentos({});
        setConfirmaInclusoes(false);
        setErro('');
        if (folha) setMapa(mapaInicial(folha.titulos, novoEscopo, novosCampos));
      }}><option value="c175">Somente C175</option><option value="completo">C100 + C175 na mesma linha</option><option value="excluir">Excluir C175 em lote</option></select></label>}
      <div className="planilha-arquivo-folha">
        <label>Arquivo Excel <input type="file" accept=".xlsx,.xls" disabled={lendo} onChange={async (ev) => {
          const selecionado = ev.currentTarget.files?.[0];
          if (!selecionado) return;
          setLendo(true);
          setErro('');
          setArquivo(undefined);
          setFolha(undefined);
          try {
            const pasta = abrirPlanilhaPropria(await selecionado.arrayBuffer());
            setArquivo({ nome: selecionado.name, pasta });
            if (perfil) { setTipoFolha('Principal'); setFolhasConfiguradas({}); }
            selecionarFolha(pasta, perfil ? pasta.SheetNames.find((n) => n.toUpperCase() !== processoNaLinha && !tiposDisponiveis.some((tipo) => tipo !== 'Principal' && tipo === n.toUpperCase())) ?? pasta.SheetNames[0] : pasta.SheetNames[0], 'Principal');
          } catch (e) { setErro((e as Error).message); }
          finally { setLendo(false); }
        }} /></label>
        {arquivo && perfil && !processoNaLinha && <label>Tipo de folha
          <select value={tipoFolha} onChange={(ev) => {
            const tipo = ev.currentTarget.value as TipoFolha;
            const salvo = folhasConfiguradas[tipo];
            setFolhasConfiguradas((atual) => ({
              ...atual, [tipoFolha]: folha ? { tipo: tipoFolha, nome: nomeFolha, folha, mapa } : undefined,
            }));
            setTipoFolha(tipo);
            selecionarFolha(arquivo.pasta, salvo?.nome ?? '', tipo, salvo);
          }}>
            {tiposDisponiveis.map((tipo) => <option key={tipo}>{tipo}</option>)}
          </select>
        </label>}
        {arquivo && <label>Folha
          <select value={nomeFolha} onChange={(ev) => selecionarFolha(arquivo.pasta, ev.currentTarget.value)}>
            {perfil && <option value="">{tipoFolha === 'Principal' ? 'Selecione' : 'Não importar'}</option>}
            {arquivo.pasta.SheetNames.map((nome) => <option key={nome}>{nome}</option>)}
          </select>
        </label>}
        {folha && <span className="fraco">{folha.linhas.length} linha(s)</span>}
      </div>
      {processoNaLinha && arquivo?.pasta.SheetNames.some((nome) => nome.toUpperCase() === processoNaLinha) && <p className="aviso alerta">Se houver processos em uma folha {processoNaLinha} separada, transfira-os para as linhas dos respectivos {operacoes} antes de importar.</p>}
      {folha && <>
        <div className="planilha-barra-mapeamentos">
          <label>Escolher mapeamentos salvos
            <select value={idMapeamento} onChange={(ev) => {
              const id = ev.currentTarget.value;
              const modelo = mapeamentos.find((m) => m.id === id);
              setIdMapeamento(id);
              setErro('');
              setAvisoMapa('');
              if (!modelo) return;
              const recuperado = aplicarMapeamentoNomeado(modelo, folha.titulos)
                .map((id) => !processoMapeavel || campos.some((c) => c.id === id) ? id : '');
              setMapa(recuperado);
              const faltam = modelo.mapa.filter(Boolean).length - recuperado.filter(Boolean).length;
              setAvisoMapa(faltam ? `Mapeamento carregado. ${faltam} vínculo(s) ficaram sem coluna correspondente nesta folha.`
                : 'Mapeamento carregado. Confira os vínculos antes de continuar.');
            }}>
              <option value="">Novo mapeamento</option>
              {mapeamentos.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </label>
          <button type="button" disabled={!modeloSelecionado} onClick={() => {
            setAvisoMapa('Ajuste os vínculos na tabela. Clique em Salvar para confirmar os ajustes ou mudar o nome.');
            tabelaMapa.current?.querySelector('select')?.focus();
          }}>Editar</button>
          <button type="button" disabled={!modeloSelecionado} onClick={() => abrirCaixaMapa('excluir')}>Excluir</button>
          <button type="button" onClick={() => {
            const sugerido = atualizarMapaSalvo(operacoes ? sugerirMapaOperacao(folha.titulos, mapa, tipoFolha as TipoFolhaOperacao, operacoes)
              : energia ? sugerirMapaEnergia(folha.titulos, mapa, tipoFolha as TipoFolhaEnergia)
              : fretes ? sugerirMapaFrete(folha.titulos, mapa, tipoFolha as TipoFolhaFrete)
              : servicos ? sugerirMapaServico(folha.titulos, mapa, tipoFolha as TipoFolhaServico)
              : cadastroPlanilha ? sugerirMapaCadastro(folha.titulos, mapa, cadastroPlanilha)
              : nfce ? nfceExcluir ? sugerirMapaExclusaoNfce(folha.titulos, mapa) : sugerirMapaNfce(folha.titulos, mapa, nfceComC100) : sugerirMapa(folha.titulos, mapa), escopo);
            const novos = sugerido.filter((id, i) => id && !mapa[i]).length;
            setMapa(sugerido);
            setAvisoMapa(novos ? `${novos} campo(s) vinculado(s). Confira o mapeamento antes de avançar.`
              : 'Nenhuma nova correspondência. Confira os campos e vincule manualmente o que faltar.');
          }}>Mapear automaticamente</button>
        </div>
        {avisoMapa && <p role="status">{avisoMapa}</p>}
        {posicoesEnergia.length > 0 && (posicoesOcultas.length > 0 || mostrarPosicoes) &&
          <button aria-expanded={mostrarPosicoes} onClick={() => setMostrarPosicoes((visivel) => !visivel)}>
            {mostrarPosicoes ? 'Ocultar posições sem mapeamento' : 'Mostrar posição dos complementos'}
          </button>}
        {servicos && tipoFolha === 'Principal' && <div className="barra-secao envolve">
          <button onClick={() => tabelaMapa.current?.querySelector<HTMLElement>('[data-registro="A100"] select')?.focus()}>Campos da nota (A100)</button>
          <button onClick={() => tabelaMapa.current?.querySelector<HTMLElement>('[data-registro="A170"] select')?.focus()}>Campos do item (A170)</button>
          <button onClick={() => tabelaMapa.current?.querySelector<HTMLElement>('[data-registro="A110"] select')?.focus()}>Complementos (A110, A111, A120)</button>
        </div>}
        <div className="participantes-lista planilha-grade-mapeamento"><table>
          <thead><tr><th>Campo no editor</th><th>Coluna do Excel</th><th>Valor no Excel → valor no editor</th></tr></thead>
          <tbody ref={tabelaMapa}>{campos.filter((campo) => !posicoesOcultas.includes(campo)).filter(({ id }) => !processoMapeavel || !id.startsWith(processoMapeavel + '.') || mapa.includes(id) || Number(/_(\d+)$/.exec(id)?.[1] ?? 1) <= paresVisiveis).map(({ id, nome }) => {
            const i = mapa.indexOf(id);
            const exemplo = i < 0 ? undefined : folha.linhas.find((l) => l.campos[i]);
            const valor = exemplo?.campos[i] ?? '';
            const [registro, campo] = id.split('.');
            const origem = id === 'periodo' || campo?.startsWith('DT_') || id === 'F130.MES_OPER_AQUIS' ? exemplo?.datas.get(i) ?? valor : valor;
            const adaptado = formatoPlanilha(id, origem);
            const data = valor && campo?.startsWith('DT_') ? normalizarCampo(registro, campo, adaptado) : null;
            const convertido = data && 'valor' in data ? spedParaBr(data.valor) : adaptado;
            return <tr key={id} data-registro={registro}>
              <td>{nome}</td>
              <td><select aria-label={'Coluna de ' + nome} value={i < 0 ? '' : String(i)} onChange={(ev) => {
                const coluna = ev.currentTarget.value === '' ? -1 : Number(ev.currentTarget.value);
                setAvisoMapa('');
                setMapa((anterior) => anterior.map((campo, j) => j === coluna ? id : campo === id ? '' : campo));
              }}>
                <option value="">Não mapear</option>
                {folha.titulos.map((titulo, j) => <option key={j} value={j} disabled={!!mapa[j] && mapa[j] !== id}>
                  {titulo || 'Coluna ' + (j + 1)}
                </option>)}
              </select></td>
              <td>{valor && convertido !== valor ? valor + ' → ' + (convertido || '(vazio)') : valor || '—'}</td>
            </tr>;
          })}</tbody>
        </table></div>
        {processoMapeavel && paresVisiveis < Math.floor(folha.titulos.length / 2) && <button onClick={() => setParesVisiveis((n) => n + 1)}>Mostrar campos de outro processo</button>}
        <label><input type="checkbox" checked={lembrar} onChange={(ev) => setLembrar(ev.currentTarget.checked)} /> Lembrar o mapeamento para este formato de planilha</label>
      </>}
    </section>}
    {previa && resumo && <>
      {totalLiberadas !== undefined && <p role="status">Cadastro salvo. Todas as linhas foram reavaliadas. {totalLiberadas} linha(s) sem pendências após a correção.</p>}
      <p role="status">
        {operacoes ? <>{previa.notasNovas} operação(ões) nova(s) · {resumo.fretes.filter((l) => l.resultado === 'Alterar operação').length} alteração(ões) · {resumo.complementos.length + resumo.processosNaLinha} processo(s) apto(s)</>
          : cadastroPlanilha === '0190' ? <>{resumo.inclusoes.length} unidade(s) nova(s) · {resumo.alteracoes.length} unidade(s) a alterar</>
          : cadastroPlanilha === '0500' ? <>{resumo.inclusoes.length} conta(s) nova(s) · {resumo.alteracoes.length} conta(s) a alterar</>
          : cadastroPlanilha === '0200' ? <>{resumo.inclusoes.length} item(ns) novo(s) · {resumo.alteracoes.length} item(ns) a alterar</>
          : cadastroPlanilha === '0150' ? <>{resumo.inclusoes.length} participante(s) novo(s) · {resumo.alteracoes.length} participante(s) a alterar</>
          : nfceExcluir ? <>{resumo.exclusoes.length} C175 a excluir</>
          : nfce ? <>{nfceComC100 && <>{resumo.c100NfceIncluidos} C100 novo(s) · {resumo.c100NfceAlterados} C100 a alterar · </>}{resumo.inclusoes.length} C175 novo(s) · {resumo.alteracoes.length} C175 a alterar</>
          : energia ? <>{previa.notasNovas} documento(s) novo(s) · {resumo.fretes.filter((l) => l.resultado === 'Alterar documento').length} documento(s) a alterar · {resumo.complementos.length} complemento(s) apto(s)</>
          : fretes ? <>{previa.notasNovas} frete(s) novo(s) · {resumo.fretes.filter((l) => l.resultado === 'Alterar frete').length} frete(s) a alterar · {resumo.complementos.length} complemento(s) apto(s)</>
          : <>{resumo.alteracoes.length} alteração(ões) · {previa.linhas.filter((l) => l.resultado === 'Incluir item').length} novo(s) item(ns) em notas existentes · {previa.notasNovas} nova(s) nota(s)</>}
        {' · '}{previa.pendencias} linha(s) não apta(s)
      </p>
      {confirmarNfce && <p className="aviso alerta"><label><input type="checkbox" checked={confirmaInclusoes} onChange={(ev) => setConfirmaInclusoes(ev.currentTarget.checked)} /> {nfceExcluir ? 'Confirmo a exclusão dos C175 identificados na prévia.' : nfceComC100 ? 'Confirmo as inclusões e alterações de C100 e C175 das linhas aptas.' : 'Confirmo as alterações e os totais de C175 mostrados na prévia.'}</label></p>}
      {conversoes > 0 && <p className="aviso alerta"><label><input type="checkbox" checked={confirmaInclusoes} onChange={(ev) => setConfirmaInclusoes(ev.currentTarget.checked)} /> Confirmo a conversão de {conversoes} C100 para a situação sem filhos e a limpeza dos campos indicados na prévia.</label></p>}
      {inclusoesParaConfirmar > 0 && <p className="aviso alerta"><label><input type="checkbox" checked={confirmaInclusoes} onChange={(ev) => setConfirmaInclusoes(ev.currentTarget.checked)} /> Confirmo a inclusão de {inclusoesParaConfirmar} lançamento(s) novo(s).</label></p>}
      {!!resumo.cadastros.length && <p className="aviso alerta">{resumo.cadastros.length} vínculo(s) de cadastro pendente(s). As linhas aptas serão importadas com os códigos informados.</p>}
      <div className="barra-secao envolve">
      <label>Exibir <select value={filtro} onChange={(ev) => { setFiltro(ev.currentTarget.value); setPagina(0); }}>
        <option value="">Todas as linhas</option>
        {resultados.map((r) => <option key={r}>{r}</option>)}
      </select></label>
      {!nfceExcluir && !!pendentes.length && <label>Ação geral <select value="" onChange={(ev) => {
        const acao = ev.currentTarget.value as AcaoPendencia;
        if (acao) definirAcao(acao === 'ignorar' ? pendenciasIgnoraveis : pendentes, acao);
      }}>
        <option value="">Selecione</option>
        <option value="ignorar" disabled={!pendenciasIgnoraveis.length}>Ignorar todas</option>
        <option value="corrigir">Corrigir todos</option>
      </select></label>}
      </div>
      {f100 && previa.pendencias > 0 && <p>Ignorar só se aplica a vínculos de cadastro. Corrija os dados obrigatórios, processos ou o destino para tornar a linha apta.</p>}
      {!linhas.length && <p>Nenhuma linha nesta categoria.</p>}
      <div className="participantes-lista"><table>
        <thead><tr><th>Linha</th><th>{cadastroPlanilha === '0150' ? 'Participante / código' : cadastroPlanilha === '0200' ? 'Descrição / código do item' : cadastroPlanilha === '0500' ? 'Conta / código · data · referencial' : cadastroPlanilha === '0190' ? 'Descrição / código da unidade' : processoNaLinha ? 'Identificador / processos novos' : 'Nota / item'}</th><th>{filtro === 'Pendência' ? 'Ação a realizar' : f100 ? 'Tratamento de pendências' : 'Ação'}</th><th>Resultado</th><th>Detalhe</th></tr></thead>
        <tbody>{linhas.slice(paginaAtual * TAMANHO_PAGINA, (paginaAtual + 1) * TAMANHO_PAGINA).map((l, i) => <tr key={i}>
          <td>{l.folha && <>{l.folha} · </>}{(l.linhaExcel ?? l.linha) || '—'}</td><td>{l.nota || (f100 ? '—' : '')} / {l.item || (f100 ? '—' : l.registro || '—')}</td>
          <td>{nfceExcluir ? l.erro ? "Revisar planilha" : "Excluir" : !!l.linha && (l.erro || !!l.cadastros?.length ? <select aria-label={'Ação a realizar na linha ' + l.linha}
            value={tratamentos[l.linha]?.acao ?? 'corrigir'} onChange={(ev) => definirAcao([l], ev.currentTarget.value as AcaoPendencia)}>
            {Object.entries(ACOES_PENDENCIA).map(([id, nome]) => <option key={id} value={id} disabled={f100 && id === 'ignorar' && !pendenciasIgnoraveis.includes(l)}>{nome}</option>)}
          </select> : processoNaLinha ? null : <select aria-label={'Ação da linha ' + l.linha} value={l.acao} onChange={(ev) => {
            const acao = ev.currentTarget.value as Acao;
            setAcoes((anterior) => ({ ...anterior, [l.linha]: acao }));
            setPagina(0);
          }}>
            {!Object.hasOwn(ACOES_PLANILHA, l.acao) && <option value={l.acao}>Ação inválida</option>}
            {Object.entries(ACOES_PLANILHA).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>)}</td>
          <td>{!l.erro && l.cadastros?.length && l.resultado !== 'Sem alterações' ? 'Importar com pendência' : l.resultado}</td>
          <td>{(!l.erro || !l.cadastros?.length) && l.detalhe}
            {l.cadastros?.map((cadastro) => <div className="barra-secao envolve" key={cadastro.registro}>
              <span>{nomeCadastro[cadastro.registro]} ({cadastro.registro}){cadastro.codigo ? ' sem cadastro: ' + cadastro.codigo : ' · informe o código'}</span>
              <button disabled={tratamentos[l.linha]?.acao === 'ignorar'}
                onClick={() => setCorrecao({ ...cadastro, linha: l.linha, cnpj: l.cnpj, periodo: l.periodo, chaveAcesso: l.chaveAcesso })}>Correção</button>
            </div>)}
            {l.erro && tratamentos[l.linha]?.acao === 'ignorar' && <div>Corrija os dados obrigatórios ou o conflito para importar esta linha.</div>}
          </td>
        </tr>)}</tbody>
      </table></div>
      {linhas.length > TAMANHO_PAGINA && <div className="barra-secao envolve">
        <button disabled={!paginaAtual} onClick={() => setPagina(paginaAtual - 1)}>Anterior</button>
        <span>Página {paginaAtual + 1} de {Math.ceil(linhas.length / TAMANHO_PAGINA)}</span>
        <button disabled={(paginaAtual + 1) * TAMANHO_PAGINA >= linhas.length} onClick={() => setPagina(paginaAtual + 1)}>Próxima</button>
      </div>}
      <p className="fraco">{nfceExcluir ? "Somente os C175 aptos serão excluídos. O C100 permanece na escrituração. Linhas não aptas aparecem no relatório." : "Campos vazios preservam os dados existentes. Linhas não aptas ficam de fora do lote e aparecem no relatório."}</p>
    </>}
  </Dialogo>;
}
