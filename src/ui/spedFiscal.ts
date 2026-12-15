import { garantirUnidade, indices, type CadastrosEstab } from '../core/cadastros';
import { normalizarCampo } from '../core/edicao';
import { zeroPorQuantidadeC170 } from './camposQuantidadeC170';
import { chaveConta0500 } from './inclusaoManual';
import { centavos, fmtCentavos } from '../core/dec';
import { importarPacote, validarDocumento } from '../core/importar';
import type { EnergiaImport, FreteImport, ItemImport, NotaImport, ParticipanteImport, TributoImport } from '../core/importacao.tipos';
import { get, idx, inserirFilho, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar, simular } from '../core/operacao';
import { fixarResiduosAtuais } from '../core/totais';
import { pendenciaDocumentoSpedFiscal, pendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { cnpjValido, periodoIso, spedParaIso } from '../core/util';

export type TipoSpedFiscal = 'nota' | 'frete' | 'energia' | 'cadastros' | 'contas' | 'unidades';
const REG_CADASTRO = { '0150': 'COD_PART', '0200': 'COD_ITEM', '0190': 'UNID' } as const;
const CADASTRO_ESTAB = { '0150': 'part', '0200': 'item', '0190': 'unid' } as const;

interface NotaFiscal { nota: Registro; linha: number; operacao: string }
interface ArquivoFiscal {
  cnpj: string; periodo: string; notas: NotaFiscal[];
  participantes: Map<string, Registro>; produtos: Map<string, Registro>; naturezas: Map<string, Registro>;
  unidades: Map<string, Registro>; linhasDosItens: Map<Registro, number>;
  cadastros: NotaIncluidaFiscal[];
}
const REGISTRO_FISCAL = { nota: 'C100', frete: 'D100', energia: 'C500' } as const;
const CAMPOS_C500_FISCAL = { COD_PART: 3, COD_MOD: 4, COD_SIT: 5, SER: 6, SUB: 7, NUM_DOC: 9,
  DT_DOC: 10, DT_ENT: 11, VL_DOC: 12, VL_ICMS: 19, CHV_DOCe: 27 } as const;
const SEM_ITENS = new Set(['02', '03', '04', '05']);
const cadastroVazio = () => new Map<string, Registro>();

function decodificar(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('iso-8859-1').decode(bytes); }
}

export function lerSpedFiscal(bytes: Uint8Array, tipo: TipoSpedFiscal = 'nota'): ArquivoFiscal {
  const bloco = tipo === 'frete' ? 'D' : 'C';
  const regDoc = tipo in REGISTRO_FISCAL ? REGISTRO_FISCAL[tipo as keyof typeof REGISTRO_FISCAL] : undefined;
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
    unidades: cadastroVazio(), linhasDosItens: new Map(), cadastros: [],
  };
  let dentroDoBloco = false;
  let dentroDoBlocoZero = false;
  let nota: Registro | null = null;
  let terminou = false;
  const cadastros = { '0150': arquivo.participantes, '0190': arquivo.unidades, '0200': arquivo.produtos, '0400': arquivo.naturezas };
  for (let i = 1; i < linhas.length; i++) {
    const partes = campos(linhas[i]);
    const reg = partes[0];
    if (!reg) continue;
    if (reg === '9999') { terminou = true; break; }
    if (reg === '0001') { dentroDoBlocoZero = true; continue; }
    if (reg === '0990') { dentroDoBlocoZero = false; continue; }
    if (reg === bloco + '001') { dentroDoBloco = true; nota = null; continue; }
    if (reg === bloco + '990') { dentroDoBloco = false; nota = null; continue; }
    const dados: Registro = { reg, campos: partes, filhos: [], pai: null };
    if (Object.hasOwn(cadastros, reg)) cadastros[reg as keyof typeof cadastros].set(partes[1], dados);
    if (dentroDoBlocoZero && (tipo === 'contas' ? reg === '0500' : tipo === 'unidades' ? reg === '0190' : tipo === 'cadastros' && (reg === '0150' || reg === '0200'))) arquivo.cadastros.push({ nota: dados, linha: i + 1 });
    if (!regDoc || !dentroDoBloco) continue;
    if (reg === regDoc) {
      // O C500 da EFD ICMS/IPI tem posições diferentes do C500 das Contribuições.
      nota = tipo === 'energia' ? novoRegistro('C500', Object.fromEntries(
        Object.entries(CAMPOS_C500_FISCAL).map(([campo, posicao]) => [campo, partes[posicao] ?? '']),
      )) : dados;
      arquivo.notas.push({ nota, linha: i + 1, operacao: partes[1] });
    }
    else if (tipo === 'nota' && reg === 'C170') {
      if (!nota) throw new Error(`C170 na linha ${i + 1} sem nota C100 correspondente.`);
      inserirFilho(nota, dados);
      arquivo.linhasDosItens.set(dados, i + 1);
    } else if (reg.startsWith(bloco) && leiaute.registros[reg]?.nivel === leiaute.registros[regDoc].nivel) nota = null;
  }
  if (!terminou) throw new Error('O TXT está incompleto. O registro de encerramento 9999 não foi encontrado.');
  return arquivo;
}

const ler = (r: Registro | undefined, campo: string) => r ? get(r, campo).trim() : '';
const opcional = (r: Registro | undefined, campo: string) => ler(r, campo) || undefined;
const docParticipante = (r: Registro | undefined) => ler(r, 'CNPJ') || ler(r, 'CPF');
const chaveDaNota = (r: Registro) => ler(r, r.reg === 'D100' ? 'CHV_CTE' : r.reg === 'C500' ? 'CHV_DOCe' : 'CHV_NFE');
const codigo = (s: string) => s.replace(/^0+(?=\d)/, '');
const identidade = (r: Registro) => JSON.stringify([
  ...['COD_MOD', 'SER', 'NUM_DOC'].map((c) => codigo(ler(r, c))),
  ...(r.reg === 'C500' ? [] : ['IND_OPER', 'IND_EMIT'].map((c) => ler(r, c))),
  r.reg !== 'C100' ? codigo(ler(r, 'SUB')) : '',
  r.reg === 'C500' ? ler(r, 'DT_DOC') : '',
]);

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

function montarParticipante(pessoa: Registro | undefined): ParticipanteImport {
  const p = (campo: string) => opcional(pessoa, campo);
  return {
    nome: ler(pessoa, 'NOME'), cnpjCpf: docParticipante(pessoa) || undefined, codPais: p('COD_PAIS'), ie: p('IE'),
    codMunicipio: p('COD_MUN'), endereco: p('END'), numero: p('NUM'), complemento: p('COMPL'), bairro: p('BAIRRO'), suframa: p('SUFRAMA'),
  };
}

function montarFrete(arquivo: ArquivoFiscal, doc: Registro, participante: ParticipanteImport): FreteImport {
  const v = (campo: string) => opcional(doc, campo);
  if (v('IND_OPER') !== '0') throw new Error('Frete prestado. A importação aceita apenas fretes contratados.');
  if (!['57', '67'].includes(v('COD_MOD') ?? '')) throw new Error('Este documento de transporte não é CT-e nem CT-e OS.');
  const emissao = v('IND_EMIT');
  if (emissao !== '0' && emissao !== '1') throw new Error('Indicador de emissão inválido.');
  return {
    tipo: 'frete', periodo: periodoIso(arquivo.periodo), operacao: 'entrada', emissao: emissao === '0' ? 'propria' : 'terceiros',
    modelo: v('COD_MOD'), situacao: v('COD_SIT'), serie: v('SER'), subserie: v('SUB'), numero: ler(doc, 'NUM_DOC'), chave: v('CHV_CTE'),
    dataDocumento: spedParaIso(ler(doc, 'DT_DOC')), dataEntradaSaida: spedParaIso(ler(doc, 'DT_A_P')) || undefined,
    participante, valorDocumento: ler(doc, 'VL_DOC'),
    valorDesconto: v('VL_DESC'), indFrete: v('IND_FRT'), valorServico: v('VL_SERV'),
    icms: { base: v('VL_BC_ICMS'), valor: v('VL_ICMS'), naoTributado: v('VL_NT') },
    natFrete: '', creditos: [],
  };
}

function montarEnergia(arquivo: ArquivoFiscal, { nota, operacao }: NotaFiscal, participante: ParticipanteImport): EnergiaImport {
  const v = (campo: string) => opcional(nota, campo);
  if (operacao !== '0') throw new Error('A importação de energia, água e gás aceita apenas documentos de entrada.');
  if (!['06', '28', '29', '66'].includes(ler(nota, 'COD_MOD'))) throw new Error('Modelo de documento não previsto para o C500 do SPED Fiscal.');
  if (v('COD_MOD') === '66' && !v('CHV_DOCe')) throw new Error('Informe no SPED Fiscal a chave de acesso da NF3e.');
  return {
    tipo: 'energia', periodo: periodoIso(arquivo.periodo), modelo: v('COD_MOD'), situacao: v('COD_SIT'),
    serie: v('SER'), subserie: v('SUB'), numero: ler(nota, 'NUM_DOC'), chave: v('CHV_DOCe'),
    dataDocumento: spedParaIso(ler(nota, 'DT_DOC')), dataEntrada: spedParaIso(ler(nota, 'DT_ENT')),
    participante, valorDocumento: ler(nota, 'VL_DOC'), valorIcms: v('VL_ICMS'), creditos: [],
  };
}

function montarNota(arquivo: ArquivoFiscal, nota: Registro, destino: Escrituracao, participante: ParticipanteImport): NotaImport {
  const v = (campo: string) => opcional(nota, campo);
  const operacao = ler(nota, 'IND_OPER');
  const emissao = ler(nota, 'IND_EMIT');
  if (!['0', '1'].includes(operacao) || !['0', '1'].includes(emissao)) throw new Error('Indicador de operação ou emissão inválido.');
  const cadastro = indices(destino);
  const produtos = cadastro.estabs.get(arquivo.cnpj)!.item;
  const itens: ItemImport[] = nota.filhos.map((r) => {
    const v = (campo: string) => opcional(r, campo);
    const produto = produtos.get(ler(r, 'COD_ITEM')) ?? arquivo.produtos.get(ler(r, 'COD_ITEM'));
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
  return {
    tipo: 'nota', periodo: periodoIso(arquivo.periodo), operacao: operacao === '0' ? 'entrada' : 'saida',
    emissao: emissao === '0' ? 'propria' : 'terceiros', modelo: v('COD_MOD'), situacao: v('COD_SIT'),
    serie: v('SER'), numero: ler(nota, 'NUM_DOC'), chave: v('CHV_NFE'),
    dataDocumento: spedParaIso(ler(nota, 'DT_DOC')), dataEntradaSaida: spedParaIso(ler(nota, 'DT_E_S')) || undefined,
    indPagamento: v('IND_PGTO'), indFrete: v('IND_FRT'),
    participante,
    totais: { documento: v('VL_DOC'), mercadorias: v('VL_MERC'), desconto: v('VL_DESC'), frete: v('VL_FRT'), seguro: v('VL_SEG'), outrasDespesas: v('VL_OUT_DA') },
    itens: SEM_ITENS.has(ler(nota, 'COD_SIT')) ? [] : itens,
  };
}

const TRIBUTOS = ['PIS', 'COFINS'] as const;
function copiarCampos(origem: Registro, destino: Registro, campos: string[]) {
  for (const c of campos) {
    const valor = get(origem, c);
    destino.campos[idx(destino.reg, c)] = zeroPorQuantidadeC170(destino.reg + '.' + c, valor) ? '' : valor;
  }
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

function preservarFrete(e: Escrituracao, origem: Registro, destino: Registro) {
  copiarCampos(origem, destino, ['DT_DOC', 'DT_A_P', 'TP_CT-e', 'CHV_CTE_REF', 'VL_DOC', 'VL_DESC', 'IND_FRT',
    'VL_SERV', 'VL_BC_ICMS', 'VL_ICMS', 'VL_NT']);
  inserirComplementosPendentes(e, destino, ['D101', 'D105']);
}

function inserirComplementosPendentes(e: Escrituracao, destino: Registro, registros: string[]) {
  if (SEM_ITENS.has(ler(destino, 'COD_SIT'))) return;
  for (const reg of registros) {
    const complemento = novoRegistro(reg);
    complemento.origemInclusao = 'sped-fiscal';
    inserir(e, destino, complemento);
  }
}

function obterCadastroFiscal(destino: Escrituracao, cad: CadastrosEstab, reg: '0150' | '0200' | '0190', origem: Registro, avulso = false) {
  // Os campos comuns mantêm a ordem no leiaute das duas escriturações.
  const campos = leiaute.registros[reg].campos.slice(1);
  const novo = novoRegistro(reg, Object.fromEntries(campos.map((c) => [c.nome, ler(origem, c.nome)])));
  novo.origemInclusao = 'sped-fiscal';
  if (avulso) novo.cadastroAvulso = true;
  inserir(destino, cad.r0140!, novo);
  return novo;
}

function prepararCadastrosFiscais(destino: Escrituracao, arquivo: ArquivoFiscal, nota: Registro, itens: ItemImport[]): string | undefined {
  if (SEM_ITENS.has(ler(nota, 'COD_SIT'))) return undefined;
  const cadastro = () => indices(destino).estabs.get(arquivo.cnpj)!;
  const cod = ler(nota, 'COD_PART');
  if (cod && !cadastro().part.has(cod)) {
    const origem = arquivo.participantes.get(cod);
    if (!origem) throw new Error(`Participante ${cod} ausente no cadastro 0150.`);
    obterCadastroFiscal(destino, cadastro(), '0150', origem);
  }
  for (const item of itens) {
    const existente = cadastro().item.get(item.codigo);
    const origem = existente ?? arquivo.produtos.get(item.codigo);
    if (!origem) throw new Error(`Item ${item.codigo} ausente no cadastro 0200.`);
    for (const unidade of new Set([item.unidade, ler(origem, 'UNID_INV')])) {
      if (!unidade || cadastro().unid.has(unidade)) continue;
      const unidadeFiscal = arquivo.unidades.get(unidade);
      if (unidadeFiscal) obterCadastroFiscal(destino, cadastro(), '0190', unidadeFiscal);
      else garantirUnidade(destino, arquivo.cnpj, unidade);
    }
    if (!existente) obterCadastroFiscal(destino, cadastro(), '0200', origem);
  }
  return cod || undefined;
}

export interface RegistroFiscalRecusado { linha: number; registro: string; numero: string; motivo: string; item?: string }
export interface NotaIncluidaFiscal { nota: Registro; linha: number }
function prepararContasFiscais(arquivo: ArquivoFiscal, destino: Escrituracao) {
  const pai = destino.raiz.filhos.find((r) => r.reg === '0001');
  if (!pai) throw new Error('Bloco 0 indisponível na escrituração de destino.');
  const chave = (r: Registro) => chaveConta0500(get(r, 'COD_CTA'), get(r, 'DT_ALT'));
  const chaves = () => new Set(pai.filhos.filter((r) => r.reg === '0500').map(chave));
  const existentes = chaves();
  const pendentes: RegistroFiscalRecusado[] = [];
  const prontas: NotaIncluidaFiscal[] = [];
  let duplicadas = 0;
  for (const { nota, linha } of arquivo.cadastros) {
    const numero = ler(nota, 'COD_CTA');
    try {
      // No leiaute da EFD ICMS/IPI, o 0500 termina em NOME_CTA.
      const campos: Record<string, string> = {};
      for (const campo of ['DT_ALT', 'COD_NAT_CC', 'IND_CTA', 'NIVEL', 'COD_CTA', 'NOME_CTA']) {
        const bruto = ler(nota, campo);
        const valor = normalizarCampo('0500', campo, campo === 'DT_ALT' ? spedParaIso(bruto) : bruto);
        if ('erro' in valor) throw new Error(valor.erro);
        campos[campo] = valor.valor;
      }
      const novo = novoRegistro('0500', campos);
      const id = chave(novo);
      if (existentes.has(id)) { duplicadas++; continue; }
      existentes.add(id);
      novo.cadastroAvulso = true;
      novo.origemInclusao = 'sped-fiscal';
      prontas.push({ nota: novo, linha });
    } catch (erro) {
      pendentes.push({ linha, registro: '0500', numero, motivo: (erro as Error).message });
    }
  }
  return {
    cnpj: arquivo.cnpj, periodo: periodoIso(arquivo.periodo), total: arquivo.cadastros.length, duplicadas,
    pendentes, recusados: pendentes, prontas: prontas.length, tributacaoPendente: 0, avisos: [],
    aplicar: () => executar('Importar plano de contas do SPED Fiscal', () => {
      const atuais = chaves();
      for (const { nota } of prontas) {
        if (atuais.has(chave(nota))) throw new Error('O plano de contas mudou desde a prévia. Selecione o TXT novamente.');
        inserir(destino, pai, nota);
      }
      return prontas;
    }),
  };
}

function prepararCadastrosAvulsos(arquivo: ArquivoFiscal, destino: Escrituracao, outras: Escrituracao[]) {
  const cad = indices(destino).estabs.get(arquivo.cnpj)!;
  const codigos = { '0150': new Set(cad.part.keys()), '0200': new Set(cad.item.keys()), '0190': new Set(cad.unid.keys()) };
  for (const e of outras) {
    if (e.periodo !== arquivo.periodo) continue;
    const outro = indices(e).estabs.get(arquivo.cnpj);
    if (!outro) continue;
    for (const codigo of outro.part.keys()) codigos['0150'].add(codigo);
    for (const codigo of outro.item.keys()) codigos['0200'].add(codigo);
    for (const codigo of outro.unid.keys()) codigos['0190'].add(codigo);
  }

  const pendentes: RegistroFiscalRecusado[] = [];
  const prontas: NotaIncluidaFiscal[] = [];
  let duplicadas = 0;
  for (const { nota, linha } of arquivo.cadastros) {
    const reg = nota.reg as keyof typeof REG_CADASTRO;
    const numero = ler(nota, REG_CADASTRO[reg]);
    if (numero && codigos[reg].has(numero)) { duplicadas++; continue; }
    const nome = ler(nota, reg === '0150' ? 'NOME' : reg === '0190' ? 'DESCR' : 'DESCR_ITEM');
    const unidade = reg === '0200' ? ler(nota, 'UNID_INV') : '';
    const faltaUnidade = reg === '0200' && (!unidade || (!cad.unid.has(unidade) && !ler(arquivo.unidades.get(unidade), 'DESCR')));
    const codigoUnidade = reg === '0190' ? normalizarCampo('0190', 'UNID', numero) : null;
    const motivo = codigoUnidade && 'erro' in codigoUnidade ? codigoUnidade.erro : !numero ? 'Código não informado.' : !nome ? 'Nome ou descrição não informado.' : faltaUnidade
      ? `Unidade de inventário ${unidade || '(vazia)'} sem cadastro 0190.` : '';
    if (motivo) pendentes.push({ linha, registro: reg, numero, motivo });
    else { codigos[reg].add(numero); prontas.push({ nota, linha }); }
  }

  return {
    cnpj: arquivo.cnpj, periodo: periodoIso(arquivo.periodo), total: arquivo.cadastros.length, duplicadas,
    pendentes, recusados: pendentes, prontas: prontas.length, tributacaoPendente: 0, avisos: [],
    aplicar: () => executar('Importar cadastros do SPED Fiscal', () => {
      const atual = indices(destino).estabs.get(arquivo.cnpj)!;
      const unidades = new Set(atual.unid.keys());
      return prontas.map(({ nota, linha }) => {
        const reg = nota.reg as keyof typeof REG_CADASTRO;
        const codigo = ler(nota, REG_CADASTRO[reg]);
        if (atual[CADASTRO_ESTAB[reg]].has(codigo)) {
          throw new Error('Os cadastros mudaram desde a prévia. Abra o TXT novamente para revisar.');
        }
        if (reg === '0200') {
          const unidade = ler(nota, 'UNID_INV');
          if (!unidades.has(unidade)) {
            obterCadastroFiscal(destino, atual, '0190', arquivo.unidades.get(unidade)!);
            unidades.add(unidade);
          }
        }
        return { nota: obterCadastroFiscal(destino, atual, reg, nota, true), linha };
      });
    }),
  };
}

export function prepararSpedFiscal(bytes: Uint8Array, abertas: Escrituracao[], outras: Escrituracao[] = [], tipo: TipoSpedFiscal = 'nota') {
  const arquivo = lerSpedFiscal(bytes, tipo);
  return prepararArquivoFiscal(arquivo, destinoFiscal(arquivo, abertas), abertas, outras, tipo);
}

function destinoFiscal(arquivo: ArquivoFiscal, abertas: Escrituracao[]) {
  const destinos = abertas.filter((e) => e.periodo === arquivo.periodo && indices(e).estabs.has(arquivo.cnpj));
  if (destinos.length !== 1) throw new Error(`Abra a escrituração de ${periodoIso(arquivo.periodo)} que contém o estabelecimento ${arquivo.cnpj}.`);
  return destinos[0];
}

function prepararArquivoFiscal(arquivo: ArquivoFiscal, destino: Escrituracao, abertas: Escrituracao[],
  outras: Escrituracao[], tipo: TipoSpedFiscal, manterNaSimulacao = false) {
  const frete = tipo === 'frete';
  if (tipo === 'contas') return prepararContasFiscais(arquivo, destino);
  if (tipo === 'cadastros' || tipo === 'unidades') return prepararCadastrosAvulsos(arquivo, destino, [...abertas, ...outras].filter((e) => e !== destino));
  const regDoc = REGISTRO_FISCAL[tipo];
  const regEstab = frete ? 'D010' : 'C010';
  const duplicadas: NotaFiscal[] = [];
  const pendentes: RegistroFiscalRecusado[] = [];
  const candidatas: { origem: NotaFiscal; dados: NotaImport | FreteImport | EnergiaImport }[] = [];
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
    for (const nota of listar(e, regDoc)) {
      if (nota.pai?.reg !== regEstab || get(nota.pai, 'CNPJ') !== arquivo.cnpj) continue;
      indexar(nota, identidadeDaNota(nota, participantes?.get(ler(nota, 'COD_PART'))));
    }
  }
  const pendente = (origem: NotaFiscal, motivo: string) => pendentes.push({ linha: origem.linha, registro: regDoc, numero: ler(origem.nota, 'NUM_DOC'), motivo });
  for (const origem of arquivo.notas) {
    const { nota } = origem;
    const cod = ler(nota, 'COD_PART');
    const pessoaFiscal = arquivo.participantes.get(cod);
    const pessoaLocal = indices(destino).estabs.get(arquivo.cnpj)?.part.get(cod);
    const id = identidadeDaNota(nota, pessoaFiscal ?? pessoaLocal);
    const status = id.chave && chaves.has(id.chave) ? 'duplicada' : conferirDuplicidade(id, porIdentidade.get(identidade(nota)) ?? []);
    if (status === 'duplicada') { duplicadas.push(origem); continue; }
    if (status === 'ambígua') { pendente(origem, 'Nota com identificação semelhante e participante não confirmado.'); continue; }
    try {
      const docFiscal = docParticipante(pessoaFiscal);
      const docLocal = docParticipante(pessoaLocal);
      if (docFiscal && docLocal && docFiscal !== docLocal) throw new Error(`Código de participante ${cod} vinculado a outro CPF/CNPJ no 0150 do estabelecimento.`);
      if (cod && !pessoaFiscal && !pessoaLocal && !SEM_ITENS.has(ler(nota, 'COD_SIT'))) throw new Error(`Participante ${cod} ausente no cadastro 0150.`);
      const participante = montarParticipante(pessoaLocal ?? pessoaFiscal);
      const dados = frete ? montarFrete(arquivo, nota, participante) : tipo === 'energia' ? montarEnergia(arquivo, origem, participante) : montarNota(arquivo, nota, destino, participante);
      const erros = validarDocumento(dados, true);
      const numeros = nota.filhos.map((r) => ler(r, 'NUM_ITEM'));
      if (tipo === 'nota' && (numeros.some((n) => !/^\d+$/.test(n) || Number(n) <= 0) || new Set(numeros.map(Number)).size !== numeros.length)) erros.push('Numeração dos itens inválida ou repetida.');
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
      prepararCadastros: (dados) => prepararCadastrosFiscais(destino, arquivo, mapa.get(dados)!.nota, dados.tipo === 'nota' ? dados.itens : []),
      aoIncluirDocumento: (nota, dados) => {
        const origem = mapa.get(dados)!;
        if (frete) preservarFrete(destino, origem.nota, nota);
        else if (tipo === 'energia') {
          copiarCampos(origem.nota, nota, ['DT_DOC', 'DT_ENT', 'VL_DOC', 'VL_ICMS']);
          inserirComplementosPendentes(destino, nota, ['C501', 'C505']);
        }
        else preservarDados(destino, origem.nota, nota);
        incluidos.push({ nota, linha: origem.linha });
      },
    });
    return { incluidos, resultado };
  };
  const testar = () => {
    const { incluidos, resultado } = importar(candidatas);
    const tributacaoPendente = tipo !== 'nota'
      ? incluidos.filter(({ nota }) => TRIBUTOS.some((t) => pendenciaDocumentoSpedFiscal(nota, t))).length
      : incluidos.reduce((s, { nota }) => s + nota.filhos.filter((r) => r.reg === 'C170' && TRIBUTOS.some((t) => pendenciaSpedFiscal(r, t))).length, 0);
    return { resultado, tributacaoPendente };
  };
  const teste = candidatas.length ? (manterNaSimulacao ? testar() : simular(testar)) : undefined;
  const ignoradas = new Set<number>();
  for (const { indice, motivo, duplicado } of teste?.resultado.ignorados ?? []) {
    ignoradas.add(indice);
    const origem = candidatas[indice].origem;
    if (duplicado) duplicadas.push(origem);
    else pendente(origem, motivo);
  }
  const porLinha = new Map(arquivo.notas.map((origem) => [origem.linha, origem.nota]));
  const recusados = pendentes.flatMap((p): RegistroFiscalRecusado[] => [
    p,
    ...porLinha.get(p.linha)!.filhos.map((r) => ({
      ...p, linha: arquivo.linhasDosItens.get(r)!, registro: 'C170', item: ler(r, 'NUM_ITEM'),
    })),
  ]).sort((a, b) => a.linha - b.linha);
  const prontas = candidatas.filter((_, i) => !ignoradas.has(i));
  const tributacaoPendente = teste?.tributacaoPendente ?? 0;
  return {
    cnpj: arquivo.cnpj, periodo: periodoIso(arquivo.periodo), total: arquivo.notas.length,
    duplicadas: duplicadas.length, pendentes, recusados, prontas: prontas.length, tributacaoPendente,
    avisos: [...new Set(teste?.resultado.avisos.map((a) => a.mensagem) ?? [])],
    aplicar: () => executar('Importar do SPED Fiscal', () => {
      if (!prontas.length) return [];
      const { resultado, incluidos } = importar(prontas);
      if (resultado.ignorados.length || incluidos.length !== prontas.length) {
        throw new Error('A lista de documentos mudou desde a prévia. Abra o TXT novamente para revisar.');
      }
      return incluidos;
    }),
  };
}

export type EntradaSpedFiscal = { nome: string } & ({ bytes: Uint8Array } | { erro: string });

export function prepararLoteSpedFiscal(entradas: EntradaSpedFiscal[], abertas: Escrituracao[],
  outras: Escrituracao[], tipo: TipoSpedFiscal) {
  const arquivos = simular(() => entradas.map((entrada) => {
    const { nome } = entrada;
    if ('erro' in entrada) return { nome, erro: entrada.erro };
    let arquivo: ArquivoFiscal;
    let destino: Escrituracao;
    try {
      arquivo = lerSpedFiscal(entrada.bytes, tipo);
      destino = destinoFiscal(arquivo, abertas);
    } catch (e) {
      return { nome, erro: (e as Error).message };
    }
    // A próxima prévia enxerga os registros inseridos pelos arquivos anteriores.
    const previa = prepararArquivoFiscal(arquivo, destino, abertas, outras, tipo, true);
    if (tipo === 'cadastros' || tipo === 'contas' || tipo === 'unidades') previa.aplicar();
    return { nome, previa };
  }));
  return {
    arquivos,
    prontas: arquivos.reduce((total, arquivo) => total + (arquivo.previa?.prontas ?? 0), 0),
    aplicar: () => executar('Importar do SPED Fiscal', () => arquivos.map((arquivo) => arquivo.previa?.aplicar() ?? [])),
  };
}
