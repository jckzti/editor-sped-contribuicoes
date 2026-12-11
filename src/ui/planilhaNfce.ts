import { indices } from '../core/cadastros';
import { aplicarPlano } from '../core/edicao';
import { coluna } from '../core/linhas';
import { filhosDe, get, type Escrituracao, type Registro } from '../core/modelo';
import { executar } from '../core/operacao';
import { chaveValida } from '../core/util';
import { CAMPOS_C175, grupoC175, inserirC175, montarC175, notasNfce } from './nfce';
import { ACOES_PLANILHA, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia, type TratamentoPendencia } from './planilhaPropria';
import { sugerirMapaPorCampos } from './planilhaServicos';

const CHAVE = 'C100.CHV_NFE';
export const CAMPOS_PLANILHA_NFCE = [
  { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' },
  { id: CHAVE, nome: 'C100 · Chave de acesso da NFC-e [CHV_NFE]' }, { id: 'acao', nome: 'Ação' },
  ...CAMPOS_C175.map((campo) => ({
    id: 'C175.' + campo, nome: 'C175 · ' + (coluna('nfce', 'C175.' + campo)?.rotulo ?? campo) + ' [' + campo + ']',
  })),
];

export function sugerirMapaNfce(titulos: string[], atual: string[]) {
  return sugerirMapaPorCampos(titulos, atual, CAMPOS_PLANILHA_NFCE, {
    cnpj: ['CNPJ', 'CNPJ estabelecimento', 'Estabelecimento'], periodo: ['Período', 'Competência', 'Data Ini'],
    [CHAVE]: ['Chave da NFC-e', 'Chave NFC-e', 'Chave de acesso', 'Chave NF', 'CHV_NFE'],
  }, { C100: 'c', C175: 'i' });
}

type Nota = ReturnType<typeof notasNfce>[number];
type Alteracao = { nota: Nota; registro: Registro; existente?: Registro; linha: LinhaPrevia; campos: Record<string, string> };
const chaveNota = (cnpj: string, periodo: string, chave: string) => JSON.stringify([cnpj, periodo, chave]);
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });

export function prepararPlanilhaNfce(folha: Folha, mapa: string[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}) {
  const validos = new Set(CAMPOS_PLANILHA_NFCE.map((c) => c.id));
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((c) => !validos.has(c)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const posicoes = new Map(mapa.map((c, i) => [c, i]));
  if (!['cnpj', 'periodo', CHAVE, 'C175.CFOP', 'C175.CST_COFINS'].every((c) => posicoes.has(c))) {
    throw new Error('Mapeie o CNPJ, o período, a chave da NFC-e, o CFOP e o CST de Cofins.');
  }
  const notas = new Map<string, Nota[]>();
  const porGrupo = new Map<Registro, Map<string, Registro[]>>();
  for (const nota of notasNfce(abertas)) {
    const id = chaveNota(nota.cnpj, nota.periodo, nota.chave);
    const candidatas = notas.get(id) ?? [];
    candidatas.push(nota);
    notas.set(id, candidatas);
    const grupos = new Map<string, Registro[]>();
    for (const filho of filhosDe(nota.nota, 'C175')) {
      const grupo = grupoC175((c) => get(filho, c));
      const registros = grupos.get(grupo) ?? [];
      registros.push(filho);
      grupos.set(grupo, registros);
    }
    porGrupo.set(nota.nota, grupos);
  }

  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  const linhas: LinhaPrevia[] = [];
  const alteracoes: Alteracao[] = [];
  const lidas = new Map<Registro, Map<string, LinhaPrevia>>();
  for (const origem of folha.linhas) {
    const ler = (campo: string) => origem.campos[posicoes.get(campo) ?? -1] ?? '';
    const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
    const periodo = formatoPlanilha('periodo', origem.datas.get(posicoes.get('periodo') ?? -1) ?? ler('periodo'));
    if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) throw new Error('CNPJ-raiz de outra empresa na linha ' + origem.linha + '.');
    const chaveAcesso = formatoPlanilha(CHAVE, ler(CHAVE));
    const acao = acoes[origem.linha] ?? (semPrefixo(ler('acao')).normalize('NFD').toLowerCase().replace(/\p{M}/gu, '') || 'automatico') as Acao;
    const linha: LinhaPrevia = { cnpj, periodo, chaveAcesso, acao, linha: origem.linha, registro: 'C175', nota: '', item: '',
      resultado: 'Sem alterações', detalhe: '' };
    linhas.push(linha);
    try {
      if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Escolha Automático, Alterar ou Incluir.');
      if (origem.numeros.has(posicoes.get(CHAVE)!)) throw new Error('Informe a chave de acesso como texto no Excel.');
      if (!chaveValida(chaveAcesso) || chaveAcesso.slice(20, 22) !== '65') throw new Error('Informe uma chave de acesso válida de NFC-e, modelo 65.');
      const candidatas = notas.get(chaveNota(cnpj, periodo, chaveAcesso)) ?? [];
      if (candidatas.length !== 1) throw new Error(candidatas.length
        ? 'Mais de um C100 corresponde à chave neste estabelecimento e período.'
        : 'NFC-e não localizada no C100 deste estabelecimento e período.');
      const [nota] = candidatas;
      linha.nota = get(nota.nota, 'NUM_DOC');
      if (['02', '03', '04', '05'].includes(get(nota.nota, 'COD_SIT'))) throw new Error('Esta situação do C100 não recebe detalhamento C175.');
      if (nota.nota.filhos.some((r) => r.reg === 'C170')) throw new Error('A NFC-e já tem itens C170. Revise a escrituração da nota.');
      const campos = lerCampos(origem, mapa, 'C175');
      if (!campos.CFOP || !campos.CST_COFINS) throw new Error('Informe o CFOP e o CST de Cofins para identificar o detalhamento.');
      linha.item = campos.CFOP;
      const grupo = grupoC175((c) => campos[c] ?? '');
      const gruposLidos = lidas.get(nota.nota) ?? new Map<string, LinhaPrevia>();
      lidas.set(nota.nota, gruposLidos);
      const anterior = gruposLidos.get(grupo);
      if (anterior) {
        pendencia(anterior, 'Combinação de CFOP, CST e alíquotas repetida na planilha.');
        throw new Error('Combinação de CFOP, CST e alíquotas repetida na planilha.');
      }
      gruposLidos.set(grupo, linha);
      const existentes = porGrupo.get(nota.nota)?.get(grupo) ?? [];
      if (existentes.length > 1) throw new Error('Mais de um C175 corresponde à combinação informada.');
      const [existente] = existentes;
      if (acao === 'alterar' && !existente) throw new Error('C175 não localizado para alteração. Confira CFOP, CST e alíquotas.');
      if (acao === 'incluir' && existente) throw new Error('Já existe um C175 com os mesmos CFOP, CST e alíquotas.');
      const tratamento = tratamentos[linha.linha];
      if (tratamento?.codigos?.['0500']) campos.COD_CTA = tratamento.codigos['0500'];
      if (campos.COD_CTA && !indices(nota.e).contas.has(campos.COD_CTA)) {
        linha.cadastros = [{ registro: '0500', codigo: campos.COD_CTA }];
        if (tratamento?.acao !== 'ignorar') throw new Error('Confira a conta contábil indicada para esta linha.');
      }
      const registro = existente ?? montarC175(campos);
      const diferencas = existente ? Object.fromEntries(Object.entries(campos).filter(([c, v]) => mudouCampo(existente, c, v))) : campos;
      if (existente && !Object.keys(diferencas).length) {
        linha.detalhe = 'Campos informados já conferem.';
        continue;
      }
      linha.resultado = existente ? 'Alterar item' : 'Incluir item';
      linha.detalhe = 'C175 apto.';
      linha.dados = Object.entries(campos).map(([c, v]) => 'C175.' + c + '=' + v).join(' · ');
      alteracoes.push({ nota, registro, existente, linha, campos: diferencas });
    } catch (erro) {
      pendencia(linha, (erro as Error).message);
    }
  }
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: 0,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria de NFC-e', () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { nota, registro, existente, linha, campos } of alteracoes) {
        if (linha.erro) continue;
        if (existente) aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e: nota.e, r: existente, campo, valor })));
        else {
          registro.origemInclusao = 'excel';
          inserirC175(nota.e, nota.nota, registro);
        }
      }
    }),
  };
}
