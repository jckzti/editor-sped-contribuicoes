import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { prepararPlanilhaCadastro, sugerirMapaCadastro } from './planilhaCadastros';
import { lerFolhaPropria } from './planilhaPropria';

const matriz = '12345678000195';
const filial = '12345678000276';
const titulos = ['CNPJ estabelecimento', 'Competência', 'Código da conta', 'Data de alteração', 'Conta referencial',
  'Nome da conta', 'Natureza da conta', 'Tipo de conta', 'Nível', 'CNPJ específico da conta'];

function sessao() {
  const texto = [
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + matriz + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + matriz + '|SC||4202404|||',
    '|0140|2|FILIAL TESTE|' + filial + '|SC||4202404|||',
    '|0500|01012024|01|A|2|01.02|Conta original|R01||',
    '|0500|01012024|01|A|2|01.02|Outra conta|R02||', '|0990|6|', '|9999|8|',
  ];
  return lerSped(new TextEncoder().encode(texto.join('\n')), 'teste.txt');
}

function preparar(e: ReturnType<typeof sessao>, ...dados: (string | number | Date)[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), 'Dados');
  const f = lerFolhaPropria(pasta, 'Dados');
  const mapa = sugerirMapaCadastro(f.titulos, [], '0500');
  expect(mapa).toEqual(['cnpj', 'periodo', '0500.COD_CTA', '0500.DT_ALT', '0500.COD_CTA_REF', '0500.NOME_CTA',
    '0500.COD_NAT_CC', '0500.IND_CTA', '0500.NIVEL', '0500.CNPJ_EST']);
  return prepararPlanilhaCadastro(f, mapa, [e], '0500');
}

it('distingue contas por data e referencial e grava a inclusão no bloco 0 da escrituração', () => {
  const e = sessao();
  const [original, outra] = listar(e, '0500');
  const previa = preparar(e,
    [filial, '01/01/2025', ':01.02', new Date(2024, 0, 1), 'R01', 'Conta revisada'],
    [matriz, '2025-01', '01.02', '15/01/25', 'R01', 'Conta nova', 1, 'a', 3, '12.345.678/0002-76']);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar conta', 'Incluir conta']);
  previa.aplicar();
  expect([get(original, 'NOME_CTA'), get(original, 'NIVEL'), get(outra, 'NOME_CTA')]).toEqual(['Conta revisada', '2', 'Outra conta']);
  const nova = listar(e, '0500').find((r) => get(r, 'NOME_CTA') === 'Conta nova')!;
  expect([nova.pai?.reg, nova.origemInclusao, nova.cadastroAvulso, get(nova, 'DT_ALT'), get(nova, 'CNPJ_EST'), get(nova, 'COD_NAT_CC')])
    .toEqual(['0001', 'excel', true, '15012025', filial, '01']);
  desfazer();
  expect(listar(e, '0500')).toEqual([original, outra]);
  expect(get(original, 'NOME_CTA')).toBe('Conta original');
});

it('importa a primeira ocorrência e detecta duplicidade, data futura e CNPJ específico inexistente', () => {
  const e = sessao();
  const nova = ['2025-01', 'X', '10/01/2025', '', 'Conta nova', '01', 'S', '1'];
  const previa = preparar(e, [matriz, ...nova], [filial, ...nova],
    [matriz, '2025-01', 'Y', '01/02/2025', '', 'Data futura', '01', 'A', '1'],
    [matriz, '2025-01', 'Z', '01/01/2025', '', 'Filial ausente', '01', 'A', '1', '12345678000357']);
  expect(previa.linhas.map((l) => l.detalhe)).toEqual([
    'Cadastro apto.', expect.stringMatching(/referencial repetida/),
    expect.stringMatching(/posterior ao fim/), expect.stringMatching(/deve constar no 0140/),
  ]);
  previa.aplicar(true);
  expect(listar(e, '0500')).toHaveLength(3);
  expect(get(listar(e, '0500')[2], 'NOME_CTA')).toBe('Conta nova');
});

it('aceita a primeira conta válida depois de uma ocorrência incompleta e distingue referenciais', () => {
  const e = sessao();
  const previa = preparar(e, [matriz, '2025-01', 'X', '10/01/2025', 'R01', '', '01', 'A', '1'],
    [filial, '2025-01', 'X', '10/01/2025', 'R01', 'Conta válida', '01', 'A', '1'],
    [matriz, '2025-01', 'X', '10/01/2025', 'R01', 'Outro nome', '01', 'A', '1'],
    [matriz, '2025-01', 'X', '10/01/2025', 'R02', 'Outro referencial', '01', 'A', '1']);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Pendência', 'Incluir conta', 'Pendência', 'Incluir conta']);
  expect(previa.linhas[2].detalhe).toContain('linha 3');
  previa.aplicar(true);
  expect(listar(e, '0500').filter((r) => get(r, 'COD_CTA') === 'X').map((r) => get(r, 'NOME_CTA')))
    .toEqual(['Conta válida', 'Outro referencial']);
  desfazer();
});
