import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { filhosDe, get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { prepararPlanilhaCadastro, sugerirMapaCadastro } from './planilhaCadastros';
import { lerFolhaPropria } from './planilhaPropria';

const matriz = '12345678000195';
const filial = '12345678000276';
const titulos = ['CNPJ estabelecimento', 'Competência', 'Código do item', 'Descrição', 'Tipo de item', 'Unidade de inventário',
  'NCM', 'Código do serviço', 'Alíquota de ICMS'];

function sessao() {
  const texto = [
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + matriz + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + matriz + '|SC||4202404|||',
    '|0190|UN|Unidade|', '|0200|001-A|Peça||ANT|UN|00|02031100||02||12|',
    '|0205|Peça anterior|01012024|31122024||',
    '|0140|2|FILIAL TESTE|' + filial + '|SC||4202404|||', '|0190|CX|Caixa|', '|0990|8|', '|9999|10|',
  ];
  return lerSped(Buffer.from(texto.join('\n'), 'latin1'), 'teste.txt');
}

function preparar(e: ReturnType<typeof sessao>, ...dados: (string | number)[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), 'Dados');
  const f = lerFolhaPropria(pasta, 'Dados');
  const mapa = sugerirMapaCadastro(f.titulos, [], '0200');
  expect(mapa).toEqual(['cnpj', 'periodo', '0200.COD_ITEM', '0200.DESCR_ITEM', '0200.TIPO_ITEM', '0200.UNID_INV', '0200.COD_NCM', '0200.COD_LST', '0200.ALIQ_ICMS']);
  return prepararPlanilhaCadastro(f, mapa, [e], '0200');
}

it('atualiza a alíquota quando informada, preserva os filhos e inclui serviço sem unidade de estoque', () => {
  const e = sessao();
  const [estab, outro] = listar(e, '0140');
  const [produto] = filhosDe(estab, '0200');
  const previa = preparar(e,
    [matriz, '01/01/2025', ':001-A', '', '', '', '', '', '17,5%'],
    [filial, '2025-01', '001-A', 'Serviço', 9, '', '', '01.01'],
    [matriz, '2025-01', 'B', 'Produto novo', 0, 'UN', '0203.11.00']);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Incluir item', 'Incluir item']);
  previa.aplicar();
  expect([get(produto, 'ALIQ_ICMS'), get(produto, 'DESCR_ITEM'), get(produto, 'UNID_INV')]).toEqual(['17,5', 'Peça', 'UN']);
  expect(filhosDe(produto, '0205')).toHaveLength(1);
  const [servico] = filhosDe(outro, '0200');
  expect([get(servico, 'TIPO_ITEM'), get(servico, 'UNID_INV'), get(servico, 'COD_LST'), servico.origemInclusao, servico.cadastroAvulso])
    .toEqual(['09', '', '0101', 'excel', true]);
  expect(get(filhosDe(estab, '0200')[1], 'COD_NCM')).toBe('02031100');
  desfazer();
  expect(get(produto, 'ALIQ_ICMS')).toBe('12');
  expect(listar(e, '0200')).toEqual([produto]);
});

it('confere 0190 no destino e importa a primeira ocorrência válida', () => {
  const e = sessao();
  const nova = [matriz, '2025-01', 'NOVO', 'Produto novo', 0, 'UN'];
  const previa = preparar(e, nova, nova, [matriz, '2025-01', '001-A', '', '', 'CX'],
    [filial, '2025-01', 'OUTRO', 'Produto da filial', 0, 'CX', '', '', '0']);
  expect(previa.linhas.map((l) => l.detalhe)).toEqual([
    'Cadastro apto.', expect.stringMatching(/Código repetido/),
    expect.stringMatching(/unidade CX no 0190/), 'Cadastro apto.',
  ]);
  previa.aplicar(true);
  expect(listar(e, '0200').map((r) => get(r, 'COD_ITEM'))).toEqual(['001-A', 'NOVO', 'OUTRO']);
  expect(get(listar(e, '0200')[2], 'ALIQ_ICMS')).toBe('0');
  desfazer();
});

it('aceita o primeiro item válido mesmo quando a ocorrência anterior tem unidade ausente', () => {
  const e = sessao();
  const previa = preparar(e, [matriz, '2025-01', 'NOVO', 'Inválido', 0, 'CX'],
    [matriz, '2025-01', 'NOVO', 'Produto válido', 0, 'UN'],
    [matriz, '2025-01', 'NOVO', 'Outra descrição', 0, 'UN'],
    [filial, '2025-01', 'NOVO', 'Produto filial', 0, 'CX']);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Pendência', 'Incluir item', 'Pendência', 'Incluir item']);
  expect(previa.linhas[2].detalhe).toContain('linha 3');
  previa.aplicar(true);
  const [estab, outro] = listar(e, '0140');
  expect(filhosDe(estab, '0200').map((r) => get(r, 'DESCR_ITEM'))).toEqual(['Peça', 'Produto válido']);
  expect(filhosDe(outro, '0200').map((r) => get(r, 'DESCR_ITEM'))).toEqual(['Produto filial']);
});
