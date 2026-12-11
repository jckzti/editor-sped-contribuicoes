import { normalizarCampo } from '../core/edicao';
import { get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { normalizarNumero, periodoIso } from '../core/util';

export const CAMPOS_C175 = leiaute.registros.C175.campos.slice(1).map(({ nome }) => nome);

export function notasNfce(escrituracoes: Escrituracao[]) {
  return escrituracoes.flatMap((e) => listar(e, 'C100')
    .filter((nota) => nota.pai?.reg === 'C010' && get(nota, 'COD_MOD') === '65')
    .map((nota) => ({ e, nota, cnpj: get(nota.pai!, 'CNPJ'), periodo: periodoIso(e.periodo), chave: get(nota, 'CHV_NFE') })));
}

export function montarC175(valores: Record<string, string>) {
  const campos: Record<string, string> = {};
  for (const campo of CAMPOS_C175) {
    const resultado = normalizarCampo('C175', campo, valores[campo] ?? '');
    if ('erro' in resultado) throw new Error(resultado.erro);
    campos[campo] = resultado.valor;
  }
  return novoRegistro('C175', campos);
}

export function grupoC175(ler: (campo: string) => string) {
  return [
    ...['CFOP', 'CST_PIS', 'CST_COFINS'].map(ler),
    ...['ALIQ_PIS', 'ALIQ_COFINS', 'ALIQ_PIS_QUANT', 'ALIQ_COFINS_QUANT'].map((c) => Number(normalizarNumero(ler(c)) || 0)),
  ].join('|');
}

export function inserirC175(e: Escrituracao, nota: Registro, registro: Registro) {
  if (nota.reg !== 'C100' || get(nota, 'COD_MOD') !== '65' || nota.pai?.reg !== 'C010') {
    throw new Error('Selecione uma NFC-e (C100, modelo 65) da escrituração em aberto.');
  }
  if (nota.filhos.some((r) => r.reg === 'C170')) {
    throw new Error('A NFC-e já tem itens C170. Revise a escrituração da nota antes de incluir C175.');
  }
  const grupo = (r: Registro) => grupoC175((c) => get(r, c));
  if (nota.filhos.some((r) => r.reg === 'C175' && grupo(r) === grupo(registro))) {
    throw new Error('A NFC-e já tem um C175 com o mesmo CFOP, CST e alíquotas. Edite o registro existente.');
  }
  inserir(e, nota, registro);
}
