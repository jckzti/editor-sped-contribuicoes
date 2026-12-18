import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { filhosDe, get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { prepararPlanilhaCadastro, sugerirMapaCadastro } from './planilhaCadastros';
import { lerFolhaPropria } from './planilhaPropria';

const matriz = '12345678000195';
const filial = '12345678000276';
const titulos = ['CNPJ estabelecimento', 'Competência', 'COD_PART', 'Razão social', 'Código do país', 'CNPJ participante', 'CPF', 'Código IBGE', 'Ação'];

function sessao() {
  const texto = [
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + matriz + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + matriz + '|SC||4202404|||',
    '|0150|001-A|FORNECEDOR|1058|11222333000181|||4202404||RUA TESTE|10||CENTRO|',
    '|0140|2|FILIAL TESTE|' + filial + '|SC||4202404|||', '|0990|5|', '|9999|7|',
  ];
  return lerSped(new TextEncoder().encode(texto.join('\n')), 'teste.txt');
}

function preparar(e: ReturnType<typeof sessao>, ...dados: string[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), 'Dados');
  const f = lerFolhaPropria(pasta, 'Dados');
  return prepararPlanilhaCadastro(f, sugerirMapaCadastro(f.titulos, [], '0150'), [e], '0150');
}

it('altera pelo código exato e inclui o mesmo código em outro estabelecimento, preservando campos vazios', () => {
  const e = sessao();
  const [pai, outro] = listar(e, '0140');
  const [original] = filhosDe(pai, '0150');
  const previa = preparar(e, ['12.345.678/0001-95', '01/01/2025', ':001-A', 'Fornecedor revisto'],
    [filial, '2025-01', '001-A', 'Participante novo', '01058', '', '529.982.247-25', '4202404']);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar participante', 'Incluir participante']);
  previa.aplicar();
  expect([get(original, 'COD_PART'), get(original, 'NOME'), get(original, 'CNPJ'), get(original, 'END')])
    .toEqual(['001-A', 'Fornecedor revisto', '11222333000181', 'RUA TESTE']);
  const [novo] = filhosDe(outro, '0150');
  expect([get(novo, 'COD_PAIS'), get(novo, 'CPF'), novo.cadastroAvulso, novo.origemInclusao]).toEqual(['1058', '52998224725', true, 'excel']);
  desfazer();
  expect(filhosDe(outro, '0150')).toEqual([]);
  expect(get(original, 'NOME')).toBe('FORNECEDOR');
});

it('importa a primeira ocorrência válida e bloqueia duplicatas, documentos inválidos e destinos incorretos', () => {
  const e = sessao();
  const repetida = [matriz, '2025-01', 'NOVO', 'Participante', '1058'];
  const previa = preparar(e, repetida, repetida, [matriz, '2025-01', 'OUTRO', 'Outro', '1058', '99'],
    [matriz, '2025-02', 'OUTRO', 'Outro']);
  expect(previa.linhas.map((l) => l.detalhe)).toEqual([
    'Cadastro apto.', expect.stringMatching(/Código repetido/),
    expect.stringMatching(/CNPJ ou CPF válido/), expect.stringMatching(/não estão em aberto/),
  ]);
  previa.aplicar(true);
  expect(listar(e, '0150')).toHaveLength(2);
  expect(get(listar(e, '0150')[1], 'NOME')).toBe('Participante');
  expect(() => preparar(e, ['11222333000181', '2025-01', 'NOVO', 'Novo', '1058'])).toThrow(/CNPJ-raiz/);
});

it('aceita a primeira linha válida quando a anterior com o mesmo código está incompleta', () => {
  const e = sessao();
  const previa = preparar(e, [filial, '2025-01', 'NOVO', '', '1058'],
    [filial, '2025-01', 'NOVO', 'Participante válido', '1058'],
    [filial, '2025-01', 'NOVO', 'Outro nome', '1058']);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Pendência', 'Incluir participante', 'Pendência']);
  expect(previa.linhas[2].detalhe).toContain('linha 3');
  previa.aplicar(true);
  expect(filhosDe(listar(e, '0140')[1], '0150').map((r) => get(r, 'NOME'))).toEqual(['Participante válido']);
});
