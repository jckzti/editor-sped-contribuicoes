import { linhasPendentesDeApuracao, registrosPendentesDeApuracao } from './apuracaoUi';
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
import { prepararInclusao } from './inclusaoManual';
import { prepararLoteSpedFiscal, prepararSpedFiscal } from './spedFiscal';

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
  for (const [reg, r, t] of [['D101', linha.pis!, 'PIS'], ['D105', linha.cofins!, 'COFINS']] as const) {
    expect(editarCampos(linha, { [reg + '.CST_' + t]: '98', [reg + '.VL_BC_' + t]: '0', [reg + '.ALIQ_' + t]: '0', [reg + '.VL_' + t]: '0' }).ok).toBe(true);
    expect(get(r, 'CST_' + t)).toBe('98');
  }
  expect(estadoDaLinha(linha)).not.toBe('pendente');
  expect(prepararSpedFiscal(txt, [e], [], 'frete').prontas).toBe(0);
  desfazer(); // Cofins
  desfazer(); // PIS
  desfazer(); // Importação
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

it('aceita CST 98 zerado na entrada fiscal e recalcula sem gerar crédito', () => {
  const e = destino();
  registrarOriginal(e);
  const cfg = { ...configPadrao(), saldoCredor: 'somente-mes', ordemUsoCredito: 'anteriores-primeiro', receitaBruta0111: 'manter', preservarRetencaoCredito: false } as const;
  const item98 = registro('C170', { NUM_ITEM: '1', COD_ITEM: 'I1', QTD: '1', UNID: 'UN', VL_ITEM: '270', CFOP: '1949',
    CST_PIS: '98', VL_BC_PIS: '0,00', ALIQ_PIS: '0,0000', VL_PIS: '0',
    CST_COFINS: '98', VL_BC_COFINS: '0,00', ALIQ_COFINS: '0,0000', VL_COFINS: '0' });
  const txt = utf8([`|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', pessoa, produto, '|0990|4|', '|C001|0|', nota('11'), item98, '|C990|4|', '|9999|10|', '']);
  const previa = prepararSpedFiscal(txt, [e]);
  expect(previa).toMatchObject({ prontas: 1, tributacaoPendente: 0, avisos: [] });
  const [incluida] = previa.aplicar();
  const [novo] = incluida.nota.filhos;
  const linha = linhasDe(e, 'item').find((l) => l.reg === novo)!;
  expect(estadoDaLinha(linha)).toBe('nova');
  expect(recalcularApuracao([e], cfg)[0].recalculada).toBe(true);
  expect(listar(e, 'M100')).toHaveLength(0);
  expect(listar(e, 'M500')).toHaveLength(0);
  for (const s of ['PIS', 'COFINS']) {
    expect(get(novo, 'CST_' + s)).toBe('98');
    expect(get(novo, 'VL_BC_' + s)).toBe('0,00');
    expect(get(novo, 'ALIQ_' + s)).toBe('0,0000');
    expect(get(novo, 'VL_' + s)).toBe('0');
  }
  for (const [campo, valor] of [['VL_BC_PIS', ''], ['ALIQ_PIS', '0,0001'], ['VL_PIS', '0,01'], ['QUANT_BC_PIS', '1']]) {
    const original = get(novo, campo);
    set(novo, campo, valor);
    expect(estadoDaLinha(linha)).toBe('pendente');
    set(novo, campo, original);
  }
});

it('localiza apenas itens ligados ao erro de CFOP e deixa a grade limpa após corrigir', () => {
  const e = destino();
  registrarOriginal(e);
  const cfg = { ...configPadrao(), saldoCredor: 'somente-mes', ordemUsoCredito: 'anteriores-primeiro', receitaBruta0111: 'manter', preservarRetencaoCredito: false } as const;
  const [itemComErro] = linhasDe(e, 'item');
  const valores = { 'C170.CFOP': '2551', 'C170.CST_PIS': '50', 'C170.VL_BC_PIS': '100', 'C170.ALIQ_PIS': '1,65', 'C170.VL_PIS': '1,65' };
  expect(editarCampos(itemComErro, valores).ok).toBe(true);
  const resultado = recalcularApuracao([e], cfg)[0];
  expect(resultado.recalculada).toBe(false);
  const codigos = resultado.avisos.filter((a) => a.codigo === 'APURACAO_CFOP_SEM_NAT_BC').map((a) => a.codigo);
  expect(codigos).toEqual(['APURACAO_CFOP_SEM_NAT_BC']);
  const afetados = () => registrosPendentesDeApuracao(e, cfg.cfopNatBc, codigos);
  expect(linhasPendentesDeApuracao(e, 'item', afetados()).map((l) => l.reg)).toEqual([itemComErro.reg]);
  expect(linhasPendentesDeApuracao(e, 'frete', afetados())).toEqual([]);
  expect(editarCampos(itemComErro, { 'C170.CFOP': '2102' }).ok).toBe(true);
  expect(linhasPendentesDeApuracao(e, 'item', afetados())).toEqual([]);
  expect(recalcularApuracao([e], cfg)[0].recalculada).toBe(true);
});

it('importa 0150 e 0200 avulsos por código, CNPJ e período e preserva a origem', () => {
  const e = destino();
  const outroMes = destino();
  outroMes.periodo = '202412';
  set(listar(outroMes, '0150')[0], 'COD_PART', 'F2');
  const outroEstabelecimento = destino();
  set(listar(outroEstabelecimento, '0140')[0], 'CNPJ', '11222333000181');
  set(listar(outroEstabelecimento, '0150')[0], 'COD_PART', 'F2');
  const cadastroNovo = pessoa.replace('|F1|', '|F2|').replace('|Fornecedor|', '|Novo fornecedor|');
  const produtoCx = registro('0200', { COD_ITEM: 'I2', DESCR_ITEM: 'Produto em caixa', UNID_INV: 'CX', TIPO_ITEM: '01' });
  const txt = utf8([`|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', pessoa.replace('|Fornecedor|', '|Nome que não deve sobrescrever|'), cadastroNovo, cadastroNovo,
    '|0190|UN|Unidade|', '|0190|CX|Caixa|', produto, produtoCx, produtoCx, produtoCx.replace('|I2|', '|I3|').replace('|CX|', '|KG|'),
    '|0990|11|', '|9999|13|', '']);
  const registroSalvo = destino();
  set(listar(registroSalvo, '0150')[0], 'COD_PART', 'F2');
  expect(prepararSpedFiscal(txt, [e], [registroSalvo], 'cadastros')).toMatchObject({ prontas: 2, duplicadas: 4 });
  const previa = prepararSpedFiscal(txt, [e], [outroMes, outroEstabelecimento], 'cadastros');
  expect(previa).toMatchObject({ prontas: 3, duplicadas: 3, total: 7 });
  expect(previa.recusados).toMatchObject([{ registro: '0200', numero: 'I3', motivo: 'Unidade de inventário KG sem cadastro 0190.' }]);
  expect(listar(e, '0150')).toHaveLength(1);
  const incluidos = previa.aplicar();
  expect(incluidos.map(({ nota }) => nota.reg)).toEqual(['0150', '0200', '0200']);
  expect(incluidos.every(({ nota }) => nota.cadastroAvulso)).toBe(true);
  expect(linhasDe(e, 'participante').map((l) => valor(l, 'origemInclusao'))).toEqual(['SPED Contribuições', 'SPED Fiscal']);
  expect(linhasDe(e, 'produto').map((l) => valor(l, 'origemInclusao'))).toEqual(['SPED Fiscal', 'SPED Fiscal']);
  expect(listar(e, '0190').map((r) => get(r, 'UNID'))).toEqual(['UN', 'CX']);
  expect(get(listar(e, '0150')[0], 'NOME')).toBe('Fornecedor');
  expect(prepararSpedFiscal(txt, [e], [], 'cadastros')).toMatchObject({ prontas: 0, duplicadas: 6 });
  expect(() => previa.aplicar()).toThrow(/mudaram desde a prévia/);
  desfazer();
  expect(listar(e, '0150')).toHaveLength(1);
  expect(listar(e, '0200')).toHaveLength(0);
  expect(listar(e, '0190')).toHaveLength(0);
});

it('confere cada período aberto, ignora duplicatas entre arquivos e desfaz o lote de uma vez', () => {
  const janeiro = destino();
  const fevereiro = abrirEscrituracao(utf8([
    `|0000|006|0|||01022025|28022025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`, '|0990|3|', '|C001|1|', '|C990|2|', '|M001|1|', '|M990|2|', '|9999|9|',
  ]), 'fevereiro.txt');
  const texto = new TextDecoder().decode(fiscal);
  const bytesMes = (inicio: string, fim: string, data: string) => new TextEncoder().encode(
    texto.replace('01012025', inicio).replace('31012025', fim).replaceAll('10012025', data),
  );
  const lote = prepararLoteSpedFiscal([
    { nome: 'janeiro.txt', bytes: fiscal },
    { nome: 'março.txt', bytes: bytesMes('01032025', '31032025', '10032025') },
    { nome: 'janeiro-cópia.txt', bytes: fiscal },
    { nome: 'fevereiro.txt', bytes: utf8([
      `|0000|020|0|01022025|28022025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
      '|0001|0|', pessoa, produto, '|0990|4|', '|C001|0|',
      nota('20').replace('10012025', '10022025'), item, '|C990|4|', '|9999|9|',
    ]) },
  ], [janeiro, fevereiro], [], 'nota');
  expect(lote.arquivos[1].erro).toContain('2025-03');
  expect(lote.arquivos[2].previa).toMatchObject({ prontas: 0, duplicadas: 3 });
  expect(listar(janeiro, 'C100')).toHaveLength(1);
  expect(listar(fevereiro, 'C100')).toHaveLength(0);
  expect(lote.aplicar().map((notas) => notas.length)).toEqual([1, 0, 0, 1]);
  desfazer();
  expect(listar(janeiro, 'C100')).toHaveLength(1);
  expect(listar(fevereiro, 'C100')).toHaveLength(0);
});

it('importa contas 0500 por código e data sem remover contas avulsas nem duplicar arquivos', () => {
  const e = destino();
  prepararInclusao(e, cnpj, [{ tipo: '0500', avulso: true, valores: {
    COD_CTA: '1.01', DT_ALT: '2025-01-01', COD_NAT_CC: '01', IND_CTA: 'A', NIVEL: '1', NOME_CTA: 'Conta local', COD_CTA_REF: 'REF',
  } }]).confirmar();
  const bytes = utf8([
    `|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', '|0500|01012025|01|A|1|1.01|Existente|', '|0500|02012025|01|A|1|1.01|Outra data|',
    '|0500|01012025|01|A|1|1.02|Nova|', '|0500|01012025|01|X|1|1.03|Tipo inválido|', '|0990|6|', '|9999|8|',
  ]);
  const previa = prepararLoteSpedFiscal([{ nome: 'contas.txt', bytes }, { nome: 'copia.txt', bytes }], [e], [], 'contas');
  expect(previa.arquivos[0].previa).toMatchObject({ prontas: 2, duplicadas: 1, pendentes: [{ numero: '1.03' }] });
  expect(previa.arquivos[1].previa).toMatchObject({ prontas: 0, duplicadas: 3 });
  expect(linhasDe(e, 'conta')).toHaveLength(1);
  previa.aplicar();
  const linhas = linhasDe(e, 'conta');
  expect(linhas.map((l) => [valor(l, '0500.NOME_CTA'), valor(l, 'origemInclusao')])).toEqual([
    ['Conta local', 'Manual'], ['Outra data', 'SPED Fiscal'], ['Nova', 'SPED Fiscal'],
  ]);
  expect(get(linhas[1].reg, 'CNPJ_EST')).toBe('');
  expect(get(linhas[0].reg, 'COD_CTA_REF')).toBe('REF');
  desfazer();
  expect(linhasDe(e, 'conta')).toHaveLength(1);
  desfazer();
});

it('importa apenas o 0190 avulso, descarta duplicatas no lote e preserva unidades sem uso', () => {
  const e = destino();
  prepararInclusao(e, cnpj, [{ tipo: '0190', avulso: true, valores: { UNID: 'CX', DESCR: 'Caixa local' } }]).confirmar();
  const bytes = utf8([
    `|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', '|0190|CX|Caixa do Fiscal|', '|0190|KG|Quilograma|', '|0190|L|', '|0190|LONGAAA|Inválida|',
    produto, '|0990|7|', '|9999|9|',
  ]);
  const previa = prepararLoteSpedFiscal([{ nome: 'unidades.txt', bytes }, { nome: 'copia.txt', bytes }], [e], [], 'unidades');
  expect(previa.arquivos[0].previa).toMatchObject({ prontas: 1, duplicadas: 1 });
  expect(previa.arquivos[0].previa?.recusados.map((r) => r.numero)).toEqual(['L', 'LONGAAA']);
  expect(previa.arquivos[1].previa).toMatchObject({ prontas: 0, duplicadas: 2 });
  previa.aplicar();
  expect(linhasDe(e, 'unidade').map((l) => [get(l.reg, 'DESCR'), valor(l, 'origemInclusao')])).toEqual([
    ['Caixa local', 'Manual'], ['Quilograma', 'SPED Fiscal'],
  ]);
  expect(listar(e, '0200')).toHaveLength(0);
  desfazer();
  expect(linhasDe(e, 'unidade')).toHaveLength(1);
  desfazer();
});

it('grava apenas os zeros por quantidade do C170 em branco no SPED Fiscal', () => {
  const e = destino();
  const campos = ['QUANT_BC_PIS', 'ALIQ_PIS_QUANT', 'QUANT_BC_COFINS', 'ALIQ_COFINS_QUANT'];
  const itemComTributos = (num: string, valores: string[]) => registro('C170', {
    NUM_ITEM: num, COD_ITEM: 'I1', QTD: '1', UNID: 'UN', VL_ITEM: '50', CFOP: '1102',
    CST_PIS: '70', CST_COFINS: '70', VL_PIS: '0', VL_COFINS: '0',
    ...Object.fromEntries(campos.map((campo, i) => [campo, valores[i]])),
  });
  const txt = utf8([
    `|0000|020|0|01012025|31012025|EMPRESA TESTE|${cnpj}||SC|12345678|4202404|||A|1|`,
    '|0001|0|', pessoa, produto, '|0990|4|', '|C001|0|', nota('11'),
    itemComTributos('1', ['0', '0,00', '0.000', '00,0']),
    itemComTributos('2', ['2', '0,005', '3', '0,006']),
    '|C990|5|', '|9001|0|', '|9990|2|', '|9999|13|',
  ]);
  const [incluida] = prepararSpedFiscal(txt, [e]).aplicar();
  expect(incluida.nota.filhos.map((r) => campos.map((c) => get(r, c)))).toEqual([
    ['', '', '', ''], ['2', '0,005', '3', '0,006'],
  ]);
  expect(get(incluida.nota.filhos[0], 'VL_PIS')).toBe('0');
  desfazer();
});
