import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { linhasDe } from '../core/linhas';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { idLinha } from './importarExcel';
import { lerFolhaPropria } from './planilhaPropria';
import { prepararPlanilhaOperacoes, sugerirMapaOperacao, type TipoFolhaOperacao } from './planilhaOperacoes';

const cnpj = '12345678000195';
const destino = [cnpj, '2025-01'];
const campos = ['cnpj', 'periodo', 'Identificador do editor', 'F100.IND_OPER', 'F100.DT_OPER', 'F100.VL_OPER', 'F100.CST_PIS', 'F100.CST_COFINS'];
const principal = [...destino, '', '2', '10/01/2025', '50', '08', '08'];

function sessao() {
  return lerSped(new TextEncoder().encode([
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + cnpj + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + cnpj + '|SC||4202404|||', '|0990|3|',
    '|F001|1|', '|F990|2|', '|1001|0|', '|1010|P0001|SC|01|01|||', '|1010|P0002|SC|01|01|||', '|1990|4|', '|9999|10|',
  ].join('\n')), 'teste.txt');
}

function folha(tipo: TipoFolhaOperacao, titulos: string[], ...dados: string[][]) {
  return folhaDoRegistro('F100', tipo, titulos, ...dados);
}

function folhaDoRegistro(principal: 'F100' | 'F120' | 'F130', tipo: TipoFolhaOperacao, titulos: string[], ...dados: string[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), tipo);
  const f = lerFolhaPropria(pasta, tipo);
  return { tipo, nome: tipo, folha: f, mapa: sugerirMapaOperacao(f.titulos, [], tipo, principal) };
}

it('inclui operação e processo, altera pelo identificador exportado e preserva os campos vazios', () => {
  const e = sessao();
  const f = folha('Principal', [...campos, 'Número do processo', 'Origem do processo', 'Número do processo 2', 'Origem do processo 2'],
    [...principal, 'P0001', '1', 'P0002', '1']);
  const previa = prepararPlanilhaOperacoes([f], [e]);
  expect(previa.linhas.map((l) => [l.resultado, l.processosVinculados])).toEqual([['Incluir operação', 2]]);
  previa.aplicar();
  const identificador = idLinha(linhasDe(e, 'f100')[0]);
  expect(listar(e, 'F111').map((r) => get(r, 'NUM_PROC'))).toEqual(['P0001', 'P0002']);
  const titulos = ['cnpj', 'periodo', 'Identificador do editor', 'F100.VL_OPER', 'F100.DT_OPER', 'F111.NUM_PROC', 'F111.IND_PROC'];
  const alteracao = prepararPlanilhaOperacoes([folha('Principal', titulos, [...destino, identificador, '75', '', 'P0001', '1'])], [e]);
  expect(alteracao.linhas[0].resultado).toBe('Alterar operação');
  alteracao.aplicar();
  expect(get(listar(e, 'F100')[0], 'VL_OPER')).toBe('75');
  expect(get(listar(e, 'F100')[0], 'DT_OPER')).toBe('10012025');
  expect(listar(e, 'F111')).toHaveLength(2);
  desfazer();
  desfazer();
  expect(listar(e, 'F100')).toHaveLength(0);
});

it('importa F120 e F129, valida as bases e preserva os campos omitidos', () => {
  const e = sessao();
  const cabecalho = ['cnpj', 'periodo', 'Identificador do editor', 'F120.NAT_BC_CRED', 'F120.IDENT_BEM_IMOB', 'F120.IND_UTIL_BEM_IMOB',
    'F120.VL_OPER_DEP', 'F120.PARC_OPER_NAO_BC_CRED', 'F120.CST_PIS', 'F120.ALIQ_PIS', 'F120.CST_COFINS', 'F120.ALIQ_COFINS', 'F129.NUM_PROC', 'F129.IND_PROC', 'Número do processo 2', 'Origem do processo 2'];
  const f = folhaDoRegistro('F120', 'Principal', cabecalho, [...destino, 'ID desconhecido', '09', '01', '1', '100,005', '20', '50', '1,65', '50', '7,6', 'P0001', '1', 'P0002', '1']);
  const previa = prepararPlanilhaOperacoes([f], [e], {}, 'F120');
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  expect(previa.linhas[0].detalhe).toContain('Incluir como novo F120');
  const [r] = listar(e, 'F120');
  expect([get(r, 'VL_OPER_DEP'), get(r, 'VL_BC_PIS'), get(r, 'VL_BC_COFINS'), get(r, 'VL_PIS'), get(r, 'VL_COFINS')]).toEqual(['100,01', '80,01', '80,01', '1,32', '6,08']);
  expect(listar(e, 'F129').map((r) => get(r, 'NUM_PROC'))).toEqual(['P0001', 'P0002']);
  const identificador = idLinha(linhasDe(e, 'imobDepreciacao')[0]);
  const nova = ['cnpj', 'periodo', 'Identificador do editor', 'F120.DESC_BEM_IMOB', 'F120.VL_OPER_DEP'];
  const gerar = (encargo: string) => prepararPlanilhaOperacoes([
    folhaDoRegistro('F120', 'Principal', nova, [...destino, identificador, 'Máquina', encargo]),
  ], [e], {}, 'F120');
  expect(gerar('200').linhas[0].detalhe).toMatch(/VL_BC_PIS/);
  gerar('').aplicar();
  expect(listar(e, 'F120')).toHaveLength(1);
  expect(get(r, 'DESC_BEM_IMOB')).toBe('Máquina');
  expect(get(r, 'VL_OPER_DEP')).toBe('100,01');
  expect(get(r, 'VL_PIS')).toBe('1,32');
  desfazer();
  desfazer();
  expect(listar(e, 'F120')).toHaveLength(0);
});

it('propõe inclusão com identificador desconhecido e recusa processos incompletos, ausentes ou repetidos', () => {
  const e = sessao();
  const linhas = folha('Principal', [...campos, 'NUM_PROC', 'IND_PROC', 'NUM_PROC_2', 'IND_PROC_2', 'Ação', 'Vínculo'],
    [...destino, 'ID inválido', ...principal.slice(3)], [...principal, 'P0001'], [...principal, 'AUSENTE', '1'],
    [...principal, 'P0001', '1', 'P0001', '1'], [cnpj, '2025-02', '4', ...principal.slice(3)]);
  expect(linhas.mapa.slice(-2)).toEqual(['', '']);
  const previa = prepararPlanilhaOperacoes([linhas], [e]);
  expect(previa.linhas.map((l) => l.detalhe)).toEqual([
    expect.stringMatching(/Incluir como novo F100/), expect.stringMatching(/número e origem/),
    expect.stringMatching(/1010 ou 1020/), expect.stringMatching(/Processo repetido/), expect.stringMatching(/não estão em aberto/),
  ]);
  expect(previa.pendencias).toBe(4);
  expect(previa.notasNovas).toBe(1);
  previa.aplicar(true);
  expect(listar(e, 'F100')).toHaveLength(1);
  desfazer();
});

it('importa a aquisição e o processo vinculado, valida a periodicidade e preserva o crédito ao editar a descrição', () => {
  const e = sessao();
  const titulos = ['cnpj', 'periodo', 'Identificador do editor', 'Vínculo', 'F130.NAT_BC_CRED', 'F130.IDENT_BEM_IMOB',
    'F130.IND_UTIL_BEM_IMOB', 'F130.MES_OPER_AQUIS', 'F130.VL_OPER_AQUIS', 'F130.PARC_OPER_NAO_BC_CRED',
    'F130.IND_NR_PARC', 'F130.CST_PIS', 'F130.ALIQ_PIS', 'F130.CST_COFINS', 'F130.ALIQ_COFINS', 'F139.NUM_PROC', 'F139.IND_PROC', 'Número do processo 2', 'Origem do processo 2'];
  const linha = (mes: string, indicador: string) =>
    folhaDoRegistro('F130', 'Principal', titulos, [...destino, 'ID desconhecido', 'BEM-1', '10', '1', '1', mes,
      '1250', '50', indicador, '50', '1,65', '50', '7,6', 'P0001', '1', 'P0002', '1']);
  const preparar = (...folhas: ReturnType<typeof folhaDoRegistro>[]) => prepararPlanilhaOperacoes(folhas, [e], {}, 'F130');
  expect(preparar(linha('02/2025', '2')).linhas[0].detalhe).toMatch(/mês da aquisição/);
  expect(preparar(linha('01/2025', '9')).linhas[0].detalhe).toMatch(/VL_BC_PIS/);
  const previa = preparar(linha('01/2025', '2'));
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  expect(previa.linhas[0].detalhe).toContain('Incluir como novo F130');
  const [r] = listar(e, 'F130');
  expect(['MES_OPER_AQUIS', 'VL_BC_CRED', 'VL_BC_PIS', 'VL_PIS', 'VL_COFINS'].map((campo) => get(r, campo)))
    .toEqual(['012025', '1200', '100', '1,65', '7,6']);
  expect(r.filhos.map((filho) => get(filho, 'NUM_PROC'))).toEqual(['P0001', 'P0002']);
  const id = idLinha(linhasDe(e, 'imobAquisicao')[0]);
  const alteracao = preparar(folhaDoRegistro('F130', 'Principal',
    ['cnpj', 'periodo', 'ID do editor', 'F130.DESC_BEM_IMOB'], [...destino, id, 'Máquina']));
  alteracao.aplicar();
  expect(get(r, 'DESC_BEM_IMOB')).toBe('Máquina');
  expect(get(r, 'VL_COFINS')).toBe('7,6');
  desfazer();
  desfazer();
  expect(listar(e, 'F130')).toHaveLength(0);
  expect(listar(e, 'F139')).toHaveLength(0);
});

it('arredonda as bases de PIS e Cofins informadas no F120 antes de conferir a depreciação', () => {
  const e = sessao();
  const colunas = ['cnpj', 'periodo', 'F120.NAT_BC_CRED', 'F120.IDENT_BEM_IMOB', 'F120.IND_UTIL_BEM_IMOB',
    'F120.VL_OPER_DEP', 'F120.PARC_OPER_NAO_BC_CRED', 'F120.CST_PIS', 'F120.ALIQ_PIS',
    'F120.CST_COFINS', 'F120.ALIQ_COFINS', 'F120.VL_BC_PIS', 'F120.VL_BC_COFINS'];
  const gerar = (cofins: string) => prepararPlanilhaOperacoes([
    folhaDoRegistro('F120', 'Principal', colunas, [...destino, '09', '01', '1', '100,005', '20',
      '50', '1,65', '50', '7,6', '80,005', cofins]),
  ], [e], {}, 'F120');
  expect(gerar('80,004').linhas[0].detalhe).toMatch(/VL_BC_COFINS/);
  const previa = gerar('80,014');
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  const [r] = listar(e, 'F120');
  expect([get(r, 'VL_BC_PIS'), get(r, 'VL_BC_COFINS')]).toEqual(['80,01', '80,01']);
});
