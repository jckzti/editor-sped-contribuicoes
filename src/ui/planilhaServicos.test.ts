import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { linhasDe } from '../core/linhas';
import { estadoDaLinha } from './celulas';
import { desfazer } from '../core/operacao';
import { lerFolhaPropria } from './planilhaPropria';
import { prepararPlanilhaServicos, sugerirMapaServico, type TipoFolhaServico } from './planilhaServicos';

const cnpj = '12345678000195';
const periodo = '2025-01';
const chave = 'SERV-2025/0001';
const ids = ['cnpj', 'periodo', 'A100.CHV_NFSE'];
const principal = [...ids, 'A100.IND_OPER', 'A100.IND_EMIT', 'A100.COD_SIT', 'A100.NUM_DOC', 'A100.COD_PART',
  'A100.DT_DOC', 'A100.IND_PGTO', 'A170.NUM_ITEM', 'A170.COD_ITEM', 'A170.VL_ITEM', 'A170.CST_PIS',
  'A170.CST_COFINS', 'A170.NAT_BC_CRED', 'A170.IND_ORIG_CRED', 'A170.VL_PIS'];

function sessao() {
  const linhas = [
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||',
    '|0190|UN|UNIDADE|', '|0200|S1|SERVICO|||UN|09||||||', '|0450|INF|Informação fiscal|', '|0990|7|',
    '|A001|1|', '|A990|2|', '|1001|0|', '|1010|P0001|SC|01|01|||', '|1010|P0002|SC|01|01|||', '|1990|4|', '|9999|17|',
  ];
  return lerSped(new TextEncoder().encode(linhas.join('\n')), 'teste.txt');
}

function folha(tipo: TipoFolhaServico, titulos: string[], ...dados: string[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), tipo);
  const f = lerFolhaPropria(pasta, tipo);
  return { tipo, nome: tipo, folha: f, mapa: sugerirMapaServico(f.titulos, [], tipo) };
}

const reg = [cnpj, periodo, chave, '0', '1', '0', 'NF/001', ':P1', '1/1/25', '1', '01', ':S1', '100,00',
  '50', '50', '03', '1', '1,65'];
const a120 = [...ids, 'sequencial', 'A120.VL_TOT_SERV', 'A120.VL_BC_PIS', 'A120.VL_BC_COFINS', 'A120.LOC_EXE_SERV'];

it('agrupa dois itens A170 da folha Principal na mesma nota A100', () => {
  const e = sessao();
  const primeiro = reg.map((valor, i) => principal[i] === 'A170.IND_ORIG_CRED' ? '0' : valor);
  const segundo = primeiro.map((valor, i) => principal[i] === 'A170.NUM_ITEM' ? '02' : valor);
  const previa = prepararPlanilhaServicos([folha('Principal', principal, primeiro, segundo)], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.notasNovas).toBe(1);
  previa.aplicar();
  expect(listar(e, 'A100')).toHaveLength(1);
  expect(listar(e, 'A170').map((r) => get(r, 'NUM_ITEM'))).toEqual(['1', '2']);
  desfazer();
});

it('importa A110, A111 e A120 na linha do A100 com vários itens e impede gravar complemento inválido', () => {
  const e = sessao();
  const titulos = [...principal, 'A110.COD_INF', 'A110.TXT_COMPL', 'A111.NUM_PROC', 'A111.IND_PROC', 'Número do processo 2', 'Origem do processo 2', ...a120.slice(ids.length)];
  const segundo = reg.map((valor, i) => principal[i] === 'A170.NUM_ITEM' ? '02' : valor);
  const preparar = (processo: string) => prepararPlanilhaServicos([
    folha('Principal', titulos, [...reg, 'INF', 'Texto', 'P0001', '1', processo, '1', '1', '200', '200', '200', '1'], segundo),
  ], [e]);
  const invalida = preparar('AUSENTE');
  expect(invalida.linhas.findLast((l) => l.registro === 'A111')?.detalhe).toMatch(/1010 ou 1020/);
  invalida.aplicar(true);
  expect(listar(e, 'A100')).toHaveLength(0);
  const previa = preparar('P0002');
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.filter((l) => l.resultado === 'Incluir complemento').map((l) => [l.registro, l.linhaExcel]))
    .toEqual([['A110', 2], ['A111', 2], ['A111', 2], ['A120', 2]]);
  previa.aplicar();
  expect(listar(e, 'A100')[0].filhos.map((r) => r.reg)).toEqual(['A110', 'A111', 'A111', 'A120', 'A170', 'A170']);
  expect(listar(e, 'A111').map((r) => get(r, 'NUM_PROC'))).toEqual(['P0001', 'P0002']);
  desfazer();
});

it('inclui A100, A170 e os três tipos de complemento no mesmo lote e permite desfazer', () => {
  const e = sessao();
  const fontes = [
    folha('Principal', principal, reg),
    folha('A110', [...ids, 'A110.COD_INF', 'A110.TXT_COMPL'], [cnpj, periodo, chave, 'INF', 'Texto']),
    folha('A111', [...ids, 'A111.NUM_PROC', 'A111.IND_PROC'], [cnpj, periodo, chave, 'P0001', '1']),
    folha('A120', a120, [cnpj, periodo, chave, '1', '100', '100', '100', '1']),
  ];
  const previa = prepararPlanilhaServicos(fontes, [e]);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Incluir nota e item', 'Incluir complemento', 'Incluir complemento', 'Incluir complemento']);
  expect(listar(e, 'A100')).toHaveLength(0);
  previa.aplicar();
  const [nota] = listar(e, 'A100');
  expect([get(nota, 'CHV_NFSE'), get(nota, 'DT_DOC'), get(nota, 'VL_PIS')]).toEqual([chave, '01012025', '1,65']);
  expect(nota.filhos.map((r) => r.reg)).toEqual(['A110', 'A111', 'A120', 'A170']);
  const alteracao = prepararPlanilhaServicos([
    folha('Principal', [...ids, 'A170.NUM_ITEM', 'A170.VL_ITEM'], [cnpj, periodo, chave, '1', '125']),
    folha('A110', [...ids, 'A110.COD_INF', 'A110.TXT_COMPL'], [cnpj, periodo, chave, 'INF', 'Atualizado']),
    folha('A120', [...ids, 'sequencial', 'A120.VL_TOT_SERV'], [cnpj, periodo, chave, '1', '125']),
  ], [e]);
  expect(alteracao.linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Alterar complemento', 'Alterar complemento']);
  alteracao.aplicar();
  expect(get(listar(e, 'A170')[0], 'COD_ITEM')).toBe('S1');
  expect(get(listar(e, 'A110')[0], 'TXT_COMPL')).toBe('Atualizado');
  expect(listar(e, 'A120')).toHaveLength(1);
  desfazer();
  desfazer();
  expect(listar(e, 'A100')).toHaveLength(0);
});

it('bloqueia crédito de importação sem A120 e rejeita raiz divergente mesmo na folha opcional', () => {
  const e = sessao();
  const f = folha('Principal', principal, reg);
  const previa = prepararPlanilhaServicos([f], [e]);
  expect(previa.linhas[0].detalhe).toMatch(/exige o registro A120/);
  expect(() => prepararPlanilhaServicos([f, folha('A120', a120, ['99999999000100', periodo, chave, '1', '100', '100', '100', '1'])], [e]))
    .toThrow(/CNPJ-raiz/);
});

it('não grava uma segunda NFS-e com a mesma chave fiscal, mesmo se a subsérie divergir', () => {
  const e = sessao();
  const normal = [...reg]; normal[16] = '0';
  const primeira = prepararPlanilhaServicos([folha('Principal', principal, normal)], [e]);
  primeira.aplicar();
  const outra = [...normal]; outra[2] = 'CHAVE-OUTRA';
  const previa = prepararPlanilhaServicos([folha('Principal', [...principal, 'A100.SUB'], [...outra, 'SUB'])], [e]);
  expect(previa.linhas[0].detalhe).toMatch(/mesma chave fiscal/);
  previa.aplicar(true);
  expect(listar(e, 'A100')).toHaveLength(1);
  desfazer();
});

it('mantém a nota cancelada sem filhos e permite resolver pendências de cada item', () => {
  const e = sessao();
  const cancelada = folha('Principal', ['cnpj', 'periodo', 'A100.IND_OPER', 'A100.IND_EMIT', 'A100.COD_SIT', 'A100.NUM_DOC'],
    [cnpj, periodo, '1', '0', '2', 'CANCELADA']);
  prepararPlanilhaServicos([cancelada], [e]).aplicar();
  expect(listar(e, 'A100')[0].filhos).toHaveLength(0);
  expect(get(listar(e, 'A100')[0], 'COD_SIT')).toBe('02');

  const semCadastro = [...reg];
  semCadastro[11] = 'S2';
  semCadastro[16] = '0';
  const fonte = folha('Principal', principal, semCadastro);
  const previa = prepararPlanilhaServicos([fonte], [e]);
  expect(previa.linhas[0].cadastros).toEqual([{ registro: '0200', codigo: 'S2' }]);
  expect(previa.notasNovas).toBe(0);
  const corrigida = prepararPlanilhaServicos([fonte], [e], {}, { 2: { codigos: { '0200': 'S1' } } });
  corrigida.aplicar();
  expect(get(listar(e, 'A170')[0], 'COD_ITEM')).toBe('S1');
  desfazer();
  desfazer();
});

it('permite importar A170 sem código do item após ignorar, mas exige o participante', () => {
  const e = sessao();
  const semCodigo = [...reg];
  semCodigo[11] = '';
  semCodigo[16] = '0';
  const fonte = folha('Principal', principal, semCodigo);
  const previa = prepararPlanilhaServicos([fonte], [e]);
  expect(previa.linhas[0].cadastros).toEqual([{ registro: '0200', codigo: '' }]);
  const ignorada = prepararPlanilhaServicos([fonte], [e], {}, { 2: { acao: 'ignorar' } });
  expect(ignorada.pendencias).toBe(0);
  ignorada.aplicar();
  expect(get(listar(e, 'A170')[0], 'COD_ITEM')).toBe('');
  expect(estadoDaLinha(linhasDe(e, 'servico')[0])).toBe('pendente');
  desfazer();
  semCodigo[7] = '';
  const semParticipante = prepararPlanilhaServicos([folha('Principal', principal, semCodigo)], [e], {}, { 2: { acao: 'ignorar' } });
  expect(semParticipante.pendencias).toBeGreaterThan(0);
});
