import { indices } from '../core/cadastros';
import { normalizarCampo } from '../core/edicao';
import { importarPacote } from '../core/importar';
import type { DocumentoImport } from '../core/importacao.tipos';
import { get, leiaute, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar, simular } from '../core/operacao';
import { cnpjValido, cpfValido } from '../core/util';

export type Valores = Record<string, string>;
export type TipoCadastro = '0150' | '0190' | '0200' | '0400' | '0500';
export const codigoCadastro: Record<TipoCadastro, string> = {
  '0150': 'COD_PART', '0190': 'UNID', '0200': 'COD_ITEM', '0400': 'COD_NAT', '0500': 'COD_CTA',
};
export const nomeCadastro: Record<TipoCadastro, string> = {
  '0150': 'Participante', '0190': 'Unidade de medida', '0200': 'Produto ou serviço',
  '0400': 'Natureza da operação', '0500': 'Conta contábil',
};

export function opcoesCadastro(e: Escrituracao, cnpj: string, tipo: TipoCadastro) {
  const mapa = indices(e);
  const cad = mapa.estabs.get(cnpj);
  switch (tipo) {
    case '0150': return cad?.part;
    case '0190': return cad?.unid;
    case '0200': return cad?.item;
    case '0400': return cad?.nat;
    case '0500': return mapa.contas;
  }
}

export interface NovoCadastro {
  tipo: TipoCadastro;
  valores: Valores;
}

export function incluirCadastro(e: Escrituracao, cnpj: string, { tipo, valores }: NovoCadastro): Registro {
  const campos: Valores = {};
  for (const campo of leiaute.registros[tipo].campos.slice(1)) {
    const resultado = normalizarCampo(tipo, campo.nome, valores[campo.nome] ?? '');
    if ('erro' in resultado) throw new Error(resultado.erro);
    campos[campo.nome] = resultado.valor;
  }
  const codigo = campos[codigoCadastro[tipo]];
  if (!codigo) throw new Error('Informe o código do cadastro.');
  if (opcoesCadastro(e, cnpj, tipo)?.has(codigo)) throw new Error(`O código ${codigo} já está cadastrado.`);
  if (tipo === '0150' && ((campos.CNPJ && !cnpjValido(campos.CNPJ)) || (campos.CPF && !cpfValido(campos.CPF)) || (campos.CNPJ && campos.CPF))) {
    throw new Error('Informe apenas um CNPJ ou CPF válido.');
  }
  if (tipo === '0200' && !opcoesCadastro(e, cnpj, '0190')?.has(campos.UNID_INV)) {
    throw new Error('Selecione ou cadastre a unidade de inventário.');
  }
  const pai = tipo === '0500' ? e.raiz.filhos.find((r) => r.reg === '0001') : indices(e).estabs.get(cnpj)?.r0140;
  if (!pai) throw new Error('Estabelecimento indisponível para cadastro.');
  const registro = novoRegistro(tipo, campos);
  registro.cadastroAvulso = true;
  inserir(e, pai, registro);
  return registro;
}

export function prepararInclusao(
  e: Escrituracao, cnpj: string, novos: NovoCadastro[],
  documento?: DocumentoImport, selecao?: { nota?: Registro; codigoParticipante?: string },
) {
  const aplicar = () => {
    for (const cadastro of novos) incluirCadastro(e, cnpj, cadastro);
    if (!documento) return [];
    const resultado = importarPacote([e], {
      formato: 'sped-contrib-import', versao: 1, cnpj, origem: 'Inclusão manual', documentos: [documento],
    }, selecao);
    if (resultado.ignorados.length) throw new Error(resultado.ignorados.map((d) => d.motivo).join('\n'));
    if (resultado.incluidos !== 1) throw new Error('O documento não pôde ser incluído.');
    return resultado.avisos.map((a) => a.mensagem);
  };
  return { avisos: simular(aplicar), confirmar: () => executar('Inclusão manual', aplicar) };
}

export function participanteDoCadastro(r: Registro | Valores) {
  const valor = (campo: string) => 'reg' in r && Array.isArray(r.campos) ? get(r as Registro, campo) : (r as Valores)[campo]?.trim() ?? '';
  return {
    cnpjCpf: valor('CNPJ') || valor('CPF'), nome: valor('NOME'), codPais: valor('COD_PAIS'),
    codMunicipio: valor('COD_MUN'), ie: valor('IE'),
  };
}
