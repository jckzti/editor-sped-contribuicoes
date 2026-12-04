import { indices } from '../core/cadastros';
import { centavos, fmtCentavos } from '../core/dec';
import { importarPacote, validarDocumento } from '../core/importar';
import type { ItemImport, NotaImport, TributoImport } from '../core/importacao.tipos';
import { get, idx, inserirFilho, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import { executar, simular } from '../core/operacao';
import { fixarResiduosAtuais } from '../core/totais';
import { pendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { cnpjValido, periodoIso, spedParaIso } from '../core/util';

interface NotaFiscal { nota: Registro; linha: number }
interface ArquivoFiscal {
  cnpj: string; periodo: string; notas: NotaFiscal[];
  participantes: Map<string, Registro>; produtos: Map<string, Registro>; naturezas: Map<string, Registro>;
}
const SEM_ITENS = new Set(['02', '03', '04', '05']);
const cadastroVazio = () => new Map<string, Registro>();

function decodificar(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('iso-8859-1').decode(bytes); }
}

export function lerSpedFiscal(bytes: Uint8Array): ArquivoFiscal {
  const linhas = decodificar(bytes).split(/\r?\n/);
  const campos = (linha: string) => linha.startsWith('|') ? linha.split('|').slice(1, -1) : [];
  const cab = campos(linhas[0]);
  const [, versao, finalidade, inicio, fim, nome, cnpj] = cab;
  if (cab[0] !== '0000' || !/^\d{3}$/.test(versao ?? '') || !/^[01]$/.test(finalidade ?? '') ||
    !/^\d{8}$/.test(inicio ?? '') || !/^\d{8}$/.test(fim ?? '') || inicio.slice(2) !== fim.slice(2) || !nome || !cnpjValido(cnpj ?? '')) {
    throw new Error('Selecione o TXT da EFD ICMS/IPI com CNPJ e período válidos.');
  }
  const arquivo: ArquivoFiscal = {
    cnpj, periodo: inicio.slice(4) + inicio.slice(2, 4), notas: [],
    participantes: cadastroVazio(), produtos: cadastroVazio(), naturezas: cadastroVazio(),
  };
  let blocoC = false;
  let nota: Registro | null = null;
  let terminou = false;
  const cadastros = { '0150': arquivo.participantes, '0200': arquivo.produtos, '0400': arquivo.naturezas };
  for (let i = 1; i < linhas.length; i++) {
    const partes = campos(linhas[i]);
    const reg = partes[0];
    if (!reg) continue;
    if (reg === '9999') { terminou = true; break; }
    if (reg === 'C001') { blocoC = true; nota = null; continue; }
    if (reg === 'C990') { blocoC = false; nota = null; continue; }
    const dados: Registro = { reg, campos: partes, filhos: [], pai: null };
    if (Object.hasOwn(cadastros, reg)) cadastros[reg as keyof typeof cadastros].set(partes[1], dados);
    if (!blocoC) continue;
    if (reg === 'C100') { nota = dados; arquivo.notas.push({ nota, linha: i + 1 }); }
    else if (reg === 'C170') {
      if (!nota) throw new Error(`C170 na linha ${i + 1} sem nota C100 correspondente.`);
      inserirFilho(nota, dados);
    } else if (reg.startsWith('C') && leiaute.registros[reg]?.nivel === leiaute.registros.C100.nivel) nota = null;
  }
  if (!terminou) throw new Error('O TXT está incompleto. O registro de encerramento 9999 não foi encontrado.');
  return arquivo;
}

const ler = (r: Registro | undefined, campo: string) => r ? get(r, campo).trim() : '';
const opcional = (r: Registro | undefined, campo: string) => ler(r, campo) || undefined;
const docParticipante = (r: Registro | undefined) => ler(r, 'CNPJ') || ler(r, 'CPF');
const chaveDaNota = (r: Registro) => ler(r, 'CHV_NFE');
const codigo = (s: string) => s.replace(/^0+(?=\d)/, '');
const identidade = (r: Registro) => JSON.stringify(['COD_MOD', 'SER', 'NUM_DOC', 'IND_OPER', 'IND_EMIT'].map((c) => codigo(ler(r, c))));

interface IdentidadeNota { chave: string; documento: string; codigoParticipante: string }
function identidadeDaNota(nota: Registro, participante?: Registro): IdentidadeNota {
  return { chave: chaveDaNota(nota), documento: docParticipante(participante), codigoParticipante: ler(nota, 'COD_PART') };
}
function conferirDuplicidade(atual: IdentidadeNota, similares: IdentidadeNota[]) {
  let ambigua = false;
  for (const outra of similares) {
    if (atual.chave && outra.chave) continue;
    if (atual.documento && outra.documento) {
      if (atual.documento === outra.documento) return 'duplicada';
    } else if (!atual.codigoParticipante && !outra.codigoParticipante && atual.chave === outra.chave) return 'duplicada';
    else ambigua = true;
  }
  return ambigua ? 'ambígua' : undefined;
}

function montarNota(arquivo: ArquivoFiscal, nota: Registro, destino: Escrituracao): NotaImport {
  const v = (campo: string) => opcional(nota, campo);
  const pessoa = arquivo.participantes.get(ler(nota, 'COD_PART'));
  const operacao = ler(nota, 'IND_OPER');
  const emissao = ler(nota, 'IND_EMIT');
  if (!['0', '1'].includes(operacao) || !['0', '1'].includes(emissao)) throw new Error('Indicador de operação ou emissão inválido.');
  const cadastro = indices(destino);
  const itens: ItemImport[] = nota.filhos.map((r) => {
    const v = (campo: string) => opcional(r, campo);
    const produto = arquivo.produtos.get(ler(r, 'COD_ITEM'));
    const nat = v('COD_NAT');
    const unidade = ler(r, 'UNID');
    const conta = v('COD_CTA');
    const t = (s: 'PIS' | 'COFINS'): TributoImport => ({
      cst: ler(r, `CST_${s}`), base: v(`VL_BC_${s}`), aliquota: v(`ALIQ_${s}`), valor: v(`VL_${s}`),
    });
    return {
      codigo: ler(r, 'COD_ITEM'), descricao: ler(produto, 'DESCR_ITEM'), unidade, ncm: opcional(produto, 'COD_NCM'),
      tipoItem: opcional(produto, 'TIPO_ITEM'), quantidade: ler(r, 'QTD'), valorItem: ler(r, 'VL_ITEM'), valorDesconto: v('VL_DESC'),
      cfop: ler(r, 'CFOP'), natOperacao: nat ? { codigo: nat, descricao: opcional(arquivo.naturezas.get(nat), 'DESCR_NAT') } : undefined,
      contaContabil: conta && cadastro.contas.has(conta) ? conta : undefined, pis: t('PIS'), cofins: t('COFINS'),
      icms: { cst: v('CST_ICMS'), base: v('VL_BC_ICMS'), aliquota: v('ALIQ_ICMS'), valor: v('VL_ICMS'),
        baseSt: v('VL_BC_ICMS_ST'), aliquotaSt: v('ALIQ_ST'), valorSt: v('VL_ICMS_ST') },
      ipi: { cst: v('CST_IPI'), base: v('VL_BC_IPI'), aliquota: v('ALIQ_IPI'), valor: v('VL_IPI') },
    };
  });
  const p = (campo: string) => opcional(pessoa, campo);
  return {
    tipo: 'nota', periodo: periodoIso(arquivo.periodo), operacao: operacao === '0' ? 'entrada' : 'saida',
    emissao: emissao === '0' ? 'propria' : 'terceiros', modelo: v('COD_MOD'), situacao: v('COD_SIT'),
    serie: v('SER'), numero: ler(nota, 'NUM_DOC'), chave: v('CHV_NFE'),
    dataDocumento: spedParaIso(ler(nota, 'DT_DOC')), dataEntradaSaida: spedParaIso(ler(nota, 'DT_E_S')) || undefined,
    indPagamento: v('IND_PGTO'), indFrete: v('IND_FRT'),
    participante: {
      nome: ler(pessoa, 'NOME'), cnpjCpf: docParticipante(pessoa) || undefined, codPais: p('COD_PAIS'), ie: p('IE'),
      codMunicipio: p('COD_MUN'), endereco: p('END'), numero: p('NUM'), complemento: p('COMPL'), bairro: p('BAIRRO'), suframa: p('SUFRAMA'),
    },
    totais: { documento: v('VL_DOC'), mercadorias: v('VL_MERC'), desconto: v('VL_DESC'), frete: v('VL_FRT'), seguro: v('VL_SEG'), outrasDespesas: v('VL_OUT_DA') },
    itens: SEM_ITENS.has(ler(nota, 'COD_SIT')) ? [] : itens,
  };
}

const TRIBUTOS = ['PIS', 'COFINS'] as const;
function copiarCampos(origem: Registro, destino: Registro, campos: string[]) {
  for (const c of campos) destino.campos[idx(destino.reg, c)] = get(origem, c);
}
function preservarDados(e: Escrituracao, origem: Registro, nota: Registro) {
  const itens = nota.filhos.filter((r) => r.reg === 'C170');
  if (SEM_ITENS.has(ler(nota, 'COD_SIT'))) return;
  copiarCampos(origem, nota, ['VL_ABAT_NT', 'VL_BC_ICMS', 'VL_ICMS', 'VL_BC_ICMS_ST', 'VL_ICMS_ST', 'VL_IPI', 'VL_PIS_ST', 'VL_COFINS_ST']);
  const fiscais = TRIBUTOS.flatMap((s) => [`CST_${s}`, `VL_BC_${s}`, `ALIQ_${s}`, `QUANT_BC_${s}`, `ALIQ_${s}_QUANT`, `VL_${s}`]);
  for (const [i, item] of itens.entries()) copiarCampos(origem.filhos[i], item, [
    'NUM_ITEM', 'DESCR_COMPL', 'IND_MOV', 'IND_APUR', 'COD_ENQ', ...fiscais,
  ]);
  for (const s of TRIBUTOS) {
    const campo = `VL_${s}`;
    nota.campos[idx('C100', campo)] = itens.some((r) => get(r, campo)) ? fmtCentavos(itens.reduce((acc, r) => acc + centavos(get(r, campo)), 0)) : '';
  }
  fixarResiduosAtuais(e, nota);
}

export interface NotaIncluidaFiscal { nota: Registro; linha: number }
export function prepararSpedFiscal(bytes: Uint8Array, abertas: Escrituracao[], outras: Escrituracao[] = []) {
  const arquivo = lerSpedFiscal(bytes);
  const destinos = abertas.filter((e) => e.periodo === arquivo.periodo && indices(e).estabs.has(arquivo.cnpj));
  if (destinos.length !== 1) throw new Error(`Abra a escrituração de ${periodoIso(arquivo.periodo)} que contém o estabelecimento ${arquivo.cnpj}.`);
  const destino = destinos[0];
  const duplicadas: NotaFiscal[] = [];
  const pendentes: { linha: number; numero: string; motivo: string }[] = [];
  const candidatas: { origem: NotaFiscal; dados: NotaImport }[] = [];
  const chaves = new Set<string>();
  const porIdentidade = new Map<string, IdentidadeNota[]>();
  const indexar = (nota: Registro, id: IdentidadeNota) => {
    if (id.chave) chaves.add(id.chave);
    const k = identidade(nota);
    let grupo = porIdentidade.get(k);
    if (!grupo) porIdentidade.set(k, grupo = []);
    grupo.push(id);
  };
  for (const e of [...abertas, ...outras]) {
    const participantes = indices(e).estabs.get(arquivo.cnpj)?.part;
    for (const nota of listar(e, 'C100')) {
      if (nota.pai?.reg !== 'C010' || get(nota.pai, 'CNPJ') !== arquivo.cnpj) continue;
      indexar(nota, identidadeDaNota(nota, participantes?.get(ler(nota, 'COD_PART'))));
    }
  }
  const pendente = (origem: NotaFiscal, motivo: string) => pendentes.push({ linha: origem.linha, numero: ler(origem.nota, 'NUM_DOC'), motivo });
  for (const origem of arquivo.notas) {
    const { nota } = origem;
    const id = identidadeDaNota(nota, arquivo.participantes.get(ler(nota, 'COD_PART')));
    const status = id.chave && chaves.has(id.chave) ? 'duplicada' : conferirDuplicidade(id, porIdentidade.get(identidade(nota)) ?? []);
    if (status === 'duplicada') { duplicadas.push(origem); continue; }
    if (status === 'ambígua') { pendente(origem, 'Nota com identificação semelhante e participante não confirmado.'); continue; }
    try {
      const dados = montarNota(arquivo, nota, destino);
      const erros = validarDocumento(dados, true);
      const numeros = nota.filhos.map((r) => ler(r, 'NUM_ITEM'));
      if (numeros.some((n) => !/^\d+$/.test(n) || Number(n) <= 0) || new Set(numeros.map(Number)).size !== numeros.length) erros.push('Numeração dos itens inválida ou repetida.');
      if (erros.length) pendente(origem, erros.join(' '));
      else { candidatas.push({ origem, dados }); indexar(nota, id); }
    } catch (erro) { pendente(origem, (erro as Error).message); }
  }

  const importar = (lista: typeof candidatas) => {
    const mapa = new Map(lista.map((c) => [c.dados, c.origem]));
    const incluidos: NotaIncluidaFiscal[] = [];
    const resultado = importarPacote([destino], {
      formato: 'sped-contrib-import', versao: 1, cnpj: arquivo.cnpj, origem: 'SPED Fiscal', documentos: lista.map((c) => c.dados),
    }, {
      origemInclusao: 'sped-fiscal',
      aoIncluirNota: (nota, dados) => {
        const origem = mapa.get(dados)!;
        preservarDados(destino, origem.nota, nota);
        incluidos.push({ nota, linha: origem.linha });
      },
    });
    return { incluidos, resultado };
  };
  const teste = candidatas.length ? simular(() => {
    const { incluidos, resultado } = importar(candidatas);
    const tributacaoPendente = incluidos.reduce((s, { nota }) =>
      s + nota.filhos.filter((r) => r.reg === 'C170' && TRIBUTOS.some((t) => pendenciaSpedFiscal(r, t))).length, 0);
    return { resultado, tributacaoPendente };
  }) : undefined;
  const ignoradas = new Set<number>();
  for (const { indice, motivo } of teste?.resultado.ignorados ?? []) { ignoradas.add(indice); pendente(candidatas[indice].origem, motivo); }
  const prontas = candidatas.filter((_, i) => !ignoradas.has(i));
  const tributacaoPendente = teste?.tributacaoPendente ?? 0;
  return {
    cnpj: arquivo.cnpj, periodo: periodoIso(arquivo.periodo), total: arquivo.notas.length,
    duplicadas: duplicadas.length, pendentes, prontas: prontas.length, tributacaoPendente,
    avisos: [...new Set(teste?.resultado.avisos.map((a) => a.mensagem) ?? [])],
    aplicar: () => executar('Importar do SPED Fiscal', () => {
      if (!prontas.length) return [];
      const { resultado, incluidos } = importar(prontas);
      if (resultado.ignorados.length || incluidos.length !== prontas.length) {
        throw new Error('A lista de notas mudou desde a prévia. Abra o TXT novamente para revisar.');
      }
      return incluidos;
    }),
  };
}
