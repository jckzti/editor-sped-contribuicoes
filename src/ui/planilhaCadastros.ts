import { aplicarPlano } from '../core/edicao';
import { coluna } from '../core/linhas';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar } from '../core/operacao';
import { cnpjValido, cpfValido, periodoIso } from '../core/util';
import { codigoCadastro } from './inclusaoManual';
import municipiosIbge from './municipiosIbge.json';
import paisesBacen from './paisesBacen.json';
import { ACOES_PLANILHA, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia } from './planilhaPropria';
import { sugerirMapaPorCampos } from './planilhaServicos';

export type CadastroPlanilha = '0150' | '0200';
const TIPOS = { '0150': 'participante', '0200': 'produto' } as const;
const DESCRICOES = { '0150': 'NOME', '0200': 'DESCR_ITEM' } as const;
const ROTULOS = { '0150': 'participante', '0200': 'item' } as const;
const municipios = new Set(municipiosIbge.municipios.map(([codigo]) => codigo));

export function camposPlanilhaCadastro(reg: CadastroPlanilha) {
  return [
    { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
    ...leiaute.registros[reg].campos.slice(1).map(({ nome }) => ({
      id: reg + '.' + nome, nome: reg + ' · ' + (coluna(TIPOS[reg], reg + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
    })),
  ];
}

export function sugerirMapaCadastro(titulos: string[], atual: string[], reg: CadastroPlanilha) {
  return sugerirMapaPorCampos(titulos, atual, camposPlanilhaCadastro(reg), {
    cnpj: ['CNPJ estabelecimento', 'CNPJ Estab', 'Estabelecimento'], periodo: ['Competência', 'Período', 'Data Ini'],
    '0150.COD_PART': ['Código do participante', 'Código participante', 'COD_PART'],
    '0150.NOME': ['Nome', 'Razão social', 'Nome do participante'],
    '0150.CNPJ': ['CNPJ', 'CNPJ participante'], '0150.CPF': ['CPF'],
    '0150.IE': ['Inscrição estadual'], '0150.COD_MUN': ['Código IBGE', 'Código do município'],
    '0150.COD_PAIS': ['Código do país'], '0150.END': ['Endereço', 'Logradouro'],
    '0150.NUM': ['Número'], '0150.COMPL': ['Complemento'],
    '0200.COD_ITEM': ['Código do item', 'Código do produto'],
    '0200.DESCR_ITEM': ['Descrição', 'Descrição do item', 'Descrição do produto'],
    '0200.UNID_INV': ['Unidade de inventário', 'Unidade de medida', 'Unidade'],
    '0200.COD_BARRA': ['Código de barras'], '0200.COD_NCM': ['NCM'], '0200.COD_LST': ['Código do serviço'],
    '0200.TIPO_ITEM': ['Tipo de item', 'Tipo do item'], '0200.ALIQ_ICMS': ['Alíquota de ICMS', 'Alíquota ICMS'],
  }, { '0150': 'p', '0200': 'i' });
}

type Destino = { e: Escrituracao; estab: Registro; registros: Map<string, Registro[]>; unidades: Set<string> };
type Mudanca = { e: Escrituracao; estab: Registro; existente?: Registro; campos: Record<string, string>; linha: LinhaPrevia };
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });
const destinoId = (cnpj: string, periodo: string) => JSON.stringify([cnpj, periodo]);

export function prepararPlanilhaCadastro(folha: Folha, mapa: string[], abertas: Escrituracao[], reg: CadastroPlanilha,
  acoes: Partial<Record<number, Acao>> = {}) {
  const campoCodigo = codigoCadastro[reg];
  const colunaCodigo = reg + '.' + campoCodigo;
  const rotulo = ROTULOS[reg];
  const validos = new Set(camposPlanilhaCadastro(reg).map((c) => c.id));
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((c) => !validos.has(c)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const pos = new Map(mapa.map((c, i) => [c, i]));
  if (!['cnpj', 'periodo', colunaCodigo].every((c) => pos.has(c))) throw new Error('Mapeie o CNPJ do estabelecimento, o período e o código do ' + rotulo + '.');
  const destinos = new Map<string, Destino[]>();
  for (const e of abertas) {
    for (const estab of listar(e, '0140')) {
      const chave = destinoId(get(estab, 'CNPJ'), periodoIso(e.periodo));
      const registros = new Map<string, Registro[]>();
      for (const r of filhosDe(estab, reg)) {
        const codigo = get(r, campoCodigo);
        registros.set(codigo, [...registros.get(codigo) ?? [], r]);
      }
      const unidades = new Set(reg === '0200' ? filhosDe(estab, '0190').map((r) => get(r, 'UNID')) : []);
      destinos.set(chave, [...destinos.get(chave) ?? [], { e, estab, registros, unidades }]);
    }
  }
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  const linhas: LinhaPrevia[] = [];
  const mudancas: Mudanca[] = [];
  const vistos = new Map<string, LinhaPrevia>();
  for (const origem of folha.linhas) {
    const ler = (campo: string) => origem.campos[pos.get(campo) ?? -1] ?? '';
    const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
    const periodo = formatoPlanilha('periodo', origem.datas.get(pos.get('periodo') ?? -1) ?? ler('periodo'));
    if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) throw new Error('CNPJ-raiz de outra empresa na linha ' + origem.linha + '.');
    const acao = acoes[origem.linha] ?? (semPrefixo(ler('acao')).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') || 'automatico') as Acao;
    const linha: LinhaPrevia = { cnpj, periodo, acao, linha: origem.linha, registro: reg,
      nota: '', item: semPrefixo(ler(colunaCodigo)), chaveAcesso: '', resultado: 'Sem alterações', detalhe: '' };
    linhas.push(linha);
    try {
      if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Escolha Automático, Alterar ou Incluir.');
      const candidatas = destinos.get(destinoId(cnpj, periodo)) ?? [];
      if (candidatas.length !== 1) throw new Error(candidatas.length
        ? 'Há mais de um estabelecimento ou escrituração para este destino.' : 'Estabelecimento e período não estão em aberto.');
      const [{ e, estab, registros, unidades }] = candidatas;
      const campos = lerCampos(origem, mapa, reg);
      const codigo = campos[campoCodigo];
      if (!codigo) throw new Error('Informe o código do ' + rotulo + '.');
      const id = JSON.stringify([cnpj, periodo, codigo]);
      const repetida = vistos.get(id);
      if (repetida) {
        pendencia(repetida, 'Código repetido na planilha para este estabelecimento e período.');
        throw new Error(repetida.detalhe);
      }
      vistos.set(id, linha);
      const encontrados = registros.get(codigo) ?? [];
      if (encontrados.length > 1) throw new Error('Mais de um ' + rotulo + ' tem este código no estabelecimento e período.');
      const [existente] = encontrados;
      if (acao === 'incluir' && existente) throw new Error('O código já está cadastrado neste estabelecimento e período.');
      if (acao === 'alterar' && !existente) throw new Error('Código não localizado para alteração.');
      if (!existente) exigirCampos(reg, campos);
      const efetivo = (c: string) => campos[c] ?? (existente ? get(existente, c) : '');
      if (reg === '0150') validarParticipante(campos, efetivo, !!existente);
      else {
        if (campos.UNID_INV && !unidades.has(campos.UNID_INV)) throw new Error('Cadastre a unidade ' + campos.UNID_INV + ' no 0190 deste estabelecimento e período.');
        if (campos.COD_NCM && !/^\d{8}$/.test(campos.COD_NCM)) throw new Error('Informe o NCM com oito dígitos.');
        if (campos.COD_LST && !/^\d{4}$/.test(campos.COD_LST)) throw new Error('Informe o código de serviço com quatro dígitos ou no formato XX.XX.');
      }
      linha.nota = efetivo(DESCRICOES[reg]);
      const alterados = existente
        ? Object.fromEntries(Object.entries(campos).filter(([c, v]) => c !== campoCodigo && mudouCampo(existente, c, v)))
        : campos;
      if (existente && !Object.keys(alterados).length) {
        linha.detalhe = 'Campos informados já conferem.';
        continue;
      }
      linha.resultado = (existente ? 'Alterar ' : 'Incluir ') + rotulo;
      linha.detalhe = 'Cadastro apto.';
      linha.dados = Object.entries(campos).map(([c, v]) => reg + '.' + c + '=' + v).join(' · ');
      mudancas.push({ e, estab, existente, campos: alterados, linha });
    } catch (erro) {
      pendencia(linha, (erro as Error).message);
    }
  }
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: 0,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria · ' + reg, () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, estab, existente, campos, linha } of mudancas) {
        if (linha.erro) continue;
        if (existente) aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e, r: existente, campo, valor })));
        else {
          const registro = novoRegistro(reg, campos);
          registro.cadastroAvulso = true;
          registro.origemInclusao = 'excel';
          inserir(e, estab, registro);
        }
      }
    }),
  };
}

function validarParticipante(campos: Record<string, string>, efetivo: (campo: string) => string, existente: boolean) {
  const cpf = efetivo('CPF');
  const doc = efetivo('CNPJ');
  if ((!existente || campos.CNPJ || campos.CPF) && ((doc && cpf) || (doc && !cnpjValido(doc)) || (cpf && !cpfValido(cpf)))) {
    throw new Error('Informe apenas um CNPJ ou CPF válido.');
  }
  if (campos.COD_PAIS && !Object.hasOwn(paisesBacen.paises, campos.COD_PAIS)) throw new Error('Código de país não encontrado na tabela do Banco Central.');
  if (campos.COD_MUN && !municipios.has(campos.COD_MUN)) throw new Error('Código de município não encontrado na tabela do IBGE.');
}
