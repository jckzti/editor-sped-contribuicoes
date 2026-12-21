import { indices } from '../core/cadastros';
import { deEscala, paraEscala } from '../core/dec';
import { aplicarPlano } from '../core/edicao';
import { coluna } from '../core/linhas';
import { estabNoBloco } from '../core/importar';
import { inserir, remover } from '../core/mutacao';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { executar } from '../core/operacao';
import { chaveValida, periodoIso } from '../core/util';
import { CAMPOS_C175, grupoC175, inserirC175, montarC175, notasNfce } from './nfce';
import { ACOES_PLANILHA, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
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

export const CAMPOS_PLANILHA_NFCE_COMPLETA = [
  ...CAMPOS_PLANILHA_NFCE.slice(0, 2),
  ...leiaute.registros.C100.campos.slice(1).map(({ nome }) => ({
    id: 'C100.' + nome, nome: 'C100 · ' + (coluna('nota', 'C100.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
  })),
  ...CAMPOS_PLANILHA_NFCE.filter(({ id }) => id.startsWith('C175.')),
];

export function sugerirMapaNfce(titulos: string[], atual: string[], comC100 = false) {
  return sugerirMapaPorCampos(titulos, atual, comC100 ? CAMPOS_PLANILHA_NFCE_COMPLETA : CAMPOS_PLANILHA_NFCE, {
    cnpj: ['CNPJ', 'CNPJ estabelecimento', 'Estabelecimento'], periodo: ['Período', 'Competência', 'Data Ini'],
    [CHAVE]: ['Chave da NFC-e', 'Chave NFC-e', 'Chave de acesso', 'Chave NF', 'CHV_NFE'],
  }, { C100: 'c', C175: 'i' });
}

type Nota = ReturnType<typeof notasNfce>[number];
type Cabecalho = { nota: Nota; nova: boolean; campos: Record<string, string>; linhas: LinhaPrevia[] };
type GrupoPlanilha = { nota: Nota; existente?: Registro; linhas: LinhaPrevia[]; campos: Record<string, string>; correspondenciaAlterada?: boolean };
const CAMPOS_SOMAVEIS: Record<string, number> = {
  VL_OPR: 2, VL_DESC: 2, VL_BC_PIS: 2, VL_BC_COFINS: 2, VL_PIS: 2, VL_COFINS: 2,
  QUANT_BC_PIS: 3, QUANT_BC_COFINS: 3,
};
const semZeros = (v: string) => v.replace(/^0+(?=\d)/, '');
type Alteracao = { nota: Nota; registro: Registro; existente?: Registro; linha: LinhaPrevia; campos: Record<string, string> };
const chaveNota = (cnpj: string, periodo: string, chave: string) => JSON.stringify([cnpj, periodo, chave]);
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });

export function prepararPlanilhaNfce(folha: Folha, mapa: string[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}, comC100 = false) {
  const validos = new Set((comC100 ? CAMPOS_PLANILHA_NFCE_COMPLETA : CAMPOS_PLANILHA_NFCE).map((c) => c.id));
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((c) => !validos.has(c)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const posicoes = new Map(mapa.map((c, i) => [c, i]));
  if (!['cnpj', 'periodo', CHAVE, 'C175.CFOP', 'C175.CST_COFINS'].every((c) => posicoes.has(c))) {
    throw new Error('Mapeie o CNPJ, o período, a chave da NFC-e, o CFOP e o CST de Cofins.');
  }
  const notas = new Map<string, Nota[]>();
  const cabecalhos = new Map<string, Cabecalho>();
  const destinos = new Map<string, Escrituracao[]>();
  const todasChaves = new Set<string>();
  if (comC100) for (const e of abertas) {
    const periodo = periodoIso(e.periodo);
    for (const cnpj of indices(e).estabs.keys()) {
      const id = chaveNota(cnpj, periodo, '');
      destinos.set(id, [...destinos.get(id) ?? [], e]);
    }
    for (const nota of listar(e, 'C100')) {
      if (nota.pai?.reg === 'C010') todasChaves.add(chaveNota(get(nota.pai, 'CNPJ'), periodo, get(nota, 'CHV_NFE')));
    }
  }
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
  const lidas = new Map<Registro, Map<string, GrupoPlanilha>>();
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
      const idNota = chaveNota(cnpj, periodo, chaveAcesso);
      const candidatas = notas.get(idNota) ?? [];
      if (candidatas.length > 1) throw new Error('Mais de um C100 corresponde à chave neste estabelecimento e período.');
      let nota = candidatas[0];
      if (comC100) {
        const destino = destinos.get(chaveNota(cnpj, periodo, '')) ?? [];
        if (destino.length !== 1) throw new Error('Informe um estabelecimento e período de uma única escrituração em aberto.');
        let cabecalho = cabecalhos.get(idNota);
        if (!cabecalho) {
          if (!nota && todasChaves.has(idNota)) throw new Error('A chave já pertence a um C100 incompatível com NFC-e.');
          nota ??= { e: destino[0], cnpj, periodo, chave: chaveAcesso, nota: novoRegistro('C100', {}) };
          cabecalho = { nota, nova: !candidatas.length, campos: {}, linhas: [] };
          cabecalhos.set(idNota, cabecalho);
        }
        nota = cabecalho.nota;
        cabecalho.linhas.push(linha);
        const dados = lerCampos(origem, mapa, 'C100');
        for (const [campo, valor] of Object.entries(dados)) {
          if (campo in cabecalho.campos && cabecalho.campos[campo] !== valor) throw new Error('Cabeçalhos conflitantes para esta NFC-e no campo ' + campo + '.');
          cabecalho.campos[campo] = valor;
        }
      }
      if (!nota) throw new Error('NFC-e não localizada no C100 deste estabelecimento e período.');
      linha.nota = get(nota.nota, 'NUM_DOC');
      if (['02', '03', '04', '05'].includes(get(nota.nota, 'COD_SIT'))) throw new Error('Esta situação do C100 não recebe detalhamento C175.');
      if (nota.nota.filhos.some((r) => r.reg === 'C170')) throw new Error('A NFC-e já tem itens C170. Revise a escrituração da nota.');
      const campos = lerCampos(origem, mapa, 'C175');
      if (!campos.CFOP || !campos.CST_COFINS) throw new Error('Informe o CFOP e o CST de Cofins para identificar o detalhamento.');
      linha.item = campos.CFOP;
      const grupo = grupoC175((c) => campos[c] ?? '');
      const gruposLidos = lidas.get(nota.nota) ?? new Map<string, GrupoPlanilha>();
      lidas.set(nota.nota, gruposLidos);
      const existentes = porGrupo.get(nota.nota)?.get(grupo) ?? [];
      const [existente] = existentes;
      const agrupado = gruposLidos.get(grupo) ?? { nota, existente, linhas: [], campos: {} };
      gruposLidos.set(grupo, agrupado);
      agrupado.linhas.push(linha);
      if (existentes.length > 1) throw new Error('Mais de um C175 corresponde à combinação informada.');

      const tratamento = tratamentos[linha.linha];
      if (tratamento?.codigos?.['0500']) campos.COD_CTA = tratamento.codigos['0500'];
      if (campos.COD_CTA && !indices(nota.e).contas.has(campos.COD_CTA)) {
        linha.cadastros = [{ registro: '0500', codigo: campos.COD_CTA }];
        if (tratamento?.acao !== 'ignorar') throw new Error('Confira a conta contábil indicada para esta linha.');
      }
      for (const [campo, valor] of Object.entries(campos)) {
        const anterior = agrupado.campos[campo];
        const escala = CAMPOS_SOMAVEIS[campo];
        if (escala !== undefined) agrupado.campos[campo] = deEscala(paraEscala(anterior, escala) + paraEscala(valor, escala), escala);
        else if (campo === 'COD_CTA' || campo === 'INFO_COMPL') {
          if (anterior && anterior !== valor) throw new Error('C175 do mesmo grupo com valores conflitantes no campo ' + campo + '.');
          agrupado.campos[campo] = valor;
        } else agrupado.campos[campo] ??= valor;
      }
    } catch (erro) {
      pendencia(linha, (erro as Error).message);
    }
  }
  // Reserve primeiro as combinações fiscais já encontradas. Um único detalhe antigo
  // e um único grupo novo restantes representam uma alteração da mesma NFC-e.
  // Quando há vários candidatos, não crie registros adicionais por falta de identificação.
  for (const [documento, grupos] of lidas) {
    const existentes = [...(porGrupo.get(documento)?.values() ?? [])].flat();
    const reservados = new Set([...grupos.values()].flatMap((g) => g.existente ? [g.existente] : []));
    const antigos = existentes.filter((r) => !reservados.has(r));
    const semCorrespondencia = [...grupos.values()].filter((g) => !g.existente && !g.linhas.some((l) => l.erro || l.acao === 'incluir'));
    if (antigos.length === 1 && semCorrespondencia.length === 1 && ![...grupos.values()].some((g) => g.linhas.some((l) => l.erro))) {
      semCorrespondencia[0].existente = antigos[0];
      semCorrespondencia[0].correspondenciaAlterada = true;
    } else if (antigos.length && semCorrespondencia.length) {
      for (const grupo of semCorrespondencia) for (const linha of grupo.linhas) {
        pendencia(linha, 'Há C175 existentes sem correspondência nesta NFC-e. Confira os CFOP, CST e alíquotas antes de importar para evitar duplicidade.');
      }
    }
  }

  // Confira a chave fiscal efetiva, inclusive os campos vazios preservados de um C175 existente.
  for (const [documento, grupos] of lidas) {
    const destinos = new Map<string, GrupoPlanilha[]>();
    const aptos = [...grupos.values()].filter((g) => !g.linhas.some((l) => l.erro));
    const existentes = porGrupo.get(documento) ?? new Map<string, Registro[]>();
    for (const grupo of aptos) {
      const chave = grupoC175((c) => grupo.campos[c] ?? (grupo.existente ? get(grupo.existente, c) : ''));
      destinos.set(chave, [...destinos.get(chave) ?? [], grupo]);
    }
    for (const [chave, candidatas] of destinos) {
      if (candidatas.length > 1 || (existentes.get(chave) ?? []).some((r) => r !== candidatas[0].existente)) {
        for (const grupo of candidatas) for (const linha of grupo.linhas) {
          pendencia(linha, 'O detalhamento resultaria em C175 com combinação fiscal duplicada na mesma NFC-e.');
        }
      }
    }
  }

  for (const grupos of lidas.values()) for (const { nota, existente, linhas: linhasGrupo, campos, correspondenciaAlterada } of grupos.values()) {
    const [linha] = linhasGrupo;
    try {
      if (linhasGrupo.some((l) => l.erro)) throw new Error('C175 com outra linha pendente na mesma combinação fiscal.');
      if (linhasGrupo.some((l) => l.acao === 'alterar') && !existente) throw new Error('C175 não localizado para alteração. Confira CFOP, CST e alíquotas.');
      if (linhasGrupo.some((l) => l.acao === 'incluir') && existente) throw new Error('Já existe um C175 com os mesmos CFOP, CST e alíquotas.');
      const registro = existente ?? montarC175(campos);
      const diferencas = existente ? Object.fromEntries(Object.entries(campos).filter(([c, v]) => mudouCampo(existente, c, v))) : campos;
      const consolidado = linhasGrupo.length > 1;
      const mudou = !existente || Object.keys(diferencas).length > 0;
      linha.resultado = mudou ? existente ? 'Alterar item' : 'Incluir item' : 'Sem alterações';
      linha.consolidacaoNfce = (consolidado || !!correspondenciaAlterada) && mudou;
      linha.dados = Object.entries(campos).map(([c, v]) => 'C175.' + c + '=' + v).join(' · ');
      linha.detalhe = consolidado
        ? 'Linhas ' + linhasGrupo.map((l) => l.linha).join(', ') + ' consolidadas em um C175. ' +
          (mudou ? existente ? 'Substituir os valores informados pelos totais da planilha. ' : 'Incluir o total da planilha. ' : 'Os totais já conferem. ') +
          Object.entries(campos).filter(([c]) => CAMPOS_SOMAVEIS[c] !== undefined).map(([c, v]) => c + '=' + v).join(' · ')
        : mudou ? 'C175 apto.' : 'Campos informados já conferem.';
      if (correspondenciaAlterada) linha.detalhe = 'Alterar C175 existente da mesma NFC-e (combinação fiscal diferente). ' + linha.detalhe;
      for (const adicional of linhasGrupo.slice(1)) {
        adicional.detalhe = 'Somada ao C175 da linha ' + linha.linha + '.';
      }
      if (mudou) alteracoes.push({ nota, registro, existente, linha, campos: diferencas });
    } catch (erro) {
      for (const l of linhasGrupo) if (!l.erro) pendencia(l, (erro as Error).message);
    }
  }
  const cabecalhosAptos: Cabecalho[] = [];
  for (const cab of cabecalhos.values()) {
    const { nota, nova, campos, linhas: linhasNota } = cab;
    try {
      if (linhasNota.some((l) => l.erro)) throw new Error('A NFC-e tem outra linha pendente. Confira todos os detalhamentos.');
      if (nova) {
        campos.COD_MOD ??= '65';
        campos.IND_OPER ??= '1';
        campos.IND_EMIT ??= '0';
        campos.SER ??= nota.chave.slice(22, 25);
        campos.NUM_DOC ??= semZeros(nota.chave.slice(25, 34));
        exigirCampos('C100', campos, ['COD_PART']);
        if (!nota.e.raiz.filhos.some((r) => r.reg === 'C001')) throw new Error('A escrituração não tem o Bloco C.');
      }
      const efetivo = (c: string) => campos[c] ?? get(nota.nota, c);
      if (efetivo('COD_MOD') !== '65' || efetivo('IND_OPER') !== '1' || efetivo('IND_EMIT') !== '0') {
        throw new Error('O cabeçalho deve corresponder a uma NFC-e de saída e emissão própria (modelo 65).');
      }
      if (nota.chave.slice(6, 20) !== nota.cnpj ||
          semZeros(efetivo('NUM_DOC')) !== semZeros(nota.chave.slice(25, 34)) ||
          semZeros(efetivo('SER') || '0') !== semZeros(nota.chave.slice(22, 25))) {
        throw new Error('CNPJ do emitente, série ou número do C100 diverge da chave de acesso.');
      }
      if (['02', '03', '04', '05'].includes(efetivo('COD_SIT'))) throw new Error('Esta situação do C100 não recebe detalhamento C175.');
      const participante = campos.COD_PART;
      if (participante && !indices(nota.e).estabs.get(nota.cnpj)?.part.has(participante)) {
        const referencia = linhasNota[0];
        referencia.cadastros = [...referencia.cadastros ?? [], { registro: '0150', codigo: participante }];
        if (tratamentos[referencia.linha]?.acao !== 'ignorar') throw new Error('Confira o participante informado no cabeçalho.');
      }
      if (!nova) cab.campos = Object.fromEntries(Object.entries(campos).filter(([c, v]) => mudouCampo(nota.nota, c, v)));
      for (const l of linhasNota) l.nota = efetivo('NUM_DOC');
      if (nova || Object.keys(cab.campos).length) {
        const referencia = linhasNota[0];
        referencia.cabecalhoNfce = nova ? 'incluir' : 'alterar';
        if (referencia.resultado === 'Sem alterações') referencia.resultado = 'Alterar documento';
        referencia.detalhe = (nova ? 'Incluir C100. ' : 'Alterar C100. ') + referencia.detalhe;
        const dadosC100 = Object.entries(cab.campos).map(([c, v]) => 'C100.' + c + '=' + v).join(' · ');
        referencia.dados = [dadosC100, referencia.dados].filter(Boolean).join(' · ');
      }
      cabecalhosAptos.push(cab);
    } catch (erro) {
      for (const l of linhasNota) if (!l.erro) pendencia(l, (erro as Error).message);
    }
  }
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: cabecalhosAptos.filter((c) => c.nova).length,
    aplicar: (somenteAptas = false, confirmado = false) => executar('Importar planilha própria de NFC-e', () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      if (!confirmado && linhas.some((l) => !l.erro && ((comC100 && l.resultado !== 'Sem alterações') || l.consolidacaoNfce))) {
        throw new Error('Confirme as inclusões e alterações na prévia antes de importar.');
      }
      for (const { nota: { e, cnpj, nota }, nova, campos } of cabecalhosAptos) {
        if (nova) {
          nota.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'C001', 'C010', cnpj), nota);
        }
        aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e, r: nota, campo, valor })));
      }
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

const CAMPOS_CHAVE_EXCLUSAO = ['CFOP', 'CST_PIS', 'CST_COFINS', 'ALIQ_PIS', 'ALIQ_COFINS', 'VL_OPR'] as const;
const MAPA_CHAVE_EXCLUSAO = ['cnpj', 'periodo', CHAVE, ...CAMPOS_CHAVE_EXCLUSAO.map((campo) => 'C175.' + campo)];

export const CAMPOS_EXCLUSAO_NFCE = CAMPOS_PLANILHA_NFCE.filter(({ id }) => id !== 'acao');

export function sugerirMapaExclusaoNfce(titulos: string[], atual: string[]) {
  return sugerirMapaPorCampos(titulos, atual, CAMPOS_EXCLUSAO_NFCE, {
    cnpj: ['CNPJ', 'CNPJ estabelecimento', 'Estabelecimento'], periodo: ['Período', 'Competência'],
    [CHAVE]: ['Chave da NFC-e', 'Chave NFC-e', 'Chave de acesso', 'CHV_NFE'],
    'C175.VL_OPR': ['Valor operação', 'Valor da operação', 'VL_OPR'],
    'C175.VL_DESC': ['Desconto'],
    'C175.VL_BC_PIS': ['Base PIS', 'Base de cálculo PIS'],
    'C175.VL_BC_COFINS': ['Base Cofins', 'Base de cálculo Cofins'],
    'C175.VL_PIS': ['Valor PIS'],
    'C175.VL_COFINS': ['Valor Cofins'],
    'C175.COD_CTA': ['Conta contábil'],
    'C175.ALIQ_PIS': ['Alíquota PIS', 'ALIQ_PIS'],
    'C175.ALIQ_COFINS': ['Alíquota Cofins', 'ALIQ_COFINS'],
  }, { C175: 'i' });
}

/** Exclusão por correspondência exata, sem a aproximação usada nas alterações. */
export function prepararExclusaoPlanilhaNfce(folha: Folha, mapa: string[], abertas: Escrituracao[]) {
  const selecionados = mapa.filter(Boolean);
  if (selecionados.some((id) => !CAMPOS_EXCLUSAO_NFCE.some((c) => c.id === id)) || new Set(selecionados).size !== selecionados.length) {
    throw new Error('Use cada campo do editor uma única vez no mapeamento.');
  }
  const pos = new Map(mapa.map((id, i) => [id, i]));
  if (!MAPA_CHAVE_EXCLUSAO.every((id) => pos.has(id))) {
    throw new Error('Mapeie CNPJ, período, chave da NFC-e, CFOP, CST e alíquota de PIS e Cofins e valor da operação.');
  }
  const notas = new Map<string, Nota[]>();
  for (const nota of notasNfce(abertas)) {
    const id = chaveNota(nota.cnpj, nota.periodo, nota.chave);
    notas.set(id, [...notas.get(id) ?? [], nota]);
  }
  const linhas: LinhaPrevia[] = [];
  const exclusoes: { nota: Nota; reg: Registro; campos: string[]; corresponde: (r: Registro) => boolean }[] = [];
  const reservados = new Set<Registro>();
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  for (const origem of folha.linhas) {
    const ler = (id: string) => origem.campos[pos.get(id) ?? -1] ?? '';
    const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
    const periodo = formatoPlanilha('periodo', origem.datas.get(pos.get('periodo')!) ?? ler('periodo'));
    const chaveAcesso = formatoPlanilha(CHAVE, ler(CHAVE)).replace(/^'/, '');
    if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) throw new Error('CNPJ-raiz de outra empresa na linha ' + origem.linha + '.');
    const linha: LinhaPrevia = { cnpj, periodo, chaveAcesso, linha: origem.linha, registro: 'C175', nota: '', item: '', acao: 'automatico', resultado: 'Pendência', detalhe: '', naoIgnoravel: true };
    linhas.push(linha);
    try {
      if (origem.numeros.has(pos.get(CHAVE)!)) throw new Error('Informe a chave de acesso como texto no Excel.');
      if (!chaveValida(chaveAcesso) || chaveAcesso.slice(20, 22) !== '65') throw new Error('Informe uma chave de acesso válida de NFC-e, modelo 65.');
      const candidatas = notas.get(chaveNota(cnpj, periodo, chaveAcesso)) ?? [];
      if (candidatas.length !== 1) throw new Error('Informe uma única NFC-e existente neste estabelecimento e período.');
      const [nota] = candidatas;
      linha.nota = get(nota.nota, 'NUM_DOC');
      const campos = lerCampos(origem, mapa, 'C175');
      campos.ALIQ_PIS ??= '0';
      campos.ALIQ_COFINS ??= '0';
      if (!CAMPOS_CHAVE_EXCLUSAO.every((campo) => Object.hasOwn(campos, campo))) throw new Error('Preencha CFOP, CST de PIS e Cofins e valor da operação.');
      linha.item = campos.CFOP;
      const corresponde = (r: Registro) => Object.entries(campos).every(([campo, valor]) => {
        if (['CFOP', 'CST_PIS', 'CST_COFINS', 'COD_CTA', 'INFO_COMPL'].includes(campo)) return get(r, campo) === valor;
        const escala = leiaute.registros.C175.campos.find((c) => c.nome === campo)?.dec ?? 0;
        return paraEscala(get(r, campo), escala) === paraEscala(valor, escala);
      });
      const correspondentes = filhosDe(nota.nota, 'C175').filter(corresponde);
      if (correspondentes.length !== 1) throw new Error(correspondentes.length ? 'Mais de um C175 corresponde aos dados. Informe outros campos para identificar um único registro.' : 'Nenhum C175 corresponde exatamente aos dados informados.');
      const [reg] = correspondentes;
      if (reservados.has(reg)) throw new Error('Este C175 já foi indicado em outra linha da planilha.');
      reservados.add(reg);
      linha.resultado = 'Excluir C175';
      linha.dados = CAMPOS_C175.map((campo) => campo + '=' + get(reg, campo)).join(' · ');
      linha.detalhe = periodo + ' · ' + cnpj + ' · Chave ' + chaveAcesso + ' · Excluir C175 existente: ' + ['CFOP', 'CST_PIS', 'ALIQ_PIS', 'CST_COFINS', 'ALIQ_COFINS', 'VL_OPR', 'VL_PIS', 'VL_COFINS'].map((campo) => campo + '=' + get(reg, campo)).join(' · ');
      exclusoes.push({ nota, reg, campos: [...reg.campos], corresponde });
    } catch (erro) {
      pendencia(linha, (erro as Error).message);
    }
  }
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: 0, aplicar: (somenteAptas = false, confirmado = false) => {
    if (!confirmado) throw new Error('Confirme as exclusões na prévia.');
    if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de excluir.');
    if (exclusoes.some(({ nota, reg, campos, corresponde }) => filhosDe(nota.nota, 'C175').filter(corresponde).length !== 1 || reg.pai !== nota.nota || !nota.nota.filhos.includes(reg) || reg.campos.length !== campos.length || reg.campos.some((v, i) => v !== campos[i]) || !listar(nota.e, 'C100').includes(nota.nota))) {
      throw new Error('A escrituração mudou. Gere uma nova prévia antes de excluir.');
    }
    executar('Excluir C175 por planilha própria', () => {
      for (const { nota, reg } of exclusoes) remover(nota.e, reg);
    });
  } };
}