import { expect, it } from 'vitest';
import { configPadrao, recalcularApuracao, registrarOriginal } from '../core/apuracao';
import { indices } from '../core/cadastros';
import { estadoDaLinha } from './celulas';
import { editarCampos } from '../core/edicao';
import { verificarPerfil } from '../core/apuracao/perfil';
import { colunas, linhasDe, valor } from '../core/linhas';
import { get, listar, novoRegistro, set } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { abrirEscrituracao } from '../core/sessao';
import { prepararSpedFiscal } from './spedFiscal';

const cnpj = '12345678000195';
const utf8 = (linhas: string[]) => new TextEncoder().encode(linhas.join('\n'));
const registro = (reg: string, campos: Record<string, string>) => '|' + novoRegistro(reg, campos).campos.join('|') + '|';
const pessoa = registro('0150', { COD_PART: 'F1', NOME: 'Fornecedor', COD_PAIS: '1058', CNPJ: '11222333000181', COD_MUN: '4202404' });
const produto = registro('0200', { COD_ITEM: 'I1', DESCR_ITEM: 'Insumo', UNID_INV: 'UN', TIPO_ITEM: '01' });
const nota = (num: string) => registro('C100', { IND_OPER: '0', IND_EMIT: '1', COD_PART: 'F1', COD_MOD: '01', COD_SIT: '00',
  NUM_DOC: num, SER: '1', DT_DOC: '10012025', VL_DOC: '100', VL_MERC: '100', VL_ICMS: '12' });
const item = registro('C170', { NUM_ITEM: '3', COD_ITEM: 'I1', DESCR_COMPL: 'Lote de teste', QTD: '1', UNID: 'UN',
  VL_ITEM: '100', CFOP: '1102', CST_COFINS: '70' });

function destino() {
  return abrirEscrituracao(utf8([
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', '|0110|1|2|1||', '|0111|1000|0|0|0|1000|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`, pessoa, '|0990|6|',
    '|C001|0|', `|C010|${cnpj}|2|`, nota('10'), item, '|C990|5|',
    '|D001|1|', '|D990|2|', '|M001|1|', '|M990|2|', '|9001|0|', '|9990|2|', '|9999|18|', '',
  ]), 'contribuicoes.txt');
}
const fiscal = utf8([
  `|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`, '|0001|0|', pessoa, produto, '|0990|4|',
  '|C001|0|', nota('10'), item, nota('11'), item, nota('011'), item, '|C990|8|', '|9001|0|', '|9990|2|', '|9999|15|', '',
]);

it('ignora notas já lançadas e repetições do lote, preserva itens e identifica tributação vazia', () => {
  const e = destino();
  const previa = prepararSpedFiscal(fiscal, [e]);
  expect(previa).toMatchObject({ total: 3, prontas: 1, duplicadas: 2, tributacaoPendente: 1 });
  expect(listar(e, 'C100')).toHaveLength(1);
  const [incluida] = previa.aplicar();
  const [novo] = incluida.nota.filhos;
  expect(get(novo, 'NUM_ITEM')).toBe('3');
  expect(get(novo, 'DESCR_COMPL')).toBe('Lote de teste');
  expect(get(novo, 'CST_PIS')).toBe('');
  expect(get(incluida.nota, 'VL_ICMS')).toBe('12');
  expect(colunas('item').find((c) => c.id === 'origemInclusao')?.rotulo).toBe('Origem');
  expect(linhasDe(e, 'item').map((l) => valor(l, 'origemInclusao'))).toEqual(['SPED Contribuições', 'SPED Fiscal']);
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(true);
  set(novo, 'CST_PIS', '70');
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(false);
  expect(prepararSpedFiscal(fiscal, [e])).toMatchObject({ prontas: 0, duplicadas: 3 });
  desfazer();
  expect(listar(e, 'C100')).toHaveLength(1);
});

it('importa CT-e contratado uma vez e deixa D101/D105 disponíveis para completar', () => {
  const e = destino();
  const chave = '4'.repeat(43) + '8';
  const frete = registro('D100', { IND_OPER: '0', IND_EMIT: '1', COD_PART: 'F1', COD_MOD: '57', COD_SIT: '00',
    NUM_DOC: '55', SER: '1', CHV_CTE: chave, DT_DOC: '10012025', VL_DOC: '100', VL_SERV: '80', VL_ICMS: '12', 'TP_CT-e': '0' });
  const saida = frete.replace('|D100|0|', '|D100|1|').replace(chave, '7'.repeat(44));
  const txt = utf8([`|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`, '|0001|0|',
    pessoa, '|0990|3|', '|D001|0|', frete, frete, saida, '|D990|5|', '|9001|0|', '|9990|2|', '|9999|11|', '']);
  const previa = prepararSpedFiscal(txt, [e], [], 'frete');
  expect(previa).toMatchObject({ total: 3, prontas: 1, duplicadas: 1, tributacaoPendente: 1 });
  expect(previa.pendentes[0].motivo).toMatch(/Frete prestado/);
  const [incluida] = previa.aplicar();
  expect(get(incluida.nota, 'CHV_CTE')).toBe(chave);
  expect(get(incluida.nota, 'COD_PART')).toBe('F1');
  expect(get(incluida.nota, 'VL_ICMS')).toBe('12');
  const [linha] = linhasDe(e, 'frete');
  expect(valor(linha, 'origemInclusao')).toBe('SPED Fiscal');
  expect(get(linha.pis!, 'CST_PIS')).toBe('');
  expect(estadoDaLinha(linha)).toBe('pendente');
  expect(get(linha.cofins!, 'CST_COFINS')).toBe('');
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(true);
  for (const [r, s] of [[linha.pis!, 'PIS'], [linha.cofins!, 'COFINS']] as const) {
    set(r, 'IND_NAT_FRT', '3');
    set(r, 'VL_ITEM', '80');
    set(r, 'CST_' + s, '70');
  }
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(false);
  expect(estadoDaLinha(linha)).not.toBe('pendente');
  expect(prepararSpedFiscal(txt, [e], [], 'frete').prontas).toBe(0);
  desfazer();
  expect(listar(e, 'D100')).toHaveLength(0);
});

it('confere duplicidade em períodos salvos e recusa TXT incompatível', () => {
  const e = destino();
  const outro = destino();
  outro.periodo = '202412';
  set(listar(outro, 'C100')[0], 'NUM_DOC', '11');
  expect(prepararSpedFiscal(fiscal, [e], [outro])).toMatchObject({ prontas: 0, duplicadas: 3 });
  expect(() => prepararSpedFiscal(fiscal, [outro])).toThrow('Abra a escrituração');
  expect(() => prepararSpedFiscal(utf8(['|0000|006|0|||01012025|31012025|EMPRESA|']), [e])).toThrow('EFD ICMS/IPI');
});

it('importa contas C500 usando as posições do SPED Fiscal, preservando a apuração pendente', () => {
  const e = destino();
  registrarOriginal(e);
  const cfg = { ...configPadrao(), saldoCredor: 'somente-mes', ordemUsoCredito: 'anteriores-primeiro', receitaBruta0111: 'manter', preservarRetencaoCredito: false } as const;
  const campos = Array<string>(34).fill('');
  const chave = '4'.repeat(43) + '8';
  Object.assign(campos, { 0: 'C500', 1: '0', 2: '1', 3: 'F1', 4: '66', 5: '00', 6: '1', 7: '2',
    8: '04', 9: '72', 10: '10012025', 11: '11012025', 12: '300,50', 18: '290', 19: '50,11',
    23: '3,11', 24: '12,22', 27: chave });
  const conta = () => '|' + campos.join('|') + '|';
  const energia = conta();
  campos[4] = '29';
  campos[27] = '';
  const agua = conta();
  campos[7] = '3';
  const outraSubserie = conta();
  campos[1] = '1';
  campos[9] = '73';
  const txt = utf8([`|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', pessoa, '|0990|3|', '|C001|0|', energia, energia, agua, outraSubserie, conta(), '|C990|7|', '|9999|12|', '']);
  const previa = prepararSpedFiscal(txt, [e], [], 'energia');
  expect(previa, JSON.stringify(previa.pendentes)).toMatchObject({ total: 5, prontas: 3, duplicadas: 1, tributacaoPendente: 3 });
  expect(previa.pendentes[0].motivo).toMatch(/documentos de entrada/);
  previa.aplicar();
  desfazer();
  expect(listar(e, 'C500')).toHaveLength(0);
  const [incluida] = previa.aplicar();
  const camposEsperados = { NUM_DOC: '72', SUB: '2', DT_ENT: '11012025', VL_DOC: '300,50', VL_ICMS: '50,11', CHV_DOCe: chave };
  for (const [campo, valorEsperado] of Object.entries(camposEsperados)) expect(get(incluida.nota, campo)).toBe(valorEsperado);
  const linhas = linhasDe(e, 'energia');
  expect(linhas.every((l) => get(l.doc, 'COD_PART') === 'F1' && estadoDaLinha(l) === 'pendente')).toBe(true);
  expect(linhas.map((l) => valor(l, 'origemInclusao'))).toEqual(['SPED Fiscal', 'SPED Fiscal', 'SPED Fiscal']);
  expect(prepararSpedFiscal(txt, [e], [], 'energia')).toMatchObject({ prontas: 0, duplicadas: 4 });
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(true);
  expect(recalcularApuracao([e], cfg)[0]).toMatchObject({ recalculada: false, avisos: expect.arrayContaining([expect.objectContaining({ codigo: 'SPED_FISCAL_TRIBUTACAO_PENDENTE' })]) });
  for (const linha of linhas) {
    expect(get(linha.pis!, 'VL_PIS')).toBe('');
    expect(get(linha.cofins!, 'VL_COFINS')).toBe('');
    expect(editarCampos(linha, { 'C501.VL_ITEM': '300,50', 'C501.CST_PIS': '70', 'C505.VL_ITEM': '300,50', 'C505.CST_COFINS': '70' }).ok).toBe(true);
  }
  expect(verificarPerfil(e).some((a) => a.codigo === 'SPED_FISCAL_TRIBUTACAO_PENDENTE')).toBe(false);
  expect(linhas.every((l) => estadoDaLinha(l) !== 'pendente')).toBe(true);
  const resultado = recalcularApuracao([e], cfg)[0];
  expect(resultado, JSON.stringify(resultado.avisos)).toMatchObject({ recalculada: true });
});

it('copia apenas cadastros referenciados pelo código e relaciona recusas sem duplicatas', () => {
  const e = destino();
  const participanteNovo = pessoa.replace('|F1|', '|F2|').replace('|Fornecedor|', '|Fornecedor no Fiscal|');
  const participanteRecusado = pessoa.replace('|F1|', '|F3|');
  const itemNovo = item.replace('|I1|', '|I2|');
  const produtoNovo = registro('0200', { COD_ITEM: 'I2', DESCR_ITEM: 'Produto Fiscal', COD_BARRA: '12345678',
    UNID_INV: 'CX', TIPO_ITEM: '01', COD_NCM: '48211000', ALIQ_ICMS: '12,00' });
  const notaCom = (num: string, participante: string) => nota(num).replace('|F1|', '|' + participante + '|');
  const txt = utf8([`|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', participanteNovo, participanteRecusado, '|0190|CX|Caixa no Fiscal|', produtoNovo, '|0990|6|', '|C001|0|',
    notaCom('11', 'F2'), itemNovo, notaCom('12', 'F2'), itemNovo, notaCom('11', 'F2'), itemNovo,
    notaCom('13', 'F3'), itemNovo.replace('|I2|', '|SEM-CAD|'), '|C990|10|', '|9999|19|', '']);
  const previa = prepararSpedFiscal(txt, [e]);
  expect(previa).toMatchObject({ prontas: 2, duplicadas: 1, tributacaoPendente: 2 });
  expect(previa.recusados).toMatchObject([
    { registro: 'C100', numero: '13', motivo: 'Item SEM-CAD ausente no cadastro 0200.' },
    { registro: 'C170', numero: '13', item: '3', motivo: 'Item SEM-CAD ausente no cadastro 0200.' },
  ]);
  expect(indices(e).estabs.get(cnpj)?.part.has('F2')).toBe(false);
  const incluidas = previa.aplicar();
  expect(incluidas.map((i) => get(i.nota, 'COD_PART'))).toEqual(['F2', 'F2']);
  const cadastro = indices(e).estabs.get(cnpj)!;
  expect([...cadastro.part.keys()]).toEqual(['F1', 'F2']);
  expect([...cadastro.item.keys()]).toEqual(['I2']);
  expect(get(cadastro.item.get('I2')!, 'COD_BARRA')).toBe('12345678');
  expect(get(cadastro.item.get('I2')!, 'UNID_INV')).toBe('CX');
  expect(get(cadastro.unid.get('CX')!, 'DESCR')).toBe('Caixa no Fiscal');
  expect(linhasDe(e, 'item').filter((l) => estadoDaLinha(l) === 'pendente')).toHaveLength(2);
  desfazer();
  expect(indices(e).estabs.get(cnpj)?.part.has('F2')).toBe(false);
  expect(indices(e).estabs.get(cnpj)?.item.has('I2')).toBe(false);
});
