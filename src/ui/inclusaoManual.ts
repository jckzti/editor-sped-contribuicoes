import { indices } from '../core/cadastros';
import { normalizarCampo } from '../core/edicao';
import { importarPacote } from '../core/importar';
import type { DocumentoImport } from '../core/importacao.tipos';
import { get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar, simular } from '../core/operacao';
import { centavos, fmtCentavos, mulAliq } from '../core/dec';
import { casasDecimais, cnpjValido, cpfValido, normalizarNumero, periodoIso } from '../core/util';

export type Valores = Record<string, string>;

export type CamposCalculoTributo = { base: string; aliquota: string; valor: string };
export const CALCULO_TRIBUTO: CamposCalculoTributo[] = [{ base: 'base', aliquota: 'aliquota', valor: 'valor' }];

export function alterarCampoInclusao(valores: Valores, campo: string, texto: string, calculos: readonly CamposCalculoTributo[] = []): Valores {
  const atualizados = { ...valores, [campo]: texto };
  const calculo = calculos.find(({ base, aliquota }) => campo === base || campo === aliquota);
  if (!calculo) return atualizados;
  const base = normalizarNumero(atualizados[calculo.base]);
  const aliquota = normalizarNumero(atualizados[calculo.aliquota]);
  atualizados[calculo.valor] = '';
  if (!base || !aliquota || base.startsWith('-') || aliquota.startsWith('-') || casasDecimais(base) > 2 || casasDecimais(aliquota) > 4) return atualizados;
  const baseCentavos = centavos(base);
  if (!Number.isSafeInteger(baseCentavos)) return atualizados;
  const valor = mulAliq(baseCentavos, aliquota);
  if (!Number.isSafeInteger(valor)) return atualizados;
  const [inteiro, decimal = ''] = fmtCentavos(valor).split(',');
  atualizados[calculo.valor] = inteiro + ',' + decimal.padEnd(2, '0');
  return atualizados;
}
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

export type Referencia = { codigo: string; novo?: Valores; unidade?: Referencia };

export function chaveConta0500(codigo: string, data: string, referencial = '') {
  return JSON.stringify([codigo.trim(), data.trim(), referencial.trim()]);
}

export function chavesContas0500(e: Escrituracao) {
  return new Set(listar(e, '0500').map((r) => chaveConta0500(get(r, 'COD_CTA'), get(r, 'DT_ALT'), get(r, 'COD_CTA_REF'))));
}

export interface NovoCadastro {
  avulso?: boolean;
  tipo: TipoCadastro;
  valores: Valores;
}

export function resolverCadastro(novos: NovoCadastro[], tipo: TipoCadastro, valor: Referencia): string {
  if (!valor.novo) return valor.codigo;
  const valores = tipo === '0200'
    ? { ...valor.novo, UNID_INV: valor.unidade ? resolverCadastro(novos, '0190', valor.unidade) : '' } : valor.novo;
  const codigo = valores[codigoCadastro[tipo]]?.trim() ?? '';
  const anterior = novos.find((c) => c.tipo === tipo && c.valores[codigoCadastro[tipo]]?.trim() === codigo);
  if (!anterior) novos.push({ tipo, valores });
  else if (JSON.stringify(anterior.valores) !== JSON.stringify(valores)) throw new Error(`Há dados diferentes para o cadastro ${codigo}.`);
  return codigo;
}

export function incluirCadastro(e: Escrituracao, cnpj: string, { tipo, valores, avulso }: NovoCadastro): Registro {
  const campos: Valores = {};
  for (const campo of leiaute.registros[tipo].campos.slice(1)) {
    const resultado = normalizarCampo(tipo, campo.nome, valores[campo.nome] ?? '');
    if ('erro' in resultado) throw new Error(resultado.erro);
    campos[campo.nome] = resultado.valor;
  }
  const codigo = campos[codigoCadastro[tipo]];
  if (!codigo) throw new Error('Informe o código do cadastro.');
  const repetido = tipo === '0500' && avulso
    ? chavesContas0500(e).has(chaveConta0500(codigo, campos.DT_ALT, campos.COD_CTA_REF))
    : opcoesCadastro(e, cnpj, tipo)?.has(codigo);
  if (repetido) throw new Error(`O código ${codigo} já está cadastrado.`);
  if (tipo === '0150' && ((campos.CNPJ && !cnpjValido(campos.CNPJ)) || (campos.CPF && !cpfValido(campos.CPF)) || (campos.CNPJ && campos.CPF))) {
    throw new Error('Informe apenas um CNPJ ou CPF válido.');
  }
  if (tipo === '0200' && !opcoesCadastro(e, cnpj, '0190')?.has(campos.UNID_INV)) {
    throw new Error('Selecione ou cadastre a unidade de inventário.');
  }
  const pai = tipo === '0500' ? e.raiz.filhos.find((r) => r.reg === '0001') : indices(e).estabs.get(cnpj)?.r0140;
  if (!pai) throw new Error('Estabelecimento indisponível para cadastro.');
  const registro = novoRegistro(tipo, campos);
  if (avulso || (tipo !== '0500' && tipo !== '0190')) registro.cadastroAvulso = true;
  registro.origemInclusao = 'manual';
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
    }, { ...selecao, origemInclusao: 'manual' });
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

export function listarCadastros(escrituracoes: Escrituracao[], destino: Escrituracao, cnpj: string, tipo: TipoCadastro) {
  const outros = tipo === '0500'
    ? escrituracoes.filter((e) => e !== destino).map((e) => ({ e, cnpj: e.cnpj }))
    : escrituracoes.flatMap((e) => [...indices(e).estabs.keys()]
      .filter((est) => e !== destino || est !== cnpj).map((cnpj) => ({ e, cnpj })));
  const grupos = [{ e: destino, cnpj }, ...outros];
  const vistos = new Set<string>();
  return grupos.flatMap(({ e, cnpj: est }, i) => {
    const origem = periodoIso(e.periodo) + ' · ' + est;
    return [...opcoesCadastro(e, est, tipo) ?? []].flatMap(([codigo, registro]) => {
      const chave = JSON.stringify(registro.campos);
      if (vistos.has(chave)) return [];
      vistos.add(chave);
      return [{ codigo, registro, local: i === 0, origem, e, cnpj: est }];
    });
  });
}

export function copiarParticipante(registro: Registro, locais: ReadonlyMap<string, Registro>): Valores | string {
  const doc = get(registro, 'CNPJ') || get(registro, 'CPF');
  if (doc) {
    for (const [codigo, local] of locais) {
      if ((get(local, 'CNPJ') || get(local, 'CPF')) === doc) return codigo;
    }
  }
  return copiarCadastro('0150', registro, locais);
}

export function copiarCadastro(tipo: TipoCadastro, registro: Registro, locais: ReadonlyMap<string, Registro>): Valores {
  const campoCodigo = codigoCadastro[tipo];
  const valores = Object.fromEntries(leiaute.registros[tipo].campos.slice(1).map((campo) => [campo.nome, get(registro, campo.nome)]));
  const original = valores[campoCodigo];
  const max = leiaute.registros[tipo].campos.find((campo) => campo.nome === campoCodigo)?.tam ?? 60;
  for (let i = 2; locais.has(valores[campoCodigo]); i++) {
    const sufixo = '-' + i;
    valores[campoCodigo] = original.slice(0, max - sufixo.length) + sufixo;
  }
  return valores;
}
