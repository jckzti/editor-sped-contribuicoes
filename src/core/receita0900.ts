import { normalizarCampo } from './edicao';
import { deEscala, paraEscala } from './dec';
import { filhosDe, get, listar, type Aviso, type Escrituracao, type Registro } from './modelo';
import { alterar } from './mutacao';
import { SITUACOES_FORA } from './apuracao/util';

export const BLOCOS_0900 = ['A', 'C', 'D', 'F', 'I', '1'] as const;
type Bloco = typeof BLOCOS_0900[number];
export type Valores0900 = Record<Bloco, { total: string; demais: string }>;

const campoTotal = (bloco: Bloco) => 'REC_TOTAL_BLOCO_' + bloco;
const campoDemais = (bloco: Bloco) => 'REC_NRB_BLOCO_' + bloco;
const CST_RECEITA = /^0[1-9]$/;
const CFOP_VENDA = /^(?:[56](?:10[1-6]|109|110|40[1-5])|710[12])$/;

export function lerValores0900(r: Registro): Valores0900 {
  return Object.fromEntries(BLOCOS_0900.map((b) => [b, { total: get(r, campoTotal(b)), demais: get(r, campoDemais(b)) }])) as Valores0900;
}

export function totais0900(valores: Valores0900) {
  return BLOCOS_0900.reduce((s, b) => ({
    total: s.total + paraEscala(valores[b].total, 2),
    demais: s.demais + paraEscala(valores[b].demais, 2),
  }), { total: 0n, demais: 0n });
}

export function prepararValores0900(valores: Valores0900) {
  const campos: Record<string, string> = {};
  const valoresNormalizados = {} as Valores0900;
  for (const b of BLOCOS_0900) {
    const total = normalizarCampo('0900', campoTotal(b), valores[b].total);
    const demais = normalizarCampo('0900', campoDemais(b), valores[b].demais);
    if ('erro' in total) throw new Error('Bloco ' + b + ' · ' + total.erro);
    if ('erro' in demais) throw new Error('Bloco ' + b + ' · ' + demais.erro);
    if (paraEscala(demais.valor, 2) > paraEscala(total.valor, 2)) {
      throw new Error('Bloco ' + b + ': demais receitas superam a receita total.');
    }
    campos[campoTotal(b)] = total.valor;
    campos[campoDemais(b)] = demais.valor;
    valoresNormalizados[b] = { total: total.valor, demais: demais.valor };
  }
  const totais = totais0900(valoresNormalizados);
  campos.REC_TOTAL_PERIODO = deEscala(totais.total, 2);
  campos.REC_TOTAL_NRB_PERIODO = deEscala(totais.demais, 2);
  return campos;
}

const fontesSemClassificacao = [
  ['C185', 'CST_COFINS'], ['C385', 'CST_COFINS'], ['C485', 'CST_COFINS'], ['C495', 'CST_COFINS'],
  ['C605', 'CST_COFINS'], ['C870', 'CST_COFINS'], ['C880', 'CST_COFINS'],
  ['D205', 'CST_COFINS'], ['D300', 'CST_COFINS'], ['D350', 'CST_COFINS'], ['D605', 'CST_COFINS'],
  ['F200', 'CST_COFINS'], ['F500', 'CST_COFINS'], ['F510', 'CST_COFINS'], ['F550', 'CST_COFINS'],
  ['F560', 'CST_COFINS'], ['I100', 'CST_PIS_COFINS'],
] as const;

export function proporAtualizacao0900(e: Escrituracao) {
  const registros = listar(e, '0900');
  if (registros.length !== 1) return { motivo: registros.length ? 'Há mais de um registro 0900.' : 'Nenhum registro 0900 nesta escrituração.' };
  const [r] = registros;
  const pendencias = new Map<Bloco, Set<string>>();
  const pendente = (bloco: Bloco, motivo: string) => {
    const motivos = pendencias.get(bloco) ?? new Set<string>();
    motivos.add(motivo);
    pendencias.set(bloco, motivos);
  };
  const somas: Record<Bloco, bigint> = { A: 0n, C: 0n, D: 0n, F: 0n, I: 0n, '1': 0n };
  const somar = (bloco: 'A' | 'C', item: Registro, campo: string) => {
    const valor = get(item, campo);
    if (!/^\d+(?:,\d{1,2})?$/.test(valor)) pendente(bloco, item.reg + ' com valor inválido');
    else somas[bloco] += paraEscala(valor, 2);
  };
  for (const doc of listar(e, 'A100')) {
    if (get(doc, 'IND_OPER') !== '1' || SITUACOES_FORA.has(get(doc, 'COD_SIT'))) continue;
    const itens = filhosDe(doc, 'A170');
    if (!itens.length || itens.some((r) => !get(r, 'CST_COFINS'))) pendente('A', 'A100 com detalhamento incompleto');
    for (const item of itens) if (CST_RECEITA.test(get(item, 'CST_COFINS'))) somar('A', item, 'VL_ITEM');
  }
  for (const doc of listar(e, 'C100')) {
    if (get(doc, 'IND_OPER') !== '1' || SITUACOES_FORA.has(get(doc, 'COD_SIT'))) continue;
    const consolidado = get(doc, 'COD_MOD') === '55'
      && doc.pai?.reg === 'C010' && get(doc.pai, 'IND_ESCRI') === '1';
    if (consolidado) { pendente('C', 'NF-e escriturada de forma consolidada'); continue; }
    const itens = doc.filhos.filter((r) => r.reg === 'C170' || r.reg === 'C175');
    if (!itens.length || itens.some((r) => !get(r, 'CST_COFINS'))) pendente('C', 'C100 com detalhamento incompleto');
    if (itens.some((r) => r.reg === 'C170') && itens.some((r) => r.reg === 'C175')) {
      pendente('C', 'C100 com C170 e C175 na mesma nota');
      continue;
    }
    for (const item of itens) {
      if (!CST_RECEITA.test(get(item, 'CST_COFINS'))) continue;
      if (!CFOP_VENDA.test(get(item, 'CFOP'))) pendente('C', item.reg + ' com CFOP de classificação incerta');
      else somar('C', item, item.reg === 'C175' ? 'VL_OPR' : 'VL_ITEM');
    }
  }
  for (const [reg, cst] of fontesSemClassificacao) {
    if (listar(e, reg).some((item) => CST_RECEITA.test(get(item, cst)))) pendente(reg[0] as 'C' | 'D' | 'F' | 'I', reg);
  }
  if (listar(e, 'F100').some((item) => /^[12]$/.test(get(item, 'IND_OPER')))) pendente('F', 'receitas do F100');
  if (listar(e, '1800').length) pendente('1', 'receitas do 1800');

  const gravados = lerValores0900(r);
  for (const b of BLOCOS_0900) {
    const { total, demais } = gravados[b];
    if ((demais !== '' && !/^0+(?:,0+)?$/.test(demais)) ||
        (somas[b] === 0n && total !== '' && !/^0+(?:,0+)?$/.test(total))) pendente(b, 'valores gravados sem origem segura');
  }
  const avisos = BLOCOS_0900.flatMap((b) => {
    const motivos = pendencias.get(b);
    return motivos ? ['Bloco ' + b + ' preservado: ' + [...motivos].join(', ') + '.'] : [];
  });
  const valores = Object.fromEntries(BLOCOS_0900.map((b) => [b, pendencias.has(b)
    ? gravados[b] : { total: deEscala(somas[b], 2), demais: gravados[b].demais }])) as Valores0900;
  let campos: Record<string, string>;
  try { campos = prepararValores0900(valores); }
  catch (ex) { return { motivo: (ex as Error).message }; }
  const preservados = new Set([...pendencias.keys()].flatMap((b) => [campoTotal(b), campoDemais(b)]));
  const mudancas = [];
  for (const [campo, valor] of Object.entries(campos)) {
    if (preservados.has(campo)) continue;
    const atual = get(r, campo);
    if (atual === valor || (atual === '' && valor === '0' && campo.startsWith('REC_TOTAL_NRB'))) continue;
    if (/^\d+(?:,\d+)?$/.test(atual) && valor !== '' && paraEscala(atual, 2) === paraEscala(valor, 2)) continue;
    mudancas.push({ campo, anterior: atual, valor });
  }
  return { r, mudancas, avisos, totais: { total: campos.REC_TOTAL_PERIODO, demais: campos.REC_TOTAL_NRB_PERIODO } };
}

export function atualizar0900(e: Escrituracao, avisos: Aviso[]) {
  if (!listar(e, '0900').length) return;
  const proposta = proporAtualizacao0900(e);
  if (!proposta.r || proposta.avisos.length) {
    const motivo = proposta.r ? proposta.avisos.join(' ') : proposta.motivo;
    avisos.push({ nivel: 'alerta', codigo: 'RECEITA_0900_PENDENTE',
      mensagem: 'Registro 0900 preservado. ' + motivo + ' Revise em Cadastros → Composição Receita (0900).' });
    return;
  }
  for (const { campo, valor } of proposta.mudancas) alterar(e, proposta.r, campo, valor);
}
