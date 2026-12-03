import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { montarForma, type FormaInclusao } from './formasInclusao';
import { participanteDoCadastro, prepararInclusao, type NovoCadastro } from './inclusaoManual';

const cnpj = '12345678000195';
function arquivo() {
  return lerSped(new TextEncoder().encode([
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||', '|0990|4|', '|A001|1|', '|A990|2|', '|C001|1|', '|C990|2|', '|D001|1|', '|D990|2|', '|F001|1|', '|F990|2|', '|9001|0|', '|9990|2|', '|9999|15|', '',
  ].join('\n')), 'sintetica.txt');
}

const novos: NovoCadastro[] = [
  { tipo: '0150', valores: { COD_PART: 'P2', NOME: 'Outro cadastro', COD_PAIS: '1058', CNPJ: '11222333000181', COD_MUN: '4202404' } },
  { tipo: '0190', valores: { UNID: 'UN', DESCR: 'Unidade' } },
  { tipo: '0200', valores: { COD_ITEM: 'I2', DESCR_ITEM: 'Produto', UNID_INV: 'UN', TIPO_ITEM: '00' } },
];

it('simula sem gravar, inclui nota com o participante escolhido e desfaz cadastro e documento juntos', () => {
  const e = arquivo();
  const previa = prepararInclusao(e, cnpj, novos, {
    tipo: 'nota', periodo: '2025-01', numero: '10', serie: '1', dataDocumento: '2025-01-10',
    modelo: '01', operacao: 'entrada', emissao: 'terceiros', participante: participanteDoCadastro(novos[0].valores),
    itens: [{ codigo: 'I2', descricao: 'Produto', unidade: 'UN', quantidade: '1', valorItem: '100', cfop: '1102', pis: { cst: '70' }, cofins: { cst: '70' } }],
  }, { codigoParticipante: 'P2' });
  expect(listar(e, '0150')).toHaveLength(1);
  expect(listar(e, 'C100')).toHaveLength(0);
  previa.confirmar();
  expect(get(listar(e, 'C100')[0], 'COD_PART')).toBe('P2');
  expect(get(listar(e, 'C170')[0], 'COD_ITEM')).toBe('I2');
  const selecionada = listar(e, 'C100')[0];
  prepararInclusao(e, cnpj, [], {
    tipo: 'itens', periodo: '2025-01', nota: { numero: '10' },
    itens: [{ codigo: 'I2', descricao: 'Produto', unidade: 'UN', quantidade: '1', valorItem: '30', cfop: '1102', pis: { cst: '70' }, cofins: { cst: '70' } }],
  }, { nota: selecionada }).confirmar();
  expect(listar(e, 'C170')).toHaveLength(2);
  desfazer();
  expect(listar(e, 'C170')).toHaveLength(1);
  desfazer();
  expect(listar(e, 'C100')).toHaveLength(0);
  expect(listar(e, '0200')).toHaveLength(0);
  expect(listar(e, '0150')).toHaveLength(1);
});

const identificacao = { numero: '10', dataDocumento: '2025-01-10', valorDocumento: '100' };
const tributacao = { PISCst: '70', COFINSCst: '70' };
const credito = { valores: { cst: '70', valorItem: '100' } };
const bem = { ...tributacao, identificacaoBem: '04', utilizacao: '1' };
const casos = [
  ['servico', { ...identificacao, operacao: 'contratado' }, [{ valores: { ...tributacao, valorItem: '100' }, produto: { codigo: 'S1', descricao: 'Serviço' } }], ['A100', 'A170']],
  ['frete', { ...identificacao, natFrete: '1' }, [credito], ['D100', 'D101', 'D105']],
  ['energia', { ...identificacao, dataEntrada: '2025-01-10' }, [credito], ['C500', 'C501', 'C505']],
  ['f100', { PISCst: '08', COFINSCst: '08', indOper: '2', data: '2025-01-10', valor: '100' }, [], ['F100']],
  ['f120', { ...bem, valorEncargo: '100' }, [], ['F120']],
  ['f130', { ...bem, valorAquisicao: '100', parcelas: '1' }, [], ['F130']],
] satisfies [FormaInclusao, Record<string, string>, Parameters<typeof montarForma>[3], string[]][];

it.each(casos)('valida e grava o formulário %s pelos registros esperados', (modo, valores, complementos, registros) => {
  const e = arquivo();
  const usaParticipante = modo !== 'f120' && modo !== 'f130';
  const participante = usaParticipante ? participanteDoCadastro(listar(e, '0150')[0]) : undefined;
  const documento = montarForma(modo, valores, '2025-01', complementos, participante);
  const previa = prepararInclusao(e, cnpj, [], documento, usaParticipante ? { codigoParticipante: 'P1' } : undefined);
  for (const reg of registros) expect(listar(e, reg)).toHaveLength(0);
  previa.confirmar();
  for (const reg of registros) expect(listar(e, reg)).toHaveLength(1);
  if (usaParticipante) expect(get(listar(e, registros[0])[0], 'COD_PART')).toBe('P1');
  desfazer();
  for (const reg of registros) expect(listar(e, reg)).toHaveLength(0);
});

it('preserva a escrituração se um cadastro solicitado já existe', () => {
  const e = arquivo();
  expect(() => prepararInclusao(e, cnpj, [novos[1], { ...novos[0], valores: { ...novos[0].valores, COD_PART: 'P1' } }])).toThrow('já está cadastrado');
  expect(listar(e, '0190')).toHaveLength(0);
});
