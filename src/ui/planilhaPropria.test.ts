import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar, set } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { lerFolhaPropria, prepararPlanilhaPropria, sugerirMapa } from './planilhaPropria';

const cnpj = '12345678000195';
function destino() {
  return lerSped(new TextEncoder().encode([
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||',
    '|0190|UN|UNIDADE|', '|0200|I1|ITEM|||UN|01|48211000||48|||', '|0990|6|',
    '|C001|0|', `|C010|${cnpj}|2|`,
    '|C100|0|1|P1|01|00|001|1||10012025|10012025|100|1|0|0|100|9|0|0|0|0|0|0|0|0|0|0|0|0|0|',
    '|C170|1|I1||1|UN|100|0|0|000|1101||0|0|0|0|0|0|0|||0|0|0|50|100|1,65|||1,65|50|100|7,6|||7,6||',
    '|C990|4|', '|M001|1|', '|M990|2|', '|9001|0|', '|9990|2|', '|9999|16|',
  ].join('\n')), 'teste.txt');
}

const cabecalhos = ['Produto', 'Ação', 'Estabelecimento', 'Nº da linha', 'Número NF', 'Competência',
  'C100.IND_OPER', 'C100.IND_EMIT', 'C100.COD_MOD', 'C100.SER', 'C100.COD_PART', 'C100.COD_SIT',
  'C100.DT_DOC', 'C100.IND_PGTO', 'C100.IND_FRT', 'C100.VL_DOC',
  'Valor total', 'C170.CFOP', 'C170.CST_PIS', 'C170.CST_COFINS', 'C170.UNID'];

function linha(nota: string, item: string, acao: string, valor: string, total = '') {
  return ['I1', acao, cnpj, item, nota, '2025-01', '0', '1', '01', '1', 'P1', '00', '10/01/2025', '1', '9',
    total, valor, '1101', '50', '50', 'UN'];
}

function preparar(e: ReturnType<typeof destino>, linhas: (string | number)[][], acoes = {}, titulos = cabecalhos) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...linhas]), 'Itens');
  const folha = lerFolhaPropria(pasta, 'Itens');
  return prepararPlanilhaPropria(folha, sugerirMapa(folha.titulos), [e], acoes);
}

it('aplica edição, novo item com sequencial livre e nova nota a partir da mesma folha e desfaz tudo', () => {
  const e = destino();
  const linhas = [linha('1', '001', 'Alterar', '125'), linha('1', '5', 'Automático', '20'), linha('2', '3', 'Incluir', '40', '40')];
  const previa = preparar(e, linhas);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Incluir item', 'Incluir nota e item']);
  expect(listar(e, 'C170')).toHaveLength(1);
  previa.aplicar();
  const notas = listar(e, 'C100');
  expect(notas.map((r) => [get(r, 'NUM_DOC'), r.filhos.map((f) => get(f, 'NUM_ITEM'))])).toEqual([['1', ['1', '5']], ['2', ['3']]]);
  expect(get(notas[0].filhos[0], 'VL_ITEM')).toBe('125');
  expect(get(notas[0].filhos[0], 'VL_PIS')).toBe('1,65');
  expect(get(notas[1], 'VL_DOC')).toBe('40');
  desfazer();
  expect(listar(e, 'C170').map((r) => get(r, 'VL_ITEM'))).toEqual(['100']);
  expect(listar(e, 'C100')).toHaveLength(1);
});

it('bloqueia ambiguidades, períodos fechados e chaves numéricas, e permite corrigir a ação na prévia', () => {
  const e = destino();
  const nova = linha('1', '7', 'Alterar', '20');
  expect(preparar(e, [nova]).linhas[0].detalhe).toMatch(/não localizado/);
  expect(preparar(e, [nova], { 2: 'incluir' }).linhas[0].resultado).toBe('Incluir item');
  expect(preparar(e, [nova, nova], { 2: 'incluir' }).linhas[1].detalhe).toMatch(/repetidos/);
  const fora = [...nova];
  fora[5] = '2025-02';
  expect(preparar(e, [fora]).linhas[0].detalhe).toMatch(/em aberto/);
  const conflito = preparar(e, [linha('2', '1', 'Incluir', '20', '20'), linha('2', '2', 'Incluir', '30', '30')]);
  expect(conflito.linhas[1].detalhe).toMatch(/conflitantes/);
  expect(() => conflito.aplicar()).toThrow(/pendências/);
  const chaveNumerica = preparar(e, [[...nova, 1e43]], {}, [...cabecalhos, 'Chave NF']);
  expect(chaveNumerica.linhas[0].detalhe).toContain('texto de 44 dígitos');
  expect(listar(e, 'C170')).toHaveLength(1);
});

it('localiza nota pela chave de acesso sem depender do cabeçalho ou da posição das colunas', () => {
  const e = destino();
  const chave = '52060433009911002506550120000007800267301615';
  set(listar(e, 'C100')[0], 'CHV_NFE', chave);
  const titulos = ['Valor do item [C170.VL_ITEM]', 'Chave NF', 'Competência', 'CNPJ estabelecimento [cnpjEstab]', 'Nº da linha'];
  const previa = preparar(e, [['150', chave, '2025-01', cnpj, '1']], {}, titulos);
  expect(previa.linhas[0]).toMatchObject({ nota: '1', item: '1', resultado: 'Alterar item' });
  previa.aplicar();
  expect(get(listar(e, 'C170')[0], 'VL_ITEM')).toBe('150');
  desfazer();
});
