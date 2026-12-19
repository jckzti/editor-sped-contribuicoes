import { indices } from '../core/cadastros';
import { cstCredito, cstReceita } from '../core/construir';
import { aplicarPlano } from '../core/edicao';
import { estabNoBloco } from '../core/importar';
import { coluna } from '../core/linhas';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir, remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { chaveValida, normalizarNumero, periodoIso } from '../core/util';
import {
  ACOES_PLANILHA, camposProcessosNumerados, mapasProcessosNaLinha, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia, type PendenciaCadastroPlanilha, type TratamentoPendencia,
} from './planilhaPropria';
import { sugerirMapaPorCampos } from './planilhaServicos';

export const FOLHAS_FRETES = ['Principal', 'D101', 'D105', 'D111'] as const;
export type TipoFolhaFrete = typeof FOLHAS_FRETES[number];
export type FolhaFrete = { tipo: TipoFolhaFrete; nome: string; folha: Folha; mapa: string[] };
type Filho = Exclude<TipoFolhaFrete, 'Principal'>;
type Campos = Record<string, string>;
type Alteracao = { reg: 'D100' | Filho; existente?: Registro; campos: Campos; antesDe?: Registro };
type Grupo = { e: Escrituracao; cnpj: string; frete?: Registro; alteracoes: Alteracao[]; linhas: LinhaPrevia[]; complementoDuplicado?: boolean; removerPendentes?: Registro[] };

const IDENTIDADE = ['IND_EMIT', 'NUM_DOC', 'COD_MOD', 'SER', 'SUB', 'COD_PART'];
const SEM_COMPLEMENTOS = new Set(['02', '04', '05']);
const IDENTIFICACAO_SEM_CREDITO = new Set([...IDENTIDADE, 'IND_OPER', 'COD_SIT', 'CHV_CTE']);
const TIPO_CTE = new Set(['57', '63', '67']);
const DADOS_TRIBUTO = ['D101', 'D105'] as const;
const REGISTROS_FILHOS = [...DADOS_TRIBUTO, 'D111'] as const;
const semZeros = (v: string) => /^\d+$/.test(v) ? v.replace(/^0+(?=\d)/, '') : v;
const normalizarId = (campo: string, valor: string) => ['NUM_DOC', 'SER', 'SUB'].includes(campo) ? semZeros(valor) : valor;
const chaveNatural = (ler: (campo: string) => string) => JSON.stringify(IDENTIDADE.map((campo) =>
  campo === 'COD_PART' && ler('IND_EMIT') !== '1' ? '' : normalizarId(campo, ler(campo))));
const chaveCompleta = (c: Campos) => !!(c.IND_EMIT && c.NUM_DOC && c.COD_MOD && (c.IND_EMIT === '0' || c.COD_PART));
const paraLeitura = (r: Registro) => (campo: string) => get(r, campo).trim();
const chaveFilho = (reg: Filho, ler: (campo: string) => string) =>
  reg === 'D111' ? JSON.stringify([ler('NUM_PROC'), ler('IND_PROC')]) : ler('IND_NAT_FRT');
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });

export function camposPlanilhaFrete(tipo: TipoFolhaFrete, colunas = 0) {
  const registros = tipo === 'Principal' ? ['D100', ...REGISTROS_FILHOS] : ['D100', tipo];
  return [
    { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
    ...registros.flatMap((reg) => leiaute.registros[reg].campos.slice(1)
      .filter(({ nome }) => tipo === 'Principal' || reg !== 'D100' || nome === 'CHV_CTE' || IDENTIDADE.includes(nome))
      .map(({ nome }) => ({
        id: reg + '.' + nome,
        nome: reg + ' · ' + (coluna('frete', reg + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
      }))),
    ...(tipo === 'Principal' ? camposProcessosNumerados('D111', colunas, 1) : []),
  ];
}

export function sugerirMapaFrete(titulos: string[], atual: string[], tipo: TipoFolhaFrete) {
  return sugerirMapaPorCampos(titulos, atual, camposPlanilhaFrete(tipo, titulos.length), {
    ...Object.fromEntries(camposProcessosNumerados('D111', titulos.length).map(({ id, apelidos }) => [id, apelidos])),
    cnpj: ['CNPJ', 'Estabelecimento', 'CNPJ Estab'], periodo: ['Competência', 'Período', 'Data Ini'],
    'D100.CHV_CTE': ['Chave CT-e', 'Chave de acesso', 'Chave do CT-e'],
    'D100.NUM_DOC': ['Número do frete', 'Número do CT-e'], 'D100.COD_PART': ['Código do participante'],
    'D100.VL_DOC': ['Valor total do documento'], 'D100.VL_SERV': ['Valor do serviço'],
  }, { D100: 'c', D101: 'p', D105: 'f' });
}

function indexar<T>(mapa: Map<string, T[]>, chave: string, valor: T) {
  const itens = mapa.get(chave);
  if (itens) itens.push(valor);
  else mapa.set(chave, [valor]);
}

function validarChaveD100(dados: Campos, periodo: string) {
  const chave = dados.CHV_CTE;
  if (!chave) {
    if (TIPO_CTE.has(dados.COD_MOD) && dados.COD_SIT !== '05' && periodo >= '2012-04') {
      throw new Error('Informe a chave de acesso para este modelo de documento eletrônico.');
    }
    return;
  }
  if (!chaveValida(chave)) throw new Error('Chave do CT-e inválida. Confira os 44 dígitos e o dígito verificador.');
  if (dados.COD_MOD !== chave.slice(20, 22) || semZeros(dados.NUM_DOC) !== semZeros(chave.slice(25, 34))
    || semZeros(dados.SER || '0') !== semZeros(chave.slice(22, 25))) {
    throw new Error('Modelo, série ou número do documento diverge da chave do CT-e.');
  }
}

// A importação fiscal cria um D101 e um D105 vazios para preenchimento posterior.
const complementoFiscalVazio = (r: Registro) => r.origemInclusao === 'sped-fiscal' &&
  r.campos.slice(1).every((valor) => !valor.trim());

function ordenarComplementos(grupo: Grupo) {
  if (grupo.complementoDuplicado) throw new Error('Há complemento tributário repetido na planilha para este frete.');
  const lados = DADOS_TRIBUTO.map((reg) => {
    const existentes = grupo.frete ? filhosDe(grupo.frete, reg) : [];
    const novos = grupo.alteracoes.filter((a) => a.reg === reg && !a.existente);
    const alteracoes = new Map(grupo.alteracoes.filter((a) => a.reg === reg && a.existente).map((a) => [a.existente!, a.campos]));
    return { existentes, novos, ordem: existentes.map((r) => alteracoes.get(r)?.IND_NAT_FRT ?? get(r, 'IND_NAT_FRT').trim()) };
  });
  // Corrige também pares vazios remanescentes de importações antigas quando os
  // detalhamentos válidos já formam pares completos. Nunca remove dados preenchidos.
  const naturezasPreenchidas = lados.map(({ ordem, novos }) => [...ordem, ...novos.map((a) => a.campos.IND_NAT_FRT)].filter(Boolean));
  const [pisPreenchido, cofinsPreenchida] = naturezasPreenchidas.map((ns) => new Set(ns));
  const paresCompletos = pisPreenchido.size > 0 && pisPreenchido.size === naturezasPreenchidas[0].length &&
    cofinsPreenchida.size === naturezasPreenchidas[1].length && pisPreenchido.size === cofinsPreenchida.size &&
    [...pisPreenchido].every((n) => cofinsPreenchida.has(n));
  if (grupo.frete && paresCompletos && grupo.alteracoes.some((a) => a.reg === 'D101' || a.reg === 'D105')) {
    const removerPendentes: Registro[] = [];
    for (const lado of lados) {
      const manter = lado.existentes.map((r, i) => {
        if (lado.ordem[i] || !complementoFiscalVazio(r)) return true;
        removerPendentes.push(r);
        return false;
      });
      lado.existentes = lado.existentes.filter((_, i) => manter[i]);
      lado.ordem = lado.ordem.filter((_, i) => manter[i]);
    }
    if (removerPendentes.length) {
      grupo.removerPendentes = removerPendentes;
      const linha = grupo.linhas.find((l) => l.registro === 'D101' || l.registro === 'D105')!;
      if (linha.resultado === 'Sem alterações') linha.resultado = 'Alterar complemento';
      linha.detalhe += ' Remover ' + removerPendentes.length + ' complemento(s) vazio(s) redundante(s) do SPED Fiscal.';
    }
  }
  if (grupo.frete && lados.every(({ novos }) => !novos.length)) {
    const preencheuPendente = grupo.alteracoes.some((a) => a.existente && a.campos.IND_NAT_FRT && complementoFiscalVazio(a.existente));
    if ((preencheuPendente || grupo.removerPendentes?.length) && lados.every(({ ordem }) => ordem.every(Boolean))) {
      if (!paresCompletos) throw new Error('Informe D101 e D105 correspondentes por natureza do frete.');
      if (lados[0].ordem.some((n, i) => n !== lados[1].ordem[i])) throw new Error('Os D101 e D105 já escriturados têm ordens incompatíveis por natureza do frete.');
    }
    return;
  }

  const naturezas = lados.map(({ ordem, novos }) => [...ordem, ...novos.map((a) => a.campos.IND_NAT_FRT)]);
  const [pis, cofins] = naturezas.map((ns) => new Set(ns));
  if (pis.size !== naturezas[0].length || cofins.size !== naturezas[1].length) {
    throw new Error('Há mais de um D101 ou D105 para a mesma natureza do frete.');
  }
  if (!pis.size || pis.size !== cofins.size || [...pis].some((n) => !cofins.has(n))) {
    throw new Error('Informe D101 e D105 correspondentes por natureza do frete.');
  }

  // Encaixa os novos complementos sem mudar a ordem dos que já existem na escrituração.
  const restantes = [...pis].sort();
  const posicoes = [0, 0];
  const ordemFinal: string[] = [];
  while (restantes.length) {
    const i = restantes.findIndex((natureza) => lados.every(({ ordem }, lado) => {
      const posicao = ordem.indexOf(natureza);
      return posicao < 0 || posicao === posicoes[lado];
    }));
    if (i < 0) throw new Error('Os D101 e D105 já escriturados têm ordens incompatíveis por natureza do frete.');
    const [natureza] = restantes.splice(i, 1);
    ordemFinal.push(natureza);
    lados.forEach(({ ordem }, lado) => { if (ordem[posicoes[lado]] === natureza) posicoes[lado]++; });
  }

  const novosOrdenados = lados.flatMap(({ existentes, ordem, novos }) => {
    const porNatureza = new Map(novos.map((a) => [a.campos.IND_NAT_FRT, a]));
    let i = 0;
    return ordemFinal.flatMap((natureza) => {
      if (natureza === ordem[i]) i++;
      const novo = porNatureza.get(natureza);
      return novo ? [{ ...novo, antesDe: existentes[i] }] : [];
    });
  });
  grupo.alteracoes = [...grupo.alteracoes.filter((a) => a.existente || a.reg === 'D100' || a.reg === 'D111'), ...novosOrdenados];
}

export function prepararPlanilhaFretes(folhas: FolhaFrete[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}) {
  const linhas: LinhaPrevia[] = [];
  const fretesNaLinha = new Map<Folha['linhas'][number], Grupo>();
  const fretesComPendencia = new Set<Grupo>();
  const destinos = new Map<string, Escrituracao[]>();
  const porChave = new Map<string, Grupo[]>();
  const porNumero = new Map<string, Grupo[]>();
  const grupos = new Set<Grupo>();
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  const referencias = new Map<Escrituracao, Map<string, Set<string>>>();
  for (const e of abertas) {
    const ref = new Map([['0450', 'COD_INF'], ['1010', 'NUM_PROC'], ['1020', 'NUM_PROC']].map(([reg, campo]) =>
      [reg, new Set(listar(e, reg).map((r) => get(r, campo)))]));
    referencias.set(e, ref);
    for (const cnpj of indices(e).estabs.keys()) indexar(destinos, cnpj + '|' + periodoIso(e.periodo), e);
    for (const estab of listar(e, 'D010')) {
      const cnpj = get(estab, 'CNPJ');
      const prefixo = JSON.stringify([e.id, cnpj]);
      for (const frete of filhosDe(estab, 'D100')) {
        const ler = paraLeitura(frete);
        const grupo: Grupo = { e, cnpj, frete, alteracoes: [], linhas: [] };
        if (ler('CHV_CTE')) indexar(porChave, prefixo + ler('CHV_CTE'), grupo);
        indexar(porNumero, prefixo + chaveNatural(ler), grupo);
      }
    }
  }

  // Separa os complementos para reaproveitar as validações e o relatório por registro.
  const registros = folhas.flatMap((fonte) => {
    const principal = { ...fonte, complementoNaLinha: false };
    if (fonte.tipo !== 'Principal') return [principal];
    return [principal, ...REGISTROS_FILHOS.flatMap((tipo) => (tipo === 'D111'
      ? mapasProcessosNaLinha(fonte.mapa, tipo) : [fonte.mapa]).flatMap((mapaPar) => {
      const colunas = mapaPar.flatMap((campo, i) => campo.startsWith(tipo + '.') ? [i] : []);
      if (!colunas.length) return [];
      const linhas = fonte.folha.linhas.filter((linha) => colunas.some((i) => semPrefixo(linha.campos[i] ?? '')));
      const permitidos = new Set(camposPlanilhaFrete(tipo).map((c) => c.id));
      return [{ ...fonte, tipo, complementoNaLinha: true, folha: { ...fonte.folha, linhas },
        mapa: mapaPar.map((campo) => campo !== 'acao' && permitidos.has(campo) ? campo : '') }];
    }))];
  });

  let id = 1;
  for (const { tipo, nome, folha, mapa, complementoNaLinha } of registros.sort((a, b) => FOLHAS_FRETES.indexOf(a.tipo) - FOLHAS_FRETES.indexOf(b.tipo))) {
    const selecionados = mapa.filter(Boolean);
    const permitidos = new Set(camposPlanilhaFrete(tipo, folha.titulos.length).map((c) => c.id));
    const posicoes = new Map(mapa.map((campo, i) => [campo, i]));
    if (selecionados.length !== new Set(selecionados).size || selecionados.some((campo) => !permitidos.has(campo))) {
      throw new Error('Mapeamento inválido na folha ' + nome + '.');
    }
    if (!posicoes.has('cnpj') || !posicoes.has('periodo')) throw new Error('Mapeie o CNPJ do estabelecimento e o período na folha ' + nome + '.');
    for (const origem of folha.linhas) {
      const ler = (campo: string) => origem.campos[posicoes.get(campo) ?? -1] ?? '';
      const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
      const periodo = formatoPlanilha('periodo', origem.datas.get(posicoes.get('periodo') ?? -1) ?? ler('periodo'));
      if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) {
        throw new Error(`Arquivo rejeitado. O CNPJ-raiz da folha ${nome}, linha ${origem.linha}, não corresponde à empresa em aberto.`);
      }
      const acao = acoes[++id] ?? (semPrefixo(ler('acao')).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') || 'automatico') as Acao;
      const tratamento = tratamentos[id];
      const reg = tipo === 'Principal' ? 'D100' : tipo;
      const linha: LinhaPrevia = { cnpj, periodo, acao, linha: id, folha: nome, linhaExcel: origem.linha,
        nota: ler('D100.NUM_DOC'), chaveAcesso: formatoPlanilha('D100.CHV_CTE', ler('D100.CHV_CTE')), item: '',
        registro: reg, resultado: 'Sem alterações', detalhe: '' };
      linhas.push(linha);
      const freteDaLinha = complementoNaLinha ? fretesNaLinha.get(origem) : undefined;
      try {
        if (complementoNaLinha && !freteDaLinha) throw new Error('Corrija o D100 desta linha antes de importar o complemento.');
        if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Ação inválida. Escolha Automático, Alterar ou Incluir.');
        const candidatas = destinos.get(cnpj + '|' + periodo) ?? [];
        if (candidatas.length !== 1) throw new Error(candidatas.length ? 'Há mais de uma escrituração para o estabelecimento e período.' : 'Estabelecimento e período não estão em aberto.');
        const [e] = candidatas;
        const cadastro = indices(e);
        const ch = linha.chaveAcesso;
        for (const campo of ['D100.CHV_CTE', 'D100.CHV_CTE_REF']) {
          const posicao = posicoes.get(campo) ?? -1;
          if (ler(campo) && origem.numeros.has(posicao)) throw new Error('Informe a chave do CT-e como texto no Excel.');
        }
        if (ch && !chaveValida(ch)) throw new Error('Chave do CT-e inválida. Confira os 44 dígitos e o dígito verificador.');
        const situacao = formatoPlanilha('D100.COD_SIT', ler('D100.COD_SIT'));
        const campos = lerCampos(origem, mapa, 'D100', SEM_COMPLEMENTOS.has(situacao) ? IDENTIFICACAO_SEM_CREDITO : undefined);
        if (tratamento?.codigos?.['0150'] && reg === 'D100') campos.COD_PART = tratamento.codigos['0150'];
        const participantes = cadastro.estabs.get(cnpj)!.part;
        if (campos.COD_PART && !participantes.has(campos.COD_PART)) {
          const semSeparadores = (codigo: string) => codigo.replace(/[.\/:\s_-]/g, '');
          const iguais = [...participantes.keys()].filter((codigo) => semSeparadores(codigo) === semSeparadores(campos.COD_PART));
          if (iguais.length > 1) throw new Error('Código de participante ambíguo. Informe o código exato.');
          campos.COD_PART = iguais[0] ?? campos.COD_PART;
        }
        if (!freteDaLinha && !ch && !chaveCompleta(campos)) {
          if (reg === 'D100' && campos.IND_EMIT === '1' && campos.COD_MOD && campos.NUM_DOC && !campos.COD_PART) {
            linha.cadastros = [{ registro: '0150', codigo: '' }];
            linha.naoIgnoravel = true;
          }
          throw new Error('Informe a chave do CT-e ou a identificação por emissão, modelo, série, subsérie, número e participante quando a emissão for de terceiros.');
        }
        const prefixo = JSON.stringify([e.id, cnpj]);
        const numero = prefixo + chaveNatural((c) => campos[c] ?? '');
        const porIdentidade = chaveCompleta(campos) ? porNumero.get(numero) ?? [] : [];
        const achados = freteDaLinha ? [freteDaLinha] : ch ? porChave.get(prefixo + ch) ?? [] : porIdentidade;
        if (achados.length > 1) throw new Error('Mais de um D100 corresponde à identificação informada.');
        if (!achados.length && ch && porIdentidade.length) throw new Error('Já existe um D100 com esta identificação. Confira a chave informada.');
        const grupo: Grupo = achados[0] ?? { e, cnpj, linhas: [], alteracoes: [] };
        const frete = grupo.frete;
        const anterior = grupo.alteracoes.find((a) => a.reg === 'D100');
        if (!frete && !anterior && reg !== 'D100') throw new Error('Frete não localizado na escrituração ou na folha principal.');
        if (reg === 'D100' && grupo.linhas.some((l) => l.registro === 'D100')) throw new Error('O mesmo D100 aparece mais de uma vez na folha principal.');
        const destino = (c: string) => anterior?.campos[c] ?? (frete ? get(frete, c) : '');
        if (!freteDaLinha && (frete || anterior)) for (const campo of ['CHV_CTE', ...IDENTIDADE]) {
          if (campo === 'COD_PART' && reg === 'D100' && destino('IND_EMIT') === '0') continue;
          if (campos[campo] && normalizarId(campo, campos[campo]) !== normalizarId(campo, destino(campo))) {
            throw new Error('O campo ' + campo + ' diverge do frete localizado.');
          }
          if (frete && reg === 'D100') delete campos[campo];
        }
        const sit = campos.COD_SIT ?? destino('COD_SIT');
        const semComplementos = SEM_COMPLEMENTOS.has(sit);
        if (reg !== 'D100' && semComplementos) throw new Error('Esta situação fiscal do D100 não recebe complementos.');
        if (reg === 'D100' && frete && semComplementos && (frete.filhos.length || get(frete, 'COD_SIT') !== sit)) {
          throw new Error('A nota existente tem filhos ou outra situação fiscal. Confira o D100 antes de alterá-la.');
        }
        if (reg === 'D100' && frete && SEM_COMPLEMENTOS.has(get(frete, 'COD_SIT')) && !semComplementos) {
          throw new Error('A escrituração já contém este documento sem direito a complementos. Confira a situação fiscal.');
        }
        const dados = reg === 'D100' ? campos : lerCampos(origem, mapa, reg);
        if (tratamento?.codigos?.['0500'] && reg !== 'D111') dados.COD_CTA = tratamento.codigos['0500'];
        if (reg === 'D100' && !frete && semComplementos) {
          Object.keys(dados).filter((c) => !IDENTIFICACAO_SEM_CREDITO.has(c)).forEach((c) => delete dados[c]);
          if (sit === '05') delete dados.CHV_CTE;
        }
        let existente = frete;
        let preencherPendente = false;
        if (reg !== 'D100') {
          if (reg === 'D111') exigirCampos(reg, dados);
          else if (!dados.IND_NAT_FRT) throw new Error('Informe o indicador da natureza do frete para identificar o complemento.');
          const k = chaveFilho(reg, (c) => dados[c] ?? '');
          if (grupo.alteracoes.some((a) => a.reg === reg && chaveFilho(reg, (c) => a.campos[c] ?? (a.existente ? get(a.existente, c) : '')) === k)) {
            if (reg !== 'D111') grupo.complementoDuplicado = true;
            throw new Error('Complemento repetido na planilha.');
          }
          const localizados = frete ? filhosDe(frete, reg).filter((r) => chaveFilho(reg, paraLeitura(r)) === k) : [];
          if (localizados.length > 1) throw new Error('Mais de um complemento corresponde à identificação informada.');
          existente = localizados[0];
          if (!existente && frete && reg !== 'D111' && acao !== 'incluir') {
            const reservados = new Set(grupo.alteracoes.map((a) => a.existente));
            existente = filhosDe(frete, reg).find((r) => complementoFiscalVazio(r) && !reservados.has(r));
            preencherPendente = !!existente;
          }
        }
        if (acao === 'alterar' && !existente) throw new Error('Registro não localizado para alteração.');
        if (acao === 'incluir' && existente) throw new Error('O registro já existe.');
        if (reg === 'D100' && !frete) {
          if (!dados.COD_PART) {
            linha.cadastros = [{ registro: '0150', codigo: '' }];
            linha.naoIgnoravel = true;
            throw new Error('Informe o código do participante.');
          }
          if (semComplementos) {
            for (const campo of ['IND_OPER', 'IND_EMIT', 'COD_MOD', 'COD_SIT', 'NUM_DOC']) {
              if (!dados[campo]) throw new Error('Informe ' + campo + ' do documento sem complementos.');
            }
          } else exigirCampos('D100', dados);
          validarChaveD100(dados, periodo);
          const transportadora = participantes.get(dados.COD_PART);
          const cnpjEmitente = dados.IND_EMIT === '0' ? cnpj : transportadora ? get(transportadora, 'CNPJ') : '';
          if (dados.CHV_CTE && cnpjEmitente && dados.CHV_CTE.slice(6, 14) !== cnpjEmitente.slice(0, 8)) {
            throw new Error('A raiz do CNPJ do emitente diverge da chave do CT-e.');
          }
          if (!e.raiz.filhos.some((r) => r.reg === 'D001')) throw new Error('A escrituração não tem o Bloco D.');
        } else if (!existente || preencherPendente) exigirCampos(reg, dados);
        if (dados.CHV_CTE_REF && !chaveValida(dados.CHV_CTE_REF)) throw new Error('Chave do CT-e de referência inválida.');
        const ref = referencias.get(e)!;
        if (dados.COD_INF && !ref.get('0450')?.has(dados.COD_INF)) throw new Error('Cadastre o código da informação complementar no registro 0450.');
        if (reg === 'D111') {
          const judicial = ref.get('1010')?.has(dados.NUM_PROC);
          const administrativo = ref.get('1020')?.has(dados.NUM_PROC);
          if (!(dados.IND_PROC === '1' ? judicial : dados.IND_PROC === '3' ? administrativo : judicial || administrativo)) {
            throw new Error('Informe o processo correspondente no registro 1010 ou 1020.');
          }
        }
        const pendencias: PendenciaCadastroPlanilha[] = [];
        const codPart = dados.COD_PART ?? destino('COD_PART');
        if (codPart && !participantes.has(codPart)) pendencias.push({ registro: '0150', codigo: codPart });
        if (dados.COD_CTA && !cadastro.contas.has(dados.COD_CTA)) pendencias.push({ registro: '0500', codigo: dados.COD_CTA });
        linha.cadastros = pendencias;
        if (pendencias.length && tratamento?.acao !== 'ignorar') throw new Error('Confira os cadastros indicados para esta linha.');
        if (reg === 'D101' || reg === 'D105') {
          const tributo = reg === 'D101' ? 'PIS' : 'COFINS';
          const efetivo = (campo: string) => dados[campo] ?? (existente ? get(existente, campo) : '');
          const cst = efetivo('CST_' + tributo);
          if (cstReceita(cst)) throw new Error('CST de receita não se aplica à aquisição de frete.');
          const [base, aliquota, valor] = ['VL_BC_', 'ALIQ_', 'VL_'].map((campo) => efetivo(campo + tributo));
          if (cstCredito(cst) && (!efetivo('NAT_BC_CRED') || !base || !valor || !(Number(normalizarNumero(aliquota)) > 0))) {
            throw new Error('Para CST de crédito, informe natureza da base, base de cálculo, alíquota positiva e valor.');
          }
          if (cst === '98' && ![base, aliquota, valor].every((v) => /^0+(?:\.0+)?$/.test(normalizarNumero(v) ?? ''))) {
            throw new Error('Para CST 98, informe base de cálculo, alíquota e valor iguais a zero.');
          }
        }
        const mudancas = existente ? Object.fromEntries(Object.entries(dados).filter(([c, v]) => mudouCampo(existente!, c, v))) : dados;
        linha.nota = dados.NUM_DOC ?? (destino('NUM_DOC') || linha.nota);
        linha.chaveAcesso = ch || destino('CHV_CTE');
        linha.item = reg === 'D111' ? dados.NUM_PROC : dados.IND_NAT_FRT ?? '';
        linha.resultado = existente && !Object.keys(mudancas).length ? 'Sem alterações' :
          reg === 'D100' ? existente ? 'Alterar frete' : 'Incluir frete' : existente ? 'Alterar complemento' : 'Incluir complemento';
        linha.dados = Object.entries(dados).map(([c, v]) => reg + '.' + c + '=' + v).join(' · ');
        linha.detalhe = preencherPendente ? 'Preencher ' + reg + ' pendente do SPED Fiscal.' : linha.resultado === 'Sem alterações' ? 'Campos informados já conferem.' : reg + ' apto.';
        grupo.linhas.push(linha);
        if (linha.resultado !== 'Sem alterações' || reg !== 'D100') grupo.alteracoes.push({ reg, existente, campos: mudancas });
        grupos.add(grupo);
        if (reg === 'D100') fretesNaLinha.set(origem, grupo);
        if (!achados.length) {
          indexar(porNumero, numero, grupo);
          if (ch) indexar(porChave, prefixo + ch, grupo);
        }
      } catch (e) {
        if (freteDaLinha) fretesComPendencia.add(freteDaLinha);
        pendencia(linha, (e as Error).message);
      }
    }
  }
  const aptos = [...grupos].filter((grupo) => {
    if (fretesComPendencia.has(grupo)) {
      for (const linha of grupo.linhas) if (linha.resultado !== 'Sem alterações') {
        pendencia(linha, 'Corrija o complemento informado na linha do D100.');
      }
      return false;
    }
    if (!grupo.frete && SEM_COMPLEMENTOS.has(grupo.alteracoes[0]?.campos.COD_SIT)) return true;
    try { ordenarComplementos(grupo); return true; }
    catch (e) {
      for (const linha of grupo.linhas) if (linha.resultado !== 'Sem alterações') pendencia(linha, (e as Error).message);
      return false;
    }
  });
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: aptos.filter((g) => !g.frete).length,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria de fretes', () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, cnpj, frete, alteracoes, removerPendentes } of aptos) {
        const cabecalho = alteracoes.find((a) => a.reg === 'D100');
        const destino = frete ?? novoRegistro('D100', cabecalho!.campos);
        if (!frete) {
          destino.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'D001', 'D010', cnpj), destino);
        }
        for (const r of removerPendentes ?? []) remover(e, r);
        for (const { reg, existente, campos, antesDe } of alteracoes) {
          if (existente) aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e, r: existente, campo, valor })));
          else if (reg !== 'D100') {
            const r = novoRegistro(reg, campos);
            r.origemInclusao = 'excel';
            inserir(e, destino, r, antesDe ? destino.filhos.indexOf(antesDe) : undefined);
          }
        }
      }
    }),
  };
}
