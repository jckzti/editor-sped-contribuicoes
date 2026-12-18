import * as XLSX from 'xlsx';
import { zeroPorQuantidadeC170 } from './camposQuantidadeC170';
import { indices } from '../core/cadastros';
import { aplicarPlano, normalizarCampo, type PassoEdicao } from '../core/edicao';
import { coluna } from '../core/linhas';
import { estabNoBloco } from '../core/importar';
import { get, leiaute, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { alterar, inserir, remover } from '../core/mutacao';
import { ajustarResiduoPorEdicao } from '../core/totais';
import { executar } from '../core/operacao';
import { chaveValida, periodoIso, spedParaBr, paraTextoSped } from '../core/util';

const REGISTROS = ['C100', 'C170'] as const;
type Reg = typeof REGISTROS[number];
type Campos = Record<string, string>;
export type Acao = 'automatico' | 'alterar' | 'incluir';
export const ACOES_PLANILHA = { automatico: 'Automático', alterar: 'Alterar', incluir: 'Incluir' } as const;

export const CAMPOS_PLANILHA = [
  { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
  ...REGISTROS.flatMap((reg) => leiaute.registros[reg].campos.slice(1).map(({ nome }) => {
    const id = reg + '.' + nome;
    return { id, nome: reg + ' · ' + (coluna('item', id)?.rotulo ?? nome) + ' [' + nome + ']' };
  })),
];
const IDS = new Set(CAMPOS_PLANILHA.map(({ id }) => id));
const CHAVE_NOTA = ['IND_OPER', 'IND_EMIT', 'COD_MOD', 'SER', 'NUM_DOC', 'COD_PART'];
const SITUACOES_IMPORTAVEIS_SEM_ITENS = new Set(['02', '03', '04', '05']);
const CAMPOS_NOTA_SEM_ITENS = new Set(['IND_OPER', 'IND_EMIT', 'COD_MOD', 'COD_SIT', 'SER', 'NUM_DOC', 'CHV_NFE']);
const SITUACOES_SEM_ITENS = new Set(['02', '03', '04', '05']);
const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const semZeros = (s: string) => s.replace(/^0+(?=\d)/, '');
const numeroNota = (ler: (campo: string) => string) => JSON.stringify(CHAVE_NOTA.map((c) =>
  c === 'SER' || c === 'NUM_DOC' ? semZeros(ler(c)) : ler(c)));
const numeroSemParticipante = (ler: (campo: string) => string) => numeroNota((campo) => campo === 'COD_PART' ? '' : ler(campo));
const chaveCompleta = (ler: (campo: string) => string) => CHAVE_NOTA.every((c) => c === 'SER' || ler(c));

export function abrirPlanilhaPropria(bytes: ArrayBuffer) {
  return XLSX.read(bytes, { cellNF: true });
}

export function lerFolhaPropria(pasta: XLSX.WorkBook, nome: string) {
  const folha = pasta.Sheets[nome];
  if (!folha?.['!ref']) throw new Error('A folha selecionada está vazia.');
  const range = { s: { r: 0, c: 0 }, e: XLSX.utils.decode_range(folha['!ref']).e };
  const linhas = XLSX.utils.sheet_to_json<string[]>(folha, { range, header: 1, raw: false, dateNF: 'yyyy-mm-dd', defval: '', blankrows: true });
  const [titulos, ...dados] = linhas;
  if (!titulos?.some((v) => v.trim())) throw new Error('A primeira linha da folha deve conter os títulos das colunas.');
  return {
    titulos: titulos.map((v) => v.trim()),
    linhas: dados.map((campos, i) => {
      const numeros = new Set<number>();
      const datas = new Map<number, string>();
      campos.forEach((_, c) => {
        const celula = folha[XLSX.utils.encode_cell({ r: i + 1, c })];
        if (celula?.t !== 'n') return;
        numeros.add(c);
        if (!celula.z || !XLSX.SSF.is_date(celula.z)) return;
        const data = XLSX.SSF.parse_date_code(celula.v, { date1904: !!pasta.Workbook?.WBProps?.date1904 });
        if (data) datas.set(c, [String(data.y).padStart(4, '0'), String(data.m).padStart(2, '0'), String(data.d).padStart(2, '0')].join('-'));
      });
      return { campos: campos.map((v) => v.trim()), linha: i + 2, numeros, datas };
    }).filter(({ campos }) => campos.some(Boolean)),
  };
}

export type Folha = ReturnType<typeof lerFolhaPropria>;

export const CAMPOS_PROCESSO = ['NUM_PROC', 'IND_PROC'] as const;
export const campoProcesso = (filho: string, campo: string, i: number) => filho + '.' + campo + (i === 0 ? '' : '_' + (i + 1));
export const paresProcesso = (colunas: number) => Array.from({ length: Math.max(2, Math.floor(colunas / 2)) }, (_, i) => i);

export function camposProcessosNumerados(registro: string, colunas: number, primeiro = 0) {
  return paresProcesso(colunas).slice(primeiro).flatMap((i) => CAMPOS_PROCESSO.map((campo, j) => {
    const titulo = j === 0 ? 'Número do processo' : 'Origem do processo';
    return {
      id: campoProcesso(registro, campo, i),
      nome: registro + ' · ' + titulo + (i ? ' ' + (i + 1) : ''),
      apelidos: [campo + (i ? ' ' + (i + 1) : ''), titulo + (i ? ' ' + (i + 1) : '')],
    };
  }));
}

export function mapasProcessosNaLinha(mapa: string[], registro: string) {
  return paresProcesso(mapa.length).flatMap((i) => {
    const ids = CAMPOS_PROCESSO.map((campo) => campoProcesso(registro, campo, i));
    if (!ids.some((id) => mapa.includes(id))) return [];
    return [mapa.map((id) => {
      const campo = CAMPOS_PROCESSO[ids.indexOf(id)];
      return campo ? campoProcesso(registro, campo, 0) : id.startsWith(registro + '.') ? '' : id;
    })];
  });
}

const normalizarTitulo = (s: string) => normalizar(s).replace(/[^a-z0-9]+/g, ' ').trim();

const APELIDOS: Record<string, string> = {
  cnpjestab: 'cnpj',
  'cnpj do estabelecimento': 'cnpj', 'cnpj estabelecimento': 'cnpj', estabelecimento: 'cnpj',
  periodo: 'periodo', competencia: 'periodo', 'periodo da escrituracao': 'periodo', acao: 'acao', 'operacao na planilha': 'acao',
  'chave nf': 'C100.CHV_NFE', 'chave nfe': 'C100.CHV_NFE', 'chave nf e': 'C100.CHV_NFE', 'chave de acesso': 'C100.CHV_NFE',
  'numero nf': 'C100.NUM_DOC', 'numero da nota': 'C100.NUM_DOC',
  'n da linha': 'C170.NUM_ITEM', 'seq item': 'C170.NUM_ITEM', 'numero sequencial do item': 'C170.NUM_ITEM',
  produto: 'C170.COD_ITEM', 'codigo do item': 'C170.COD_ITEM', 'codigo do produto': 'C170.COD_ITEM',
  'codigo do participante': 'C100.COD_PART', 'valor total': 'C170.VL_ITEM', 'valor do item': 'C170.VL_ITEM',
};

function indexarTitulo(indice: Map<string, Set<string>>, titulo: string, id: string) {
  const ids = indice.get(titulo) ?? new Set<string>();
  ids.add(id);
  indice.set(titulo, ids);
}

const titulosConhecidos = new Map<string, Set<string>>();
const variantesLeiaute = new Map<string, Set<string>>();
for (const { id, nome } of CAMPOS_PLANILHA) {
  const [reg, campo] = id.split('.');
  const rotulo = coluna('item', id)?.rotulo;
  const titulos = [id, nome, campo, rotulo, rotulo && reg + ' ' + rotulo];
  for (const titulo of titulos) {
    if (!titulo) continue;
    indexarTitulo(titulosConhecidos, normalizarTitulo(titulo), id);
  }
  if (!campo) continue;
  const tecnico = normalizarTitulo(campo);
  const abreviado = tecnico.replace(/^cod /, '');
  for (const variante of [tecnico, abreviado]) {
    indexarTitulo(variantesLeiaute, variante, id);
    indexarTitulo(variantesLeiaute, 'c ' + variante, id);
    if (reg === 'C170') indexarTitulo(variantesLeiaute, 'i ' + variante, id);
    indexarTitulo(variantesLeiaute, reg.toLowerCase() + ' ' + variante, id);
  }
}

export function sugerirMapa(titulos: string[], atual: string[] = []) {
  const ocupados = new Set(atual.filter(Boolean));
  const chaves = titulos.map((titulo) => normalizarTitulo(/\[([^\]]+)\]$/.exec(titulo)?.[1] ?? titulo));
  const unico = (ids: Set<string> | undefined) => ids?.size === 1 ? [...ids][0] : '';
  const exatos = chaves.map((chave, i) => {
    if (atual[i]) return '';
    const id = APELIDOS[chave] ?? unico(titulosConhecidos.get(chave));
    return ocupados.has(id) ? '' : id;
  });
  const destinoExato = new Set(exatos.filter(Boolean));
  const sugestoes = chaves.map((chave, i) => {
    if (atual[i] || exatos[i] || titulosConhecidos.has(chave)) return exatos[i];
    const id = unico(variantesLeiaute.get(chave));
    return ocupados.has(id) || destinoExato.has(id) ? '' : id;
  });
  return sugestoes.map((id, i) => atual[i] || (sugestoes.indexOf(id) === sugestoes.lastIndexOf(id) ? id : ''));
}

export type AcaoPendencia = 'ignorar' | 'corrigir';
export interface PendenciaCadastroPlanilha { registro: '0150' | '0200' | '0190' | '0500'; codigo: string }
export type TratamentoPendencia = { acao?: AcaoPendencia; codigos?: Partial<Record<PendenciaCadastroPlanilha['registro'], string>> };
const CAMPO_CADASTRO_PLANILHA = { '0150': 'COD_PART', '0200': 'COD_ITEM', '0190': 'UNID', '0500': 'COD_CTA' } as const;
export interface LinhaPrevia {
  folha?: string; linhaExcel?: number; registro?: string;
  cnpj: string; periodo: string; chaveAcesso: string; normalizarNotaSemItens?: boolean; consolidacaoNfce?: boolean; cabecalhoNfce?: 'incluir' | 'alterar'; processosVinculados?: number; cadastros?: PendenciaCadastroPlanilha[]; naoIgnoravel?: boolean; dados?: string; linha: number; nota: string; item: string; acao: Acao; resultado: string; detalhe: string; erro?: boolean }
interface Grupo {
  e: Escrituracao; cnpj: string; doc?: Registro; semItens?: boolean; converter?: boolean; linhasComItens?: number;
  cabecalho: Campos; edicoes: PassoEdicao[]; novos: Campos[];
  itens: Map<string, Registro | null>;
}

export const semPrefixo = (v: string) => v.replace(/^(?:\s*:\s*)+/, '').trim();
const LARGURAS_CODIGO: Partial<Record<string, number>> = { 'C100.COD_SIT': 2, 'C170.CST_ICMS': 3, 'A100.COD_SIT': 2, 'A170.CST_PIS': 2, 'A170.CST_COFINS': 2, 'A170.NAT_BC_CRED': 2,
  '0500.COD_NAT_CC': 2,
  '0200.TIPO_ITEM': 2, '0200.COD_GEN': 2,
  'F130.CST_PIS': 2, 'F130.CST_COFINS': 2, 'F130.NAT_BC_CRED': 2, 'F130.IDENT_BEM_IMOB': 2,
  'F120.CST_PIS': 2, 'F120.CST_COFINS': 2, 'F120.NAT_BC_CRED': 2, 'F120.IDENT_BEM_IMOB': 2,
  'F100.CST_PIS': 2, 'F100.CST_COFINS': 2, 'F100.NAT_BC_CRED': 2,
  'C500.COD_SIT': 2, 'C500.COD_MOD': 2, 'C501.CST_PIS': 2, 'C505.CST_COFINS': 2, 'C501.NAT_BC_CRED': 2, 'C505.NAT_BC_CRED': 2,
  'D100.COD_SIT': 2, 'D100.COD_MOD': 2, 'D101.CST_PIS': 2, 'D105.CST_COFINS': 2, 'D101.NAT_BC_CRED': 2, 'D105.NAT_BC_CRED': 2 };
const semSeparadores = (v: string) => v.replace(/[.\/:\s_-]/g, '');

function adaptarNumeroAmericano(id: string, valor: string): string {
  if (!/^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(valor)) return valor;
  const [reg, campo] = id.split('.');
  const def = leiaute.registros[reg]?.campos.find((c) => c.nome === campo);
  if (def?.tipo !== 'N' || def.dec == null) return valor;
  const [inteiro, decimal] = valor.split('.');
  return inteiro.replaceAll(',', '.') + ',' + decimal;
}

export function formatoPlanilha(id: string, valor: string): string {
  valor = adaptarNumeroAmericano(id, semPrefixo(valor));
  if (zeroPorQuantidadeC170(id, valor)) return '';
  if (id === 'C500.CHV_DOCe') valor = valor.replace(/^'\s*/, '');
  if (['D100.VL_DOC', 'D101.VL_ITEM', 'D105.VL_ITEM', 'C501.VL_ITEM', 'C505.VL_ITEM', 'F120.VL_OPER_DEP', 'F120.VL_BC_PIS', 'F120.VL_BC_COFINS'].includes(id) && !valor.startsWith('-')) return paraTextoSped(valor, 2) ?? valor;
  const campo = id.split('.')[1];
  const largura = LARGURAS_CODIGO[id];
  if (['0150.CNPJ', '0150.CPF', '0150.COD_MUN', '0150.COD_PAIS'].includes(id)) {
    const codigo = valor.replace(/[.\/\s-]/g, '');
    if (/^\d+$/.test(codigo)) {
      if (campo === 'CNPJ' || campo === 'CPF') return codigo.padStart(campo === 'CNPJ' ? 14 : 11, '0');
      if (campo === 'COD_PAIS') return codigo.replace(/^0+(?=\d)/, '').padStart(4, '0');
      return codigo;
    }
  }
  if (id === '0500.CNPJ_EST') return formatoPlanilha('cnpj', valor);
  if (id === '0500.IND_CTA') return valor.toUpperCase();
  if (id === '0200.ALIQ_ICMS' && /^\d+(?:[,.]\d+)?\s*%$/.test(valor)) return valor.slice(0, -1).trim();
  if (id === '0200.COD_NCM' && /^\d{4}\.\d{2}\.\d{2}$/.test(valor)) return valor.replaceAll('.', '');
  if (id === '0200.COD_LST' && /^\d{1,2}\.\d{2}$/.test(valor)) return valor.replace('.', '').padStart(4, '0');
  if (id === 'F130.MES_OPER_AQUIS') {
    const periodo = formatoPlanilha('periodo', valor);
    if (/^\d{4}-\d{2}$/.test(periodo)) return periodo.slice(5) + periodo.slice(0, 4);
    if (/^\d{5,6}$/.test(valor)) return valor.padStart(6, '0');
  }
  if (id === 'A100.NUM_DOC') return valor;
  if (largura && /^\d+$/.test(valor)) return valor.padStart(largura, '0');
  if (id === 'cnpj' || ['CHV_NFE', 'CHV_DOCe', 'CHV_CTE', 'CHV_CTE_REF', 'NUM_DOC', 'NUM_ITEM', 'CFOP', 'CST_PIS', 'CST_COFINS'].includes(campo)) {
    return /^[+-]/.test(valor) ? valor : semSeparadores(valor);
  }
  if (id === 'periodo' || campo?.startsWith('DT_')) {
    const partes = valor.trim().split(/[.\/:\s-]+/);
    if (id === 'periodo' && partes.length === 2) {
      const [ano, mes] = partes[0].length === 4 ? partes : partes.toReversed();
      if (/^\d{4}$/.test(ano) && /^\d{1,2}$/.test(mes)) return ano + '-' + mes.padStart(2, '0');
    }
    if (partes.length === 3) {
      const [ano, mes, dia] = partes[0].length === 4 ? partes : partes.toReversed();
      if (/^\d{1,2}$/.test(mes) && /^\d{1,2}$/.test(dia)) {
        if (id === 'periodo' && /^\d{4}$/.test(ano)) return ano + '-' + mes.padStart(2, '0');
        if (campo?.startsWith('DT_') && /^(?:\d{2}|\d{4})$/.test(ano)) {
          const anoCompleto = ano.length === 2 ? '20' + ano : ano;
          return dia.padStart(2, '0') + '/' + mes.padStart(2, '0') + '/' + anoCompleto;
        }
      }
    }
  }
  return valor;
}

export function lerCampos(folha: Folha['linhas'][number], mapa: string[], reg: string, permitidos?: ReadonlySet<string>) {
  const campos: Campos = {};
  mapa.forEach((id, i) => {
    if (!id.startsWith(reg + '.') || !folha.campos[i]) return;
    const campo = id.slice(5);
    if (permitidos && !permitidos.has(campo)) return;
    const origem = (campo.startsWith('DT_') || campo === 'MES_OPER_AQUIS') ? folha.datas.get(i) ?? folha.campos[i] : folha.campos[i];
    const valor = formatoPlanilha(id, origem);
    if (!valor) {
      if (zeroPorQuantidadeC170(id, semPrefixo(origem))) campos[campo] = '';
      return;
    }
    const n = normalizarCampo(reg, campo, valor);
    if ('erro' in n) throw new Error(n.erro);
    campos[campo] = n.valor;
  });
  return campos;
}

const exibirCampo = (campo: string, valor: string) => (campo.startsWith('DT_') ? spedParaBr(valor) : valor) || '(vazio)';

export function mudouCampo(r: Registro, campo: string, valor: string): boolean {
  const anterior = get(r, campo);
  if (anterior === valor) return false;
  if (LARGURAS_CODIGO[r.reg + '.' + campo]) return true;
  const normal = normalizarCampo(r.reg, campo, anterior);
  return 'erro' in normal || normal.valor !== valor;
}

export function exigirCampos(reg: string, campos: Campos, opcionais: string[] = []) {
  const faltam = leiaute.registros[reg].campos.slice(1).filter((c) => c.obrig === 'S' && !campos[c.nome] && !opcionais.includes(c.nome));
  if (faltam.length) throw new Error('Campos obrigatórios em ' + reg + ': ' + faltam.map((c) => c.nome).join(', ') + '.');
}

export function prepararPlanilhaPropria(folha: Folha, mapa: string[], abertas: Escrituracao[], acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}) {
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((id) => !IDS.has(id)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const posicoes = new Map(mapa.map((id, i) => [id, i]));
  if (!['cnpj', 'periodo'].every((id) => posicoes.has(id))) {
    throw new Error('Mapeie o CNPJ do estabelecimento e o período.');
  }

  const colunaCnpj = posicoes.get('cnpj')!;
  const raizesAbertas = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  for (const linha of folha.linhas) {
    const cnpj = formatoPlanilha('cnpj', linha.campos[colunaCnpj] ?? '');
    if (/^\d{14}$/.test(cnpj) && !raizesAbertas.has(cnpj.slice(0, 8))) {
      throw new Error(`Arquivo rejeitado. O CNPJ-raiz ${cnpj.slice(0, 8)} da linha ${linha.linha} não corresponde à empresa em aberto.`);
    }
  }

  const destinos = new Map<string, Escrituracao[]>();
  const docs = new Map<string, Registro[]>();
  const docsEmConflito = new Set<Registro>();
  for (const e of abertas) {
    for (const cnpj of indices(e).estabs.keys()) {
      const identificador = cnpj + '|' + periodoIso(e.periodo);
      destinos.set(identificador, [...destinos.get(identificador) ?? [], e]);
    }
    for (const bloco of e.raiz.filhos.filter((r) => r.reg === 'C001')) {
      for (const estab of bloco.filhos.filter((r) => r.reg === 'C010')) {
        for (const doc of estab.filhos.filter((r) => r.reg === 'C100')) {
          const prefixo = JSON.stringify([e.id, get(estab, 'CNPJ')]);
          const acesso = get(doc, 'CHV_NFE').trim();
          for (const chave of [acesso && 'acesso:' + acesso, 'numero:' + numeroNota((c) => get(doc, c).trim()),
            'sem-participante:' + numeroSemParticipante((c) => get(doc, c).trim())]) {
            if (chave) docs.set(prefixo + chave, [...docs.get(prefixo + chave) ?? [], doc]);
          }
        }
      }
    }
  }

  const grupos = new Map<string | Registro, Grupo>();
  const chavesLinhas = new Set<string>();
  const idsGrupo = new Map<Grupo, number>();
  const grupoPorLinha = new Map<number, Grupo>();
  const gruposRecusados = new Map<Grupo, string>();
  const indicesCodigos = new WeakMap<ReadonlyMap<string, Registro>, Map<string, string[]>>();
  const resolverCodigo = (cadastro: ReadonlyMap<string, Registro>, codigo: string, registro: string) => {
    if (!codigo || cadastro.has(codigo)) return codigo;
    let indice = indicesCodigos.get(cadastro);
    if (!indice) {
      indice = new Map<string, string[]>();
      for (const c of cadastro.keys()) {
        const limpo = semSeparadores(c);
        if (limpo) indice.set(limpo, [...indice.get(limpo) ?? [], c]);
      }
      indicesCodigos.set(cadastro, indice);
    }
    const candidatos = indice.get(semSeparadores(codigo)) ?? [];
    if (candidatos.length > 1) throw new Error('Código ' + codigo + ' ambíguo no cadastro ' + registro + '. Use o código exato.');
    return candidatos[0] ?? codigo;
  };
  const linhas = folha.linhas.map((origem): LinhaPrevia => {
    const ler = (id: string) => semPrefixo(origem.campos[posicoes.get(id) ?? -1] ?? '');
    const acaoTexto = normalizar(ler('acao')) || 'automatico';
    const acao = acoes[origem.linha] ?? acaoTexto as Acao;
    const camposOriginais = mapa.flatMap((campo, c) => campo && origem.campos[c] ? [campo + '=' + origem.campos[c]] : []).join(' · ');
    const previa = { dados: camposOriginais, chaveAcesso: formatoPlanilha('C100.CHV_NFE', ler('C100.CHV_NFE')), linha: origem.linha, nota: ler('C100.NUM_DOC') || ler('C100.CHV_NFE'), item: ler('C170.NUM_ITEM'), acao, cnpj: formatoPlanilha('cnpj', ler('cnpj')), periodo: formatoPlanilha('periodo', origem.datas.get(posicoes.get('periodo') ?? -1) ?? ler('periodo')) };
    try {
      if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Ação inválida. Escolha Automático, Alterar ou Incluir.');
      const { cnpj, periodo } = previa;
      const candidatos = destinos.get(cnpj + '|' + periodo);
      if (!candidatos || candidatos.length !== 1) throw new Error('Informe um estabelecimento e período (AAAA-MM ou DD/MM/AAAA) de uma única escrituração em aberto.');
      const e = candidatos[0];
      const situacao = formatoPlanilha('C100.COD_SIT', ler('C100.COD_SIT'));
      const semItens = SITUACOES_IMPORTAVEIS_SEM_ITENS.has(situacao);
      const acesso = semItens && situacao === '05' ? '' : previa.chaveAcesso;
      if (!acesso && semItens) previa.chaveAcesso = '';
      if (acesso && (origem.numeros.has(posicoes.get('C100.CHV_NFE')!) || !/^\d{44}$/.test(acesso))) {
        throw new Error('Informe a chave de acesso como texto de 44 dígitos no Excel.');
      }
      const prefixo = JSON.stringify([e.id, cnpj]);
      if (semItens) {
        const cabecalho = lerCampos(origem, mapa, 'C100', situacao === '05'
          ? new Set([...CAMPOS_NOTA_SEM_ITENS].filter((c) => c !== 'CHV_NFE')) : CAMPOS_NOTA_SEM_ITENS);
        for (const campo of ['IND_OPER', 'IND_EMIT', 'COD_MOD', 'NUM_DOC']) {
          if (!cabecalho[campo]) throw new Error('Informe ' + campo + ' para identificar o documento sem itens.');
        }
        const identidade = prefixo + 'sem-participante:' + numeroSemParticipante((c) => cabecalho[c] ?? '');
        const temItem = mapa.some((id, i) => id.startsWith('C170.') && semPrefixo(origem.campos[i] ?? ''));
        const peloNumero = docs.get(identidade) ?? [];
        const pelaChave = acesso ? docs.get(prefixo + 'acesso:' + acesso) ?? [] : [];
        const achados = pelaChave.length ? pelaChave : peloNumero;
        if (achados.length > 1) throw new Error('Mais de um documento corresponde à identificação da nota sem itens.');
        const atual = achados[0];
        if (atual) {
          const mesmaIdentidade = numeroSemParticipante((c) => get(atual, c).trim()) === numeroSemParticipante((c) => cabecalho[c] ?? '');
          if (!mesmaIdentidade || (acesso && get(atual, 'CHV_NFE') !== acesso)) {
            docsEmConflito.add(atual);
            throw new Error('A identificação da planilha diverge da nota sem itens localizada.');
          }
          if (acao === 'incluir') throw new Error('O documento já existe. Escolha Automático ou Alterar para atualizar a situação.');
          const participanteAtual = get(atual, 'COD_PART').trim();
          if (!pelaChave.length && get(atual, 'IND_EMIT') === '1' && participanteAtual && situacao !== '04') {
            const informado = ler('C100.COD_PART');
            const cadastro = indices(e).estabs.get(cnpj)!.part;
            if (!informado || resolverCodigo(cadastro, informado, '0150') !== participanteAtual) {
              throw new Error('Informe o mesmo participante da nota de terceiros para confirmar sua identificação sem a chave de acesso.');
            }
          }
          if (situacao === '04' && (atual.filhos.length || get(atual, 'COD_SIT') !== situacao)) {
            docsEmConflito.add(atual);
            throw new Error('O documento já existe com itens ou situação diferente. Revise a nota existente antes de importar.');
          }
          if (situacao !== '05' && !cabecalho.CHV_NFE && get(atual, 'CHV_NFE')) cabecalho.CHV_NFE = get(atual, 'CHV_NFE');
        } else if (acao === 'alterar') throw new Error('Documento sem itens não localizado para alteração.');
        const grupoId = atual ?? identidade;
        const grupoAnterior = grupos.get(grupoId);
        if (grupoAnterior) {
          grupoPorLinha.set(origem.linha, grupoAnterior);
          if (!grupoAnterior.semItens || grupoAnterior.cabecalho.COD_SIT !== situacao || grupoAnterior.cabecalho.CHV_NFE !== cabecalho.CHV_NFE) {
            throw new Error('A mesma nota sem itens tem situações ou chaves conflitantes na planilha.');
          }
          if (temItem) grupoAnterior.linhasComItens = (grupoAnterior.linhasComItens ?? 0) + 1;
          return { ...previa, resultado: 'Sem alterações', detalhe: 'Outra linha do mesmo C100. Os dados do item não serão escriturados.' };
        }
        const grupo: Grupo = { e, cnpj, doc: atual, cabecalho, semItens: true, linhasComItens: Number(temItem), edicoes: [], novos: [], itens: new Map() };
        grupos.set(grupoId, grupo);
        grupoPorLinha.set(origem.linha, grupo);
        const mudou = atual && situacao !== '04' && (atual.filhos.length > 0 || leiaute.registros.C100.campos.slice(1)
          .some(({ nome }) => get(atual, nome) !== (cabecalho[nome] ?? '')));
        grupo.converter = mudou || undefined;
        return { ...previa, normalizarNotaSemItens: grupo.converter,
          resultado: atual ? mudou ? 'Alterar nota sem itens' : 'Sem alterações' : 'Incluir nota sem itens',
          detalhe: atual && !mudou ? 'C100 sem itens já escriturado.' : 'Situação ' + situacao + '. Somente o C100 será escriturado.' };
      }
      if (!posicoes.has('C170.NUM_ITEM')) throw new Error('Mapeie o número sequencial para documentos com itens.');
      const cab = lerCampos(origem, mapa, 'C100');
      const dados = lerCampos(origem, mapa, 'C170');
      const tratamento = tratamentos[origem.linha];
      for (const [registro, codigo] of Object.entries(tratamento?.codigos ?? {})) {
        const reg = registro as PendenciaCadastroPlanilha['registro'];
        (reg === '0150' ? cab : dados)[CAMPO_CADASTRO_PLANILHA[reg]] = codigo;
      }
      const cad = indices(e).estabs.get(cnpj)!;
      const codPartInformado = cab.COD_PART ?? '';
      const codItemInformado = dados.COD_ITEM ?? '';
      if (codPartInformado) cab.COD_PART = resolverCodigo(cad.part, codPartInformado, '0150');
      if (codItemInformado) dados.COD_ITEM = resolverCodigo(cad.item, codItemInformado, '0200');
      const numero = semZeros(dados.NUM_ITEM ?? '');
      if (!/^\d+$/.test(numero) || numero === '0') throw new Error('Informe um número sequencial de item maior que zero.');
      dados.NUM_ITEM = numero;
      const campoNota = (c: string) => cab[c] ?? '';
      if (!acesso && !cab.COD_PART && CHAVE_NOTA.every((c) => c === 'COD_PART' || c === 'SER' || campoNota(c))) {
        const cadastros: PendenciaCadastroPlanilha[] = [{ registro: '0150', codigo: '' }];
        return { ...previa, item: numero, cadastros, naoIgnoravel: true, resultado: 'Pendência',
          detalhe: 'Informe o código do participante para identificar a nota.', erro: true };
      }
      if (!acesso && (!CHAVE_NOTA.every((c) => posicoes.has('C100.' + c) || (c === 'COD_PART' && tratamento?.codigos?.['0150'])) || !chaveCompleta(campoNota))) {
        throw new Error('Preencha os campos da chave da nota sem acesso. A série pode ficar vazia quando não existir.');
      }
      const chave = prefixo + (acesso ? 'acesso:' + acesso : 'numero:' + numeroNota(campoNota));
      const achados = docs.get(chave) ?? [];
      if (achados.length > 1) throw new Error('Mais de uma nota corresponde à chave informada.');
      const doc = achados[0];
      if ((!acesso && doc && get(doc, 'CHV_NFE')) || (acesso && !doc && chaveCompleta(campoNota) && docs.has(prefixo + 'numero:' + numeroNota(campoNota)))) {
        throw new Error('Já existe uma nota com estes dados. Confira a chave de acesso antes de prosseguir.');
      }
      const grupoId = doc ?? chave;
      let grupo = grupos.get(grupoId);
      if (!grupo) {
        const itens = new Map<string, Registro | null>();
        for (const r of doc?.filhos ?? []) {
          if (r.reg !== 'C170') continue;
          const n = semZeros(get(r, 'NUM_ITEM').trim());
          itens.set(n, itens.has(n) ? null : r);
        }
        grupo = { e, cnpj, doc, cabecalho: {}, edicoes: [], novos: [], itens };
        grupos.set(grupoId, grupo);
        idsGrupo.set(grupo, idsGrupo.size);
      }

      grupoPorLinha.set(origem.linha, grupo);
      if (grupo.semItens) throw new Error('O mesmo documento consta na planilha com e sem itens.');
      previa.nota = doc ? get(doc, 'NUM_DOC') : previa.nota;
      if (doc) previa.chaveAcesso = get(doc, 'CHV_NFE');
      const chaveLinha = idsGrupo.get(grupo) + '|' + numero;
      if (chavesLinhas.has(chaveLinha)) throw new Error('Nota e número de item repetidos na planilha.');
      chavesLinhas.add(chaveLinha);
      const item = grupo.itens.get(numero);
      if (item === null) throw new Error('Há mais de um item com este número na nota em aberto.');
      if (acao === 'alterar' && !item) throw new Error('Item não localizado para alteração. Confira o número ou escolha Incluir.');
      if (acao === 'incluir' && item) throw new Error('O item já existe. Escolha Alterar para atualizar.');
      if (doc) {
        for (const campo of [...CHAVE_NOTA, 'CHV_NFE']) {
          const v = cab[campo];
          const atual = get(doc, campo).trim();
          const normal = campo === 'NUM_DOC' || campo === 'SER' ? semZeros : (s: string) => s;
          if (v && normal(v) !== normal(atual)) throw new Error(campo + ' da planilha diverge da nota localizada.');
          delete cab[campo];
        }
      }
      for (const [campo, valor] of Object.entries(cab)) {
        if (grupo.cabecalho[campo] !== undefined && grupo.cabecalho[campo] !== valor) {
          throw new Error('O campo C100.' + campo + ' tem valores conflitantes nas linhas da mesma nota.');
        }
      }
      const cabCompleto = { ...grupo.cabecalho, ...cab };
      const campoDestino = (campo: string) => cabCompleto[campo] ?? (doc ? get(doc, campo) : '');
      if (SITUACOES_SEM_ITENS.has(campoDestino('COD_SIT')) || campoDestino('COD_MOD') === '65' || doc?.filhos.some((r) => r.reg === 'C175')) {
        throw new Error('A nota está sem itens por situação fiscal ou pertence à escrituração de NFC-e (C175).');
      }
      const cadastros: PendenciaCadastroPlanilha[] = [];
      const participante = campoDestino('COD_PART');
      const produto = dados.COD_ITEM ?? (item ? get(item, 'COD_ITEM') : '');
      if (participante && !cad.part.has(participante)) cadastros.push({ registro: '0150', codigo: participante });
      if (!produto || !cad.item.has(produto)) cadastros.push({ registro: '0200', codigo: produto });
      if (dados.UNID && !cad.unid.has(dados.UNID)) cadastros.push({ registro: '0190', codigo: dados.UNID });
      if (dados.COD_NAT && !cad.nat.has(dados.COD_NAT)) throw new Error('Cadastre a natureza da operação (0400) neste estabelecimento.');
      if (dados.COD_CTA && !indices(e).contas.has(dados.COD_CTA)) cadastros.push({ registro: '0500', codigo: dados.COD_CTA });
      if (cadastros.length && tratamento?.acao !== 'ignorar') {
        const detalhe = cadastros.map(({ registro, codigo }) => codigo ? registro + ' sem cadastro: ' + codigo
          : 'Informe o campo ' + CAMPO_CADASTRO_PLANILHA[registro] + '.').join(' · ');
        return { ...previa, item: numero, cadastros, resultado: 'Pendência', detalhe, erro: true };
      }
      if (!item) exigirCampos('C170', dados, tratamento?.acao === 'ignorar' ? ['COD_ITEM'] : []);
      const edicoes = item ? Object.entries(dados).filter(([campo, v]) => campo !== 'NUM_ITEM' && mudouCampo(item, campo, v))
        .map(([campo, valor]) => ({ e, r: item, campo, valor })) : [];
      const detalhes = edicoes.map(({ campo, valor }) => campo + ': ' + exibirCampo(campo, get(item!, campo)) + ' → ' + exibirCampo(campo, valor));
      for (const [campo, valor] of Object.entries(cab)) {
        if (doc && mudouCampo(doc, campo, valor) && grupo.cabecalho[campo] === undefined) {
          detalhes.push('C100.' + campo + ': ' + exibirCampo(campo, get(doc, campo)) + ' → ' + exibirCampo(campo, valor));
        }
      }
      grupo.cabecalho = cabCompleto;
      grupo.edicoes.push(...edicoes);
      if (!item) grupo.novos.push(dados);
      if (codPartInformado && codPartInformado !== (doc ? get(doc, 'COD_PART') : cab.COD_PART)) {
        detalhes.push('COD_PART: ' + codPartInformado + ' → ' + (doc ? get(doc, 'COD_PART') : cab.COD_PART));
      }
      if (codItemInformado && codItemInformado !== dados.COD_ITEM) detalhes.push('COD_ITEM: ' + codItemInformado + ' → ' + dados.COD_ITEM);
      const mudou = edicoes.length > 0 || (doc && Object.entries(cab).some(([campo, v]) => mudouCampo(doc, campo, v)));
      const dadosRelatorio = [...Object.entries(cab).map(([c,v]) => 'C100.' + c + '=' + exibirCampo(c, v)),
        ...Object.entries(dados).map(([c,v]) => 'C170.' + c + '=' + exibirCampo(c, v))].join(' · ');
      return { ...previa, item: numero, cadastros, dados: dadosRelatorio, resultado: item ? (mudou ? 'Alterar item' : 'Sem alterações') : doc ? 'Incluir item' : 'Incluir nota e item',
        detalhe: detalhes.join(' · ') || (item ? 'Os campos enviados já estão iguais.' : 'Sequencial de item ' + numero + '.') };
    } catch (erro) {
      const grupo = grupoPorLinha.get(origem.linha);
      if (grupo) gruposRecusados.set(grupo, (erro as Error).message);
      return { ...previa, resultado: 'Pendência', detalhe: (erro as Error).message, erro: true };
    }
  });

  const numerosNovos = new Map<string, Grupo>();
  const chavesNovas = new Map<string, Grupo>();
  for (const grupo of grupos.values()) {
    if (grupo.doc || (!grupo.novos.length && !grupo.semItens)) continue;
    try {
      if (!grupo.semItens) exigirCampos('C100', grupo.cabecalho);
      const { CHV_NFE, COD_MOD } = grupo.cabecalho;
      if (COD_MOD === '55' && grupo.cabecalho.COD_SIT !== '05' && !CHV_NFE) throw new Error('NF-e (modelo 55) exige chave de acesso.');
      if (CHV_NFE && !chaveValida(CHV_NFE)) throw new Error('A chave de acesso da nova nota tem dígito verificador inválido.');
      const prefixo = JSON.stringify([grupo.e.id, grupo.cnpj]);
      const campo = (c: string) => grupo.cabecalho[c] ?? '';
      const numeroSimples = prefixo + 'sem-participante:' + numeroSemParticipante(campo);
      const especial = grupos.get(numeroSimples);
      if (especial && especial !== grupo) {
        gruposRecusados.set(especial, 'O mesmo documento consta na planilha com e sem itens.');
        throw new Error('O mesmo documento consta na planilha com e sem itens.');
      }
      const chaveNova = prefixo + (CHV_NFE ?? '');
      const mesmaChave = CHV_NFE ? chavesNovas.get(chaveNova) : undefined;
      if (mesmaChave) {
        gruposRecusados.set(mesmaChave, 'A mesma chave de acesso identifica mais de uma nota.');
        throw new Error('A mesma chave de acesso identifica mais de uma nota.');
      }
      if (CHV_NFE) chavesNovas.set(chaveNova, grupo);
      const identidade = prefixo + 'numero:' + numeroNota(campo);
      const outra = numerosNovos.get(identidade);
      if (outra) gruposRecusados.set(outra, 'Há outra nota com os mesmos dados de identificação.');
      if (outra || docs.has(identidade)) {
        throw new Error('Há outra nota com os mesmos dados de identificação. Confira as chaves antes de prosseguir.');
      }
      numerosNovos.set(identidade, grupo);
      if (!grupo.e.raiz.filhos.some((r) => r.reg === 'C001')) throw new Error('A escrituração não tem o Bloco C.');
    } catch (erro) {
      gruposRecusados.set(grupo, (erro as Error).message);
    }
  }
  for (const linha of linhas) {
    const grupo = grupoPorLinha.get(linha.linha);
    if (!grupo || linha.erro) continue;
    const erro = gruposRecusados.get(grupo) ?? (grupo.doc && docsEmConflito.has(grupo.doc) ? 'A planilha contém uma situação sem itens conflitante para esta nota.' : undefined);
    if (erro) Object.assign(linha, { resultado: 'Pendência', detalhe: erro, erro: true });
    else if (linha.normalizarNotaSemItens || linha.resultado === 'Incluir nota sem itens') {
      if (linha.normalizarNotaSemItens && grupo.doc) linha.detalhe = 'Situação ' + get(grupo.doc, 'COD_SIT') + ' → '
        + grupo.cabecalho.COD_SIT + '. Remover ' + grupo.doc.filhos.length + ' registro(s) filho(s) e limpar campos não permitidos.';
      if (grupo.linhasComItens) linha.detalhe += ' Descartar dados de item em ' + grupo.linhasComItens + ' linha(s) do Excel.';
    }
  }
  const gruposAptos = [...grupos.values()].filter((g) => !gruposRecusados.has(g) && (g.doc ? !docsEmConflito.has(g.doc) && (!g.semItens || g.converter) : g.novos.length || g.semItens));
  const pendencias = linhas.filter((l) => l.erro).length;
  const notasNovas = gruposAptos.filter((g) => !g.doc).length;
  return {
    linhas, pendencias, notasNovas,
    aplicar: (somenteAptas = false, confirmarConversao = false) => executar('Importar planilha própria de notas e itens', () => {
      if (!confirmarConversao && gruposAptos.some((g) => g.converter)) throw new Error('Confirme as alterações de situação antes de importar.');
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, cnpj, doc, cabecalho, edicoes, novos, semItens } of gruposAptos) {
        const nota = doc ?? novoRegistro('C100', {});
        if (!doc) {
          nota.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'C001', 'C010', cnpj), nota);
        }
        if (semItens && doc) {
          for (const filho of [...nota.filhos]) remover(e, filho);
          for (const { nome } of leiaute.registros.C100.campos.slice(1)) alterar(e, nota, nome, cabecalho[nome] ?? '');
          for (const { nome } of leiaute.registros.C100.campos.slice(1)) {
            if (!cabecalho[nome]) ajustarResiduoPorEdicao(e, nota, nome, 0);
          }
          continue;
        }
        aplicarPlano(edicoes);
        for (const dados of novos) {
          const item = novoRegistro('C170', dados);
          item.origemInclusao = 'excel';
          inserir(e, nota, item);
        }
        aplicarPlano(Object.entries(cabecalho).filter(([campo, valor]) => mudouCampo(nota, campo, valor))
          .map(([campo, valor]) => ({ e, r: nota, campo, valor })));
      }
    }),
  };
}
