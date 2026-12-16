import { normalizarCampo } from '../core/edicao';
import { get, listar, type Escrituracao, type Registro } from '../core/modelo';
import { alterar } from '../core/mutacao';
import { executar } from '../core/operacao';
import { cnpjValido, cpfValido } from '../core/util';

export const GRUPOS_0100 = [
  { titulo: 'Identificação', campos: [
    ['NOME', 'Nome do contabilista'], ['CPF', 'CPF'], ['CRC', 'CRC'], ['CNPJ', 'CNPJ do escritório'],
  ] },
  { titulo: 'Endereço', campos: [
    ['CEP', 'CEP'], ['END', 'Logradouro'], ['NUM', 'Número'], ['COMPL', 'Complemento'],
    ['BAIRRO', 'Bairro'], ['COD_MUN', 'Município (IBGE)'],
  ] },
  { titulo: 'Contato', campos: [
    ['FONE', 'Telefone'], ['FAX', 'Fax'], ['EMAIL', 'E-mail'],
  ] },
] as const;

const CAMPOS = GRUPOS_0100.flatMap(({ campos }) => [...campos]);
export type Campo0100 = typeof CAMPOS[number][0];
type Mudanca = { campo: Campo0100; rotulo: string; anterior: string; valor: string };

export function prepararRegistro0100(registro: Registro, dados: Partial<Record<Campo0100, string>>) {
  const mudancas: Mudanca[] = [];
  for (const [campo, rotulo] of CAMPOS) {
    const anterior = get(registro, campo);
    let entrada = dados[campo]?.trim();
    if (entrada === undefined || entrada === anterior) continue;
    if (['CPF', 'CNPJ', 'CEP'].includes(campo)) entrada = entrada.replace(/[.\/\s-]/g, '');
    if (campo === 'FONE' || campo === 'FAX') entrada = entrada.replace(/[() .\s-]/g, '');
    const n = normalizarCampo('0100', campo, entrada);
    if ('erro' in n) throw new Error(rotulo + ' · ' + n.erro);
    if (n.valor === anterior) continue;
    if (campo === 'CPF' && !cpfValido(n.valor)) throw new Error('Informe um CPF válido.');
    if (campo === 'CNPJ' && n.valor && !cnpjValido(n.valor)) throw new Error('Informe um CNPJ válido para o escritório.');
    mudancas.push({ campo, rotulo, anterior, valor: n.valor });
  }
  return mudancas;
}

export function gravarRegistro0100(e: Escrituracao, registro: Registro, mudancas: Mudanca[]) {
  if (!mudancas.length) return false;
  if (!listar(e, '0100').includes(registro) || mudancas.some(({ campo, anterior }) => get(registro, campo) !== anterior)) {
    throw new Error('A escrituração mudou. Revise os campos novamente.');
  }
  executar('Editar Registro 0100', () => {
    for (const { campo, valor } of mudancas) alterar(e, registro, campo, valor);
  });
  return true;
}
