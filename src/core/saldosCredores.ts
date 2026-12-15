import { centavos, fmtCentavos } from './dec';
import { normalizarCampo } from './edicao';
import { get, leiaute, listar, novoRegistro, type Escrituracao, type OrigemInclusao, type Registro } from './modelo';
import { alterar, inserir, registrarAcao, remover } from './mutacao';
import { executar } from './operacao';
import tabelas from './tabelas.json';
import { cnpjValido, normalizarNumero } from './util';

export const TIPOS_CREDITO: Readonly<Record<string, string>> = tabelas.codCred;

const camposAnteriores = ['VL_CRED_PER_PA_ANT', 'VL_CRED_DCOMP_PA_ANT'];
const camposOutros = ['VL_CRED_DCOMP_EFD', 'VL_CRED_TRANS', 'VL_CRED_OUT'];
const cent = (r: Registro, campo: string) => centavos(get(r, campo));
const somar = (r: Registro, campos: string[]) => campos.reduce((total, campo) => total + cent(r, campo), 0);
const periodoIso = (campo: string) => campo.slice(2) + '-' + campo.slice(0, 2);
const proprio = (e: Escrituracao, periodo: string) => periodo.replace('-', '') === e.periodo;

export function saldoCredorEditado(e: Escrituracao): boolean {
  return !!e.saldoCredorManual || !!e.saldosCredoresManuais?.length;
}

export function lerSaldoCredor(e: Escrituracao, r: Registro) {
  const periodo = periodoIso(get(r, 'PER_APU_CRED'));
  const doMes = proprio(e, periodo);
  const credito = get(r, 'VL_TOT_CRED_APU') === '' ? cent(r, 'VL_CRED_APU') + cent(r, 'VL_CRED_EXT_APU') : cent(r, 'VL_TOT_CRED_APU');
  const descontoOrigem = cent(r, 'VL_CRED_DESC_PA_ANT');
  const utilizadoAnterior = somar(r, camposAnteriores) + (doMes ? 0 : descontoOrigem);
  return {
    periodo, codigo: get(r, 'COD_CRED'), credito, utilizadoAnterior,
    saldoAnterior: credito - utilizadoAnterior,
    utilizadoMes: cent(r, 'VL_CRED_DESC_EFD') + (doMes ? descontoOrigem : 0),
    ressarcimento: cent(r, 'VL_CRED_PER_EFD'),
    outrasUtilizacoes: somar(r, camposOutros),
    saldo: cent(r, 'SLD_CRED_FIM'),
  };
}

export interface EdicaoSaldoCredor {
  periodo: string;
  codigo: string;
  credito: string;
  utilizadoAnterior: string;
  utilizadoMes: string;
  ressarcimento: string;
}

export function planejarSaldoCredor(e: Escrituracao, r: Registro, dados: EdicaoSaldoCredor) {
  if (r.reg !== '1100' && r.reg !== '1500') throw new Error('O registro de saldo não está mais na escrituração.');
  const registros = listar(e, r.reg);
  if (!registros.includes(r)) throw new Error('O registro de saldo não está mais na escrituração.');
  const { periodo, codigo } = dados;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo) || periodo.replace('-', '') > e.periodo) {
    throw new Error('Informe um período de crédito válido, até o mês da escrituração.');
  }
  if (!Object.hasOwn(TIPOS_CREDITO, codigo)) throw new Error('Escolha um código de crédito da tabela 4.3.6.');
  const periodoSped = periodo.slice(5) + periodo.slice(0, 4);
  const mesmoGrupo = (outro: Registro) => ['ORIG_CRED', 'CNPJ_SUC'].every((c) => get(outro, c) === get(r, c));
  if ((periodoSped !== get(r, 'PER_APU_CRED') || codigo !== get(r, 'COD_CRED')) && registros.some((outro) =>
    outro !== r && get(outro, 'PER_APU_CRED') === periodoSped && get(outro, 'COD_CRED') === codigo && mesmoGrupo(outro))) {
    throw new Error('Já existe um saldo com esse período, tipo e origem do crédito.');
  }
  const ler = (campo: string, entrada: string) => {
    if (!entrada.trim()) throw new Error('Preencha todos os valores, incluindo zero quando for o caso.');
    const n = normalizarCampo(r.reg, campo, entrada);
    if ('erro' in n) throw new Error(n.erro);
    const valor = centavos(n.valor);
    if (!Number.isSafeInteger(valor) || valor < 0) throw new Error('Informe um valor válido e não negativo.');
    return valor;
  };
  const credito = ler('VL_TOT_CRED_APU', dados.credito);
  const utilizadoAnterior = ler('VL_CRED_DESC_PA_ANT', dados.utilizadoAnterior);
  const utilizadoMes = ler('VL_CRED_DESC_EFD', dados.utilizadoMes);
  const ressarcimento = ler('VL_CRED_PER_EFD', dados.ressarcimento);
  const outrosAnteriores = somar(r, camposAnteriores);
  const outrasUtilizacoes = somar(r, camposOutros);
  const externo = cent(r, 'VL_CRED_EXT_APU');
  if (credito < externo) throw new Error('O total do crédito não pode ser menor que o crédito extemporâneo escriturado.');
  if (utilizadoAnterior < outrosAnteriores) throw new Error('O utilizado em meses anteriores não pode ser menor que os ressarcimentos e compensações anteriores já escriturados.');
  const doMes = proprio(e, periodo);
  if (doMes && utilizadoAnterior !== outrosAnteriores) throw new Error('Para crédito do próprio mês, informe o desconto em Utilizado no mês.');
  const saldoAnterior = credito - utilizadoAnterior;
  const saldo = saldoAnterior - utilizadoMes - ressarcimento - outrasUtilizacoes;
  if (saldoAnterior < 0 || saldo < 0) throw new Error('As utilizações ultrapassam o valor do crédito.');
  const descontoAtualEfd = doMes ? Math.min(cent(r, 'VL_CRED_DESC_EFD'), utilizadoMes) : utilizadoMes;
  const descontoAnterior = doMes ? utilizadoMes - descontoAtualEfd : utilizadoAnterior - outrosAnteriores;
  return {
    saldoAnterior, saldo,
    campos: {
      PER_APU_CRED: periodoSped, COD_CRED: codigo,
      VL_CRED_APU: fmtCentavos(credito - externo), VL_TOT_CRED_APU: fmtCentavos(credito),
      VL_CRED_DESC_PA_ANT: fmtCentavos(descontoAnterior),
      SD_CRED_DISP_EFD: fmtCentavos(credito - outrosAnteriores - descontoAnterior),
      VL_CRED_DESC_EFD: fmtCentavos(descontoAtualEfd), VL_CRED_PER_EFD: fmtCentavos(ressarcimento), SLD_CRED_FIM: fmtCentavos(saldo),
    },
  };
}

export function editarSaldoCredor(e: Escrituracao, r: Registro, dados: EdicaoSaldoCredor): boolean {
  const { campos } = planejarSaldoCredor(e, r, dados);
  const mudancas = Object.entries(campos).filter(([campo, novo]) => campo.startsWith('VL_') || campo.startsWith('SD_') || campo === 'SLD_CRED_FIM'
    ? cent(r, campo) !== centavos(novo)
    : get(r, campo) !== novo);
  if (!mudancas.length) return false;
  executar('Editar saldo credor ' + r.reg, () => {
    marcarSaldoManual(e, r);
    for (const [campo, novo] of mudancas) alterar(e, r, campo, novo);
    marcarSaldoManual(e, r);
  });
  return true;
}

export type RegistroSaldo = '1100' | '1500';
type CamposSaldo = Record<string, string>;

export const SALDOS_CALCULADOS = ['VL_TOT_CRED_APU', 'SD_CRED_DISP_EFD', 'SLD_CRED_FIM'] as const;

export function totaisSaldo(dados: CamposSaldo) {
  const valor = (campo: string) => centavos(normalizarNumero(dados[campo]));
  const total = valor('VL_CRED_APU') + valor('VL_CRED_EXT_APU');
  const disponivel = total - valor('VL_CRED_DESC_PA_ANT') - camposAnteriores.reduce((s, c) => s + valor(c), 0);
  const saldo = disponivel - valor('VL_CRED_DESC_EFD') - valor('VL_CRED_PER_EFD') - camposOutros.reduce((s, c) => s + valor(c), 0);
  return { VL_TOT_CRED_APU: total, SD_CRED_DISP_EFD: disponivel, SLD_CRED_FIM: saldo };
}

const chaveSaldo = (ler: (c: string) => string) =>
  JSON.stringify(['PER_APU_CRED', 'ORIG_CRED', 'CNPJ_SUC', 'COD_CRED'].map(ler));

export function identificarSaldo(e: Escrituracao, entrada: CamposSaldo) {
  const dados = { ...entrada };
  const periodo = (dados.PER_APU_CRED ?? '').trim();
  dados.PER_APU_CRED = /^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(periodo)
    ? periodo.slice(5, 7) + periodo.slice(0, 4)
    : periodo.replace('/', '');
  if (!/^(0[1-9]|1[0-2])[1-9]\d{3}$/.test(dados.PER_APU_CRED) ||
      periodoIso(dados.PER_APU_CRED).replace('-', '') > e.periodo) {
    throw new Error('Informe um período de apuração do crédito válido, até o mês da escrituração.');
  }
  dados.ORIG_CRED = (dados.ORIG_CRED ?? '').trim().padStart(2, '0');
  dados.CNPJ_SUC = (dados.CNPJ_SUC ?? '').replace(/[.\/\s-]/g, '');
  if (dados.ORIG_CRED === '02' && !cnpjValido(dados.CNPJ_SUC)) throw new Error('Informe um CNPJ válido do cedente do crédito.');
  if (dados.ORIG_CRED === '01' && dados.CNPJ_SUC) throw new Error('Deixe o CNPJ do cedente vazio para crédito de operações próprias.');
  if (!Object.hasOwn(TIPOS_CREDITO, dados.COD_CRED ?? '')) throw new Error('Escolha um código de crédito da tabela 4.3.6.');

  if (dados.ORIG_CRED !== '01' && dados.ORIG_CRED !== '02') throw new Error('Escolha a origem do crédito.');
  return dados;
}

export function prepararCamposSaldo(e: Escrituracao, reg: RegistroSaldo, entrada: CamposSaldo) {
  const dados = identificarSaldo(e, entrada);
  const campos: CamposSaldo = {};
  const calculados = new Set<string>(SALDOS_CALCULADOS);
  for (const { nome } of leiaute.registros[reg].campos.slice(1)) {
    if (calculados.has(nome)) continue;
    const normalizado = normalizarCampo(reg, nome, dados[nome] ?? '');
    if ('erro' in normalizado) throw new Error(normalizado.erro);
    if (nome.startsWith('VL_') && !Number.isSafeInteger(centavos(normalizado.valor))) throw new Error('Valor de crédito fora do limite.');
    campos[nome] = normalizado.valor;
  }
  for (const [nome, valor] of Object.entries(totaisSaldo(campos))) {
    if (!Number.isSafeInteger(valor) || valor < 0) throw new Error('As utilizações ultrapassam o valor do crédito ou o limite de cálculo.');
    campos[nome] = fmtCentavos(valor);
    if (dados[nome]?.trim()) {
      const informado = normalizarCampo(reg, nome, dados[nome]);
      if ('erro' in informado || centavos(informado.valor) !== valor) throw new Error(nome + ' diverge do valor calculado.');
    }
  }
  return campos;
}

export function localizarSaldo(e: Escrituracao, reg: RegistroSaldo, campos: CamposSaldo) {
  const chave = chaveSaldo((c) => campos[c] ?? '');
  const achados = listar(e, reg).filter((r) => chaveSaldo((c) => get(r, c)) === chave);
  if (achados.length > 1) throw new Error('Há mais de um registro com a mesma identificação na escrituração.');
  return achados[0];
}

const chaveManual = (reg: string, ler: (c: string) => string) => reg + ':' + chaveSaldo(ler);

export function saldoManualIdentificado(e: Escrituracao, reg: string, ler: (c: string) => string): boolean {
  return e.saldosCredoresManuais?.includes(chaveManual(reg, ler)) ?? false;
}

function marcarSaldoManual(e: Escrituracao, r: Registro) {
  const ler = (c: string) => get(r, c);
  if (saldoManualIdentificado(e, r.reg, ler)) return;
  const antes = e.saldosCredoresManuais;
  const depois = [...(antes ?? []), chaveManual(r.reg, ler)];
  registrarAcao(e, () => { e.saldosCredoresManuais = depois; }, () => {
    if (antes) e.saldosCredoresManuais = antes;
    else delete e.saldosCredoresManuais;
  });
}

export function gravarSaldo(e: Escrituracao, reg: RegistroSaldo, campos: CamposSaldo, registro?: Registro, origem: OrigemInclusao = 'manual') {
  const existente = localizarSaldo(e, reg, campos);
  if (existente && existente !== registro) throw new Error('Já existe um crédito com o mesmo período, origem, cedente e tipo.');
  if (registro && !listar(e, reg).includes(registro)) throw new Error('O registro de saldo não está mais na escrituração.');
  if (registro && Object.entries(campos).every(([c, v]) => get(registro, c) === v ||
    ((c.startsWith('VL_') || (SALDOS_CALCULADOS as readonly string[]).includes(c)) && v !== '' && get(registro, c) !== '' && centavos(get(registro, c)) === centavos(v)))) return false;
  executar((registro ? 'Editar' : 'Incluir') + ' saldo credor ' + reg, () => {
    if (registro) {
      marcarSaldoManual(e, registro);
      for (const [campo, valor] of Object.entries(campos)) alterar(e, registro, campo, valor);
      marcarSaldoManual(e, registro);
    } else {
      let bloco = listar(e, '1001')[0];
      if (!bloco) {
        bloco = novoRegistro('1001', { IND_MOV: '0' });
        inserir(e, e.raiz, bloco);
      }
      if (!listar(e, '1990').length) inserir(e, e.raiz, novoRegistro('1990'));
      const novo = novoRegistro(reg, campos);
      novo.origemInclusao = origem;
      inserir(e, bloco, novo);
      marcarSaldoManual(e, novo);
      alterar(e, bloco, 'IND_MOV', '0');
    }
  });
  return true;
}

export function excluirSaldo(e: Escrituracao, reg: RegistroSaldo, r: Registro) {
  if (!listar(e, reg).includes(r) || !r.pai) throw new Error('O registro de saldo não está mais na escrituração.');
  const bloco = r.pai;
  executar('Excluir saldo credor ' + reg, () => {
    remover(e, r);
    alterar(e, bloco, 'IND_MOV', bloco.filhos.length ? '0' : '1');
    marcarSaldoManual(e, r);
  });
}
