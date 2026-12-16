import { normalizarCampo } from '../core/edicao';
import { get, type Escrituracao } from '../core/modelo';
import { alterar, registrarAcao } from '../core/mutacao';
import { executar } from '../core/operacao';
import { cnpjValido, spedParaIso, UF_POR_CODIGO } from '../core/util';

export const GRUPOS_0000 = [
  { titulo: 'Identificação da empresa', campos: [
    ['NOME', 'Nome empresarial'], ['CNPJ', 'CNPJ'], ['UF', 'UF'], ['COD_MUN', 'Município (IBGE)'], ['SUFRAMA', 'Inscrição Suframa'],
  ] },
  { titulo: 'Escrituração', campos: [
    ['COD_VER', 'Versão do leiaute'], ['TIPO_ESCRIT', 'Tipo de escrituração'], ['IND_SIT_ESP', 'Situação especial'],
    ['NUM_REC_ANTERIOR', 'Recibo anterior'], ['DT_INI', 'Data inicial'], ['DT_FIN', 'Data final'],
  ] },
  { titulo: 'Classificação', campos: [
    ['IND_NAT_PJ', 'Natureza da pessoa jurídica'], ['IND_ATIV', 'Indicador de atividade'],
  ] },
] as const;

export const CAMPOS_0000 = GRUPOS_0000.flatMap(({ campos }) => [...campos]);
export type Campo0000 = typeof CAMPOS_0000[number][0];
type Mudanca = { campo: Campo0000; rotulo: string; anterior: string; valor: string };

export function prepararRegistro0000(e: Escrituracao, dados: Partial<Record<Campo0000, string>>) {
  const mudancas: Mudanca[] = [];
  for (const [campo, rotulo] of CAMPOS_0000) {
    const anterior = get(e.raiz, campo);
    let entrada = dados[campo]?.trim();
    if (entrada === undefined || entrada === anterior) continue;
    if (campo === 'CNPJ') entrada = entrada.replace(/[.\/\s-]/g, '');
    if (campo === 'UF') entrada = entrada.toUpperCase();
    const n = normalizarCampo('0000', campo, entrada);
    if ('erro' in n) throw new Error(rotulo + ' · ' + n.erro);
    if (n.valor === anterior) continue;
    if (campo === 'CNPJ' && !cnpjValido(n.valor)) throw new Error('Informe um CNPJ válido.');
    if (campo === 'UF' && !Object.values(UF_POR_CODIGO).includes(n.valor)) throw new Error('Informe uma UF válida.');
    mudancas.push({ campo, rotulo, anterior, valor: n.valor });
  }
  if (mudancas.some(({ campo }) => campo === 'DT_INI' || campo === 'DT_FIN')) {
    const ler = (campo: Campo0000) => mudancas.find((m) => m.campo === campo)?.valor ?? get(e.raiz, campo);
    if (spedParaIso(ler('DT_INI')) > spedParaIso(ler('DT_FIN'))) throw new Error('A data inicial deve ser igual ou anterior à data final.');
  }
  return mudancas;
}

export function gravarRegistro0000(e: Escrituracao, mudancas: Mudanca[]) {
  if (!mudancas.length) return false;
  if (mudancas.some(({ campo, anterior }) => get(e.raiz, campo) !== anterior)) {
    throw new Error('A escrituração mudou. Revise os campos novamente.');
  }
  const antes = { nome: e.nome, cnpj: e.cnpj, dtIni: e.dtIni, dtFim: e.dtFim, periodo: e.periodo };
  executar('Editar Registro 0000', () => {
    for (const { campo, valor } of mudancas) alterar(e, e.raiz, campo, valor);
    const dtIni = get(e.raiz, 'DT_INI');
    const depois = {
      nome: get(e.raiz, 'NOME'), cnpj: get(e.raiz, 'CNPJ'), dtIni,
      dtFim: get(e.raiz, 'DT_FIN'), periodo: dtIni.slice(4) + dtIni.slice(2, 4),
    };
    if (Object.entries(depois).some(([campo, valor]) => antes[campo as keyof typeof antes] !== valor)) {
      registrarAcao(e, () => { Object.assign(e, depois); }, () => { Object.assign(e, antes); });
    }
  });
  return true;
}
