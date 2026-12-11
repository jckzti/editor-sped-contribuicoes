import { aplicarPlano } from '../core/edicao';
import { coluna } from '../core/linhas';
import { filhosDe, get, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import { executar } from '../core/operacao';
import { cnpjValido, cpfValido, periodoIso } from '../core/util';
import { incluirCadastro } from './inclusaoManual';
import municipiosIbge from './municipiosIbge.json';
import paisesBacen from './paisesBacen.json';
import { ACOES_PLANILHA, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia } from './planilhaPropria';
import { sugerirMapaPorCampos } from './planilhaServicos';

const REG = '0150';
const CODIGO = '0150.COD_PART';
const municipios = new Set(municipiosIbge.municipios.map(([codigo]) => codigo));
export const CAMPOS_PLANILHA_PARTICIPANTES = [
  { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
  ...leiaute.registros[REG].campos.slice(1).map(({ nome }) => ({
    id: REG + '.' + nome, nome: '0150 · ' + (coluna('participante', REG + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
  })),
];

export function sugerirMapaParticipantes(titulos: string[], atual: string[]) {
  return sugerirMapaPorCampos(titulos, atual, CAMPOS_PLANILHA_PARTICIPANTES, {
    cnpj: ['CNPJ estabelecimento', 'CNPJ Estab', 'Estabelecimento'], periodo: ['Competência', 'Período', 'Data Ini'],
    [CODIGO]: ['Código do participante', 'Código participante', 'COD_PART'],
    '0150.NOME': ['Nome', 'Razão social', 'Nome do participante'],
    '0150.CNPJ': ['CNPJ', 'CNPJ participante'], '0150.CPF': ['CPF'],
    '0150.IE': ['Inscrição estadual'], '0150.COD_MUN': ['Código IBGE', 'Código do município'],
    '0150.COD_PAIS': ['Código do país'], '0150.END': ['Endereço', 'Logradouro'],
    '0150.NUM': ['Número'], '0150.COMPL': ['Complemento'],
  }, { '0150': 'p' });
}

type Destino = { e: Escrituracao; participantes: Map<string, Registro[]> };
type Mudanca = { e: Escrituracao; existente?: Registro; campos: Record<string, string>; linha: LinhaPrevia };
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });
const destinoId = (cnpj: string, periodo: string) => JSON.stringify([cnpj, periodo]);

export function prepararPlanilhaParticipantes(folha: Folha, mapa: string[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}) {
  const validos = new Set(CAMPOS_PLANILHA_PARTICIPANTES.map((c) => c.id));
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((c) => !validos.has(c)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const pos = new Map(mapa.map((c, i) => [c, i]));
  if (!['cnpj', 'periodo', CODIGO].every((c) => pos.has(c))) throw new Error('Mapeie o CNPJ do estabelecimento, o período e o código do participante.');
  const destinos = new Map<string, Destino[]>();
  for (const e of abertas) {
    for (const estab of listar(e, '0140')) {
      const chave = destinoId(get(estab, 'CNPJ'), periodoIso(e.periodo));
      const participantes = new Map<string, Registro[]>();
      for (const r of filhosDe(estab, REG)) {
        const codigo = get(r, 'COD_PART');
        participantes.set(codigo, [...participantes.get(codigo) ?? [], r]);
      }
      destinos.set(chave, [...destinos.get(chave) ?? [], { e, participantes }]);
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
    const linha: LinhaPrevia = { cnpj, periodo, acao, linha: origem.linha, registro: REG,
      nota: '', item: semPrefixo(ler(CODIGO)), chaveAcesso: '', resultado: 'Sem alterações', detalhe: '' };
    linhas.push(linha);
    try {
      if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Escolha Automático, Alterar ou Incluir.');
      const candidatas = destinos.get(destinoId(cnpj, periodo)) ?? [];
      if (candidatas.length !== 1) throw new Error(candidatas.length
        ? 'Há mais de um estabelecimento ou escrituração para este destino.' : 'Estabelecimento e período não estão em aberto.');
      const [{ e, participantes }] = candidatas;
      const campos = lerCampos(origem, mapa, REG);
      const codigo = campos.COD_PART;
      if (!codigo) throw new Error('Informe o código do participante.');
      const id = JSON.stringify([cnpj, periodo, codigo]);
      const repetida = vistos.get(id);
      if (repetida) {
        pendencia(repetida, 'Código repetido na planilha para este estabelecimento e período.');
        throw new Error(repetida.detalhe);
      }
      vistos.set(id, linha);
      const encontrados = participantes.get(codigo) ?? [];
      if (encontrados.length > 1) throw new Error('Mais de um participante tem este código no estabelecimento e período.');
      const [existente] = encontrados;
      if (acao === 'incluir' && existente) throw new Error('O código já está cadastrado neste estabelecimento e período.');
      if (acao === 'alterar' && !existente) throw new Error('Participante não localizado para alteração.');
      if (!existente) exigirCampos(REG, campos);
      const efetivo = (c: string) => campos[c] ?? (existente ? get(existente, c) : '');
      const cpf = efetivo('CPF');
      const doc = efetivo('CNPJ');
      if ((!existente || campos.CNPJ || campos.CPF) && ((doc && cpf) || (doc && !cnpjValido(doc)) || (cpf && !cpfValido(cpf)))) {
        throw new Error('Informe apenas um CNPJ ou CPF válido.');
      }
      if (campos.COD_PAIS && !Object.hasOwn(paisesBacen.paises, campos.COD_PAIS)) throw new Error('Código de país não encontrado na tabela do Banco Central.');
      if (campos.COD_MUN && !municipios.has(campos.COD_MUN)) throw new Error('Código de município não encontrado na tabela do IBGE.');
      linha.nota = efetivo('NOME');
      const alterados = existente
        ? Object.fromEntries(Object.entries(campos).filter(([c, v]) => c !== 'COD_PART' && mudouCampo(existente, c, v)))
        : campos;
      if (existente && !Object.keys(alterados).length) {
        linha.detalhe = 'Campos informados já conferem.';
        continue;
      }
      linha.resultado = existente ? 'Alterar participante' : 'Incluir participante';
      linha.detalhe = 'Participante apto.';
      linha.dados = Object.entries(campos).map(([c, v]) => REG + '.' + c + '=' + v).join(' · ');
      mudancas.push({ e, existente, campos: alterados, linha });
    } catch (erro) {
      pendencia(linha, (erro as Error).message);
    }
  }
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: 0,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria de participantes', () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, existente, campos, linha } of mudancas) {
        if (linha.erro) continue;
        if (existente) aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e, r: existente, campo, valor })));
        else incluirCadastro(e, linha.cnpj, { tipo: REG, valores: campos, avulso: true }).origemInclusao = 'excel';
      }
    }),
  };
}
