import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { dvChave } from '../core/util';
import { prepararPlanilhaNfce, sugerirMapaNfce } from './planilhaNfce';
import { lerFolhaPropria } from './planilhaPropria';

const cnpj = '12345678000195';
const base = '422501' + cnpj + '65' + '001000000123100000000';
const chave = base + dvChave(base);
const titulos = ['CNPJ estabelecimento', 'Período', 'Chave da NFC-e', 'CFOP', 'CST_PIS', 'CST_COFINS', 'ALIQ_PIS', 'ALIQ_COFINS', 'VL_OPR'];
const linha = [cnpj, '01/01/2025', ':' + chave, '5102', '01', '01', '1,65', '7,60', '100'];

function sessao(duplicada = false) {
  const nota = '|C100|1|0||65|00|1|123|' + chave + '|01012025|01012025|150|0|0|0|150|9|0|0|0|0|0|0|0|0|0|0|0|0|';
  const texto = [
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + cnpj + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + cnpj + '|SC||4202404|||', '|0990|3|',
    '|C001|0|', '|C010|' + cnpj + '|2|', nota, ...(duplicada ? [nota] : []), '|C990|4|', '|9999|9|',
  ];
  return lerSped(new TextEncoder().encode(texto.join('\n')), 'teste.txt');
}

function preparar(e: ReturnType<typeof sessao>, ...dados: (string | number)[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), 'Dados');
  const folha = lerFolhaPropria(pasta, 'Dados');
  return prepararPlanilhaNfce(folha, sugerirMapaNfce(folha.titulos, []), [e]);
}

it('vincula ao C100 existente, distingue alíquotas e preserva os campos vazios ao editar', () => {
  const e = sessao();
  const [nota] = listar(e, 'C100');
  const dadosNota = [...nota.campos];
  const novaAliquota = [...linha.slice(0, 6), '0,65', '3', '50'];
  const previa = preparar(e, linha, novaAliquota);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  expect(nota.filhos.map((r) => [r.reg, r.origemInclusao, get(r, 'VL_OPR')])).toEqual([['C175', 'excel', '100'], ['C175', 'excel', '50']]);
  const outraImportacao = preparar(e, [...linha.slice(0, 8), '120'], [...novaAliquota.slice(0, 8), '']);
  expect(outraImportacao.linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Sem alterações']);
  outraImportacao.aplicar();
  expect(nota.filhos.map((r) => get(r, 'VL_OPR'))).toEqual(['120', '50']);
  expect(nota.campos).toEqual(dadosNota);
  desfazer();
  desfazer();
  expect(nota.filhos).toEqual([]);
});

it('aponta chave numérica, período incorreto e vínculo ambíguo', () => {
  const e = sessao();
  expect(preparar(e, [cnpj, '01/2025', Number(chave), ...linha.slice(3)]).linhas[0].detalhe).toMatch(/texto no Excel/);
  expect(preparar(e, [cnpj, '2025-02', ...linha.slice(2)]).linhas[0].detalhe).toMatch(/NFC-e não localizada/);
  expect(preparar(sessao(true), linha).linhas[0].detalhe).toMatch(/Mais de um C100/);
  expect(() => preparar(e, ['11222333000181', ...linha.slice(1)])).toThrow(/CNPJ-raiz/);
});

it('importa um C100 novo para vários C175 e atualiza o cabeçalho e os detalhes após confirmação', () => {
  const e = sessao();
  const baseNova = '422501' + cnpj + '65' + '001000000124100000000';
  const nova = baseNova + dvChave(baseNova);
  const prepararCompleta = (...dados: string[][]) => {
    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([
      [...titulos, 'C100.COD_SIT', 'C100.DT_DOC', 'C100.VL_DOC', 'C100.IND_PGTO', 'C100.IND_FRT'], ...dados,
    ]), 'Dados');
    const folha = lerFolhaPropria(pasta, 'Dados');
    return prepararPlanilhaNfce(folha, sugerirMapaNfce(folha.titulos, [], true), [e], {}, {}, true);
  };
  const item = (cfop: string, total: string, valor: string) =>
    [cnpj, '2025-01', nova, cfop, '01', '01', '1,65', '7,6', valor, '00', '01/01/2025', total, '0', '9'];
  const cria = prepararCompleta(item('5102', '120', '100'), item('5405', '120', '20'));
  expect(cria.pendencias, JSON.stringify(cria.linhas)).toBe(0);
  expect(cria.notasNovas).toBe(1);
  expect(() => cria.aplicar()).toThrow(/Confirme/);
  expect(listar(e, 'C100')).toHaveLength(1);
  cria.aplicar(false, true);
  const [nota] = listar(e, 'C100').filter((r) => get(r, 'CHV_NFE') === nova);
  expect([get(nota, 'NUM_DOC'), get(nota, 'VL_DOC'), nota.filhos.length]).toEqual(['124', '120', 2]);
  const muda = prepararCompleta(item('5102', '150', '130'), item('5405', '150', '20'));
  expect(muda.pendencias).toBe(0);
  expect(muda.linhas[0].cabecalhoNfce).toBe('alterar');
  muda.aplicar(false, true);
  expect([get(nota, 'VL_DOC'), get(nota.filhos[0], 'VL_OPR')]).toEqual(['150', '130']);
  const conflito = prepararCompleta(item('5102', '140', '120'), item('5405', '150', '20'));
  expect(conflito.pendencias).toBe(2);
  conflito.aplicar(true, true);
  expect(get(nota, 'VL_DOC')).toBe('150');
  desfazer();
  desfazer();
  expect(listar(e, 'C100')).toHaveLength(1);
});

it('consolida linhas com a mesma combinação, substitui o total e não duplica na reimportação', () => {
  const e = sessao();
  preparar(e, linha).aplicar();
  const repetidas = () => preparar(e, linha, [...linha.slice(0, 6), '1,6500', '7,6', '110']);
  const previa = repetidas();
  expect(previa.pendencias).toBe(0);
  expect(previa.linhas[0]).toMatchObject({ resultado: 'Alterar item', consolidacaoNfce: true });
  expect(previa.linhas[0].detalhe).toContain('VL_OPR=210');
  expect(() => previa.aplicar()).toThrow(/Confirme/);
  previa.aplicar(false, true);
  const reg = listar(e, 'C175')[0];
  expect(get(reg, 'VL_OPR')).toBe('210');
  expect(repetidas().linhas.map((l) => l.resultado)).toEqual(['Sem alterações', 'Sem alterações']);
  expect(listar(e, 'C175')).toHaveLength(1);
  desfazer();
  expect(get(reg, 'VL_OPR')).toBe('100');
  desfazer();
});
