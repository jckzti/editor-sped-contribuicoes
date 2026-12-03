import type {
  CreditoImport, DocumentoImport, ImobilizadoAquisicaoImport, ImobilizadoDepreciacaoImport,
  ItemServicoImport, OutraOperacaoImport, ParticipanteImport, ServicoImport,
} from '../core/importacao.tipos';
import type { Valores } from './inclusaoManual';

export const FORMAS_INCLUSAO = {
  servico: { titulo: 'Nota fiscal de serviço (A100/A170)', participante: true, conta: false, conjunto: 'Item de serviço (A170)' },
  frete: { titulo: 'Aquisição de frete (D100/D101/D105)', participante: true, conta: true, conjunto: 'Detalhamento de PIS e Cofins (D101/D105)' },
  energia: { titulo: 'Energia, água ou gás (C500/C501/C505)', participante: true, conta: false, conjunto: 'Detalhamento de PIS e Cofins (C501/C505)' },
  f100: { titulo: 'Outra operação (F100)', participante: true, conta: true, conjunto: '' },
  f120: { titulo: 'Depreciação ou amortização (F120)', participante: false, conta: true, conjunto: '' },
  f130: { titulo: 'Aquisição de imobilizado (F130)', participante: false, conta: true, conjunto: '' },
} as const;
export type FormaInclusao = keyof typeof FORMAS_INCLUSAO;
export type CampoInclusao = [id: string, rotulo: string, tipo?: string | readonly (readonly [string, string])[]];

export function formaEspecial(modo: string): modo is FormaInclusao {
  return Object.hasOwn(FORMAS_INCLUSAO, modo);
}

const emissao = [['propria', 'Própria'], ['terceiros', 'Terceiros']] as const;
const origem = [['0', 'Mercado interno'], ['1', 'Importação']] as const;
const pagamento = [['0', 'À vista'], ['1', 'A prazo'], ['9', 'Sem pagamento']] as const;
const bem = [
  ['01', 'Edificações em imóveis próprios'], ['02', 'Edificações em imóveis de terceiros'],
  ['03', 'Instalações'], ['04', 'Máquinas'], ['05', 'Equipamentos'], ['06', 'Veículos'], ['99', 'Outros'],
] as const;
const utilizacao = [['1', 'Produção'], ['2', 'Prestação de serviços'], ['3', 'Locação'], ['9', 'Outros']] as const;
const tributosCampos = (imobilizado = false): CampoInclusao[] => ['PIS', 'COFINS'].flatMap((t): CampoInclusao[] => [
  [t + 'Cst', 'CST ' + t], [t + 'Aliquota', 'Alíquota ' + t],
  ...(imobilizado ? [] : [[t + 'Base', 'Base ' + t], [t + 'Valor', 'Valor ' + t]] as CampoInclusao[]),
]);
const identificacao: CampoInclusao[] = [
  ['numero', 'Número'], ['serie', 'Série'], ['subserie', 'Subsérie'], ['chave', 'Chave ou código de verificação'],
  ['dataDocumento', 'Data do documento', 'date'],
];
const valorDoc: CampoInclusao = ['valorDocumento', 'Valor do documento'];
const imob: CampoInclusao[] = [
  ['identificacaoBem', 'Identificação do bem', bem], ['utilizacao', 'Utilização', utilizacao],
  ['indOrigCred', 'Origem do crédito', origem], ['parcelaSemCredito', 'Parcela sem direito a crédito'],
  ['centroCusto', 'Centro de custo'], ['descricao', 'Descrição do bem'], ...tributosCampos(true),
];

export const camposForma: Record<FormaInclusao, CampoInclusao[]> = {
  servico: [
    ['operacao', 'Operação', [['contratado', 'Serviço contratado'], ['prestado', 'Serviço prestado']]],
    ['emissao', 'Emissão', emissao], ['situacao', 'Situação', [['00', 'Regular'], ['02', 'Cancelada']]],
    ...identificacao, ['dataExecucao', 'Data de execução', 'date'], ['indPagamento', 'Pagamento', pagamento],
    valorDoc, ['valorDesconto', 'Desconto do documento'], ['pisRetido', 'PIS retido'],
    ['cofinsRetida', 'Cofins retida'], ['valorIss', 'ISS'],
  ],
  frete: [
    ['emissao', 'Emissão', emissao], ['modelo', 'Modelo (padrão 57)'], ['situacao', 'Situação (padrão 00)'],
    ...identificacao, ['dataEntradaSaida', 'Data de aquisição', 'date'], valorDoc,
    ['valorDesconto', 'Desconto'], ['valorServico', 'Valor do serviço'], ['natFrete', 'Natureza do frete (0–5 ou 9)'],
    ['indFrete', 'Tipo do frete'], ['baseIcms', 'Base ICMS'], ['valorIcms', 'Valor ICMS'], ['icmsNaoTributado', 'Valor não tributado pelo ICMS'],
  ],
  energia: [
    ['modelo', 'Modelo (06, 28, 29, 55 ou 66)'], ['situacao', 'Situação (padrão 00)'],
    ...identificacao, ['dataEntrada', 'Data de entrada', 'date'], valorDoc, ['valorIcms', 'ICMS'],
  ],
  f100: [
    ['indOper', 'Operação', [['0', 'Entrada com crédito'], ['1', 'Receita tributada'], ['2', 'Receita não tributada']]],
    ['data', 'Data da operação', 'date'], ['valor', 'Valor da operação'], ['natBcCred', 'Código da base do crédito'],
    ['indOrigCred', 'Origem do crédito', origem], ['centroCusto', 'Centro de custo'], ['descricao', 'Descrição da operação'], ...tributosCampos(),
  ],
  f120: [
    ...imob, ['natBcCred', 'Natureza da base', [['09', 'Depreciação'], ['11', 'Amortização']]],
    ['valorEncargo', 'Encargo do mês'],
  ],
  f130: [
    ...imob, ['mesAquisicao', 'Mês de aquisição', 'month'], ['valorAquisicao', 'Valor de aquisição'],
    ['parcelas', 'Apropriação', [['1', 'Integral'], ['2', '12 meses'], ['3', '24 meses'], ['4', '48 meses'], ['5', '6 meses'], ['9', 'Outra periodicidade']]],
    ['baseMes', 'Base do mês (outra periodicidade)'],
  ],
};

export const camposServico: CampoInclusao[] = [
  ['descricaoComplementar', 'Descrição complementar'], ['valorItem', 'Valor do item'], ['valorDesconto', 'Desconto'],
  ['natBcCred', 'Código da base do crédito'], ['indOrigCred', 'Origem do crédito', origem],
  ['centroCusto', 'Centro de custo'], ...tributosCampos(),
];
export const camposCredito: CampoInclusao[] = [
  ['valorItem', 'Valor da parcela'], ['cst', 'CST de PIS e Cofins'], ['natBcCred', 'Código da base do crédito'],
  ['base', 'Base do crédito'], ['aliquotaPis', 'Alíquota PIS'], ['aliquotaCofins', 'Alíquota Cofins'],
];

function texto(v: Valores, chave: string): string | undefined {
  return v[chave]?.trim() || undefined;
}
function tributo(v: Valores, t: 'PIS' | 'COFINS', imobilizado = false) {
  return { cst: texto(v, t + 'Cst') ?? '', aliquota: texto(v, t + 'Aliquota'),
    base: imobilizado ? undefined : texto(v, t + 'Base'), valor: imobilizado ? undefined : texto(v, t + 'Valor') };
}

export interface ComplementoInclusao {
  valores: Valores;
  contaContabil?: string;
  produto?: { codigo: string; descricao: string; unidade?: string; codigoServico?: string };
}

export function montarForma(
  modo: FormaInclusao, valores: Valores, periodo: string, complementos: ComplementoInclusao[],
  participante?: ParticipanteImport, contaContabil?: string, codItem?: string,
): DocumentoImport {
  if ([...Object.values(valores), ...complementos.flatMap((l) => Object.values(l.valores))].some((v) => /[|\r\n]/.test(v))) {
    throw new Error('Os campos não podem conter barras verticais nem quebras de linha.');
  }
  const v = (chave: string) => texto(valores, chave);
  const obrigatorio = (chave: string) => v(chave) ?? '';
  const emissao = v('emissao') === 'propria' ? 'propria' as const : 'terceiros' as const;
  const identificacao = { periodo, numero: obrigatorio('numero'), serie: v('serie'), subserie: v('subserie'), chave: v('chave'), dataDocumento: obrigatorio('dataDocumento') };
  if (modo === 'servico') {
    const comum = { ...identificacao, tipo: 'servico' as const, operacao: v('operacao') === 'prestado' ? 'prestado' as const : 'contratado' as const,
      emissao, participante, dataExecucao: v('dataExecucao'), indPagamento: v('indPagamento') as ServicoImport['indPagamento'],
      valorDocumento: v('valorDocumento'), valorDesconto: v('valorDesconto'), pisRetido: v('pisRetido'), cofinsRetida: v('cofinsRetida'), valorIss: v('valorIss') };
    if (v('situacao') === '02') return { ...comum, situacao: '02' };
    const itens = complementos.map(({ valores: item, produto, contaContabil }): ItemServicoImport => {
      if (!produto?.codigo) throw new Error('Selecione ou cadastre o produto ou serviço de cada item.');
      return { ...produto, valorItem: texto(item, 'valorItem') ?? '', valorDesconto: texto(item, 'valorDesconto'),
        descricaoComplementar: texto(item, 'descricaoComplementar'), natBcCred: texto(item, 'natBcCred'),
        indOrigCred: texto(item, 'indOrigCred') as ItemServicoImport['indOrigCred'], contaContabil, centroCusto: texto(item, 'centroCusto'),
        pis: tributo(item, 'PIS'), cofins: tributo(item, 'COFINS') };
    });
    return { ...comum, situacao: '00', itens };
  }
  if (modo === 'frete' || modo === 'energia') {
    if (!participante) throw new Error('Selecione ou cadastre o participante.');
    const creditos = complementos.map(({ valores: c, contaContabil }): CreditoImport => ({
      cst: texto(c, 'cst') ?? '', natBcCred: texto(c, 'natBcCred') ?? '', valorItem: texto(c, 'valorItem') ?? '',
      base: texto(c, 'base'), aliquotaPis: texto(c, 'aliquotaPis'), aliquotaCofins: texto(c, 'aliquotaCofins'), contaContabil,
    }));
    const comum = { ...identificacao, participante, modelo: v('modelo'), situacao: v('situacao'), valorDocumento: obrigatorio('valorDocumento'), creditos };
    return modo === 'energia'
      ? { ...comum, tipo: 'energia', dataEntrada: obrigatorio('dataEntrada'), valorIcms: v('valorIcms') }
      : { ...comum, tipo: 'frete', operacao: 'entrada', emissao, dataEntradaSaida: v('dataEntradaSaida'), contaContabil,
        valorDesconto: v('valorDesconto'), valorServico: v('valorServico'), natFrete: obrigatorio('natFrete'), indFrete: v('indFrete'),
        icms: { base: v('baseIcms'), valor: v('valorIcms'), naoTributado: v('icmsNaoTributado') } };
  }
  const comum = { periodo, contaContabil, centroCusto: v('centroCusto'), descricao: v('descricao'), indOrigCred: v('indOrigCred') as ImobilizadoAquisicaoImport['indOrigCred'] };
  if (modo === 'f100') return { ...comum, tipo: 'f100', participante, codItem, indOper: obrigatorio('indOper') as OutraOperacaoImport['indOper'],
    data: obrigatorio('data'), valor: obrigatorio('valor'), natBcCred: v('natBcCred'), pis: tributo(valores, 'PIS'), cofins: tributo(valores, 'COFINS') };
  const base = { ...comum, tipo: 'imobilizado' as const, identificacaoBem: obrigatorio('identificacaoBem'),
    utilizacao: obrigatorio('utilizacao') as ImobilizadoAquisicaoImport['utilizacao'], parcelaSemCredito: v('parcelaSemCredito'),
    pis: tributo(valores, 'PIS', true), cofins: tributo(valores, 'COFINS', true) };
  return modo === 'f120'
    ? { ...base, modalidade: 'depreciacao', natBcCred: v('natBcCred') as ImobilizadoDepreciacaoImport['natBcCred'], valorEncargo: obrigatorio('valorEncargo') }
    : { ...base, modalidade: 'aquisicao', mesAquisicao: v('mesAquisicao'), valorAquisicao: obrigatorio('valorAquisicao'),
      parcelas: obrigatorio('parcelas') as ImobilizadoAquisicaoImport['parcelas'], baseMes: v('baseMes') };
}
