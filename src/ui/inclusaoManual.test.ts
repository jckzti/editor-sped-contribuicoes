import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar, set } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { copiarCadastro, copiarParticipante, listarCadastros, participanteDoCadastro, prepararInclusao, type NovoCadastro } from './inclusaoManual';

const cnpj = '12345678000195';
function arquivo() {
  return lerSped(new TextEncoder().encode([
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||', '|0990|4|', '|A001|1|', '|A990|2|', '|C001|1|', '|C990|2|', '|F001|1|', '|F990|2|', '|9001|0|', '|9990|2|', '|9999|13|', '',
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
  const novosDoItem: NovoCadastro[] = [
    { tipo: '0400', valores: { COD_NAT: 'N1', DESCR_NAT: 'Natureza de teste' } },
    { tipo: '0500', valores: { COD_CTA: 'C1', NOME_CTA: 'Conta de teste', DT_ALT: '2025-01-01', COD_NAT_CC: '04', IND_CTA: 'A', NIVEL: '1' } },
  ];
  prepararInclusao(e, cnpj, novosDoItem, {
    tipo: 'itens', periodo: '2025-01', nota: { numero: '10' },
    itens: [{ codigo: 'I2', descricao: 'Produto', unidade: 'UN', quantidade: '1', valorItem: '30', cfop: '1102', natOperacao: { codigo: 'N1' }, contaContabil: 'C1', pis: { cst: '70' }, cofins: { cst: '70' } }],
  }, { nota: selecionada }).confirmar();
  const itens = listar(e, 'C170');
  expect(itens).toHaveLength(2);
  expect(get(itens[1], 'COD_NAT')).toBe('N1');
  expect(get(itens[1], 'COD_CTA')).toBe('C1');
  desfazer();
  expect(listar(e, '0400')).toHaveLength(0);
  expect(listar(e, '0500')).toHaveLength(0);
  expect(listar(e, 'C170')).toHaveLength(1);
  desfazer();
  expect(listar(e, 'C100')).toHaveLength(0);
  expect(listar(e, '0200')).toHaveLength(0);
  expect(listar(e, '0150')).toHaveLength(1);
});

it('vincula F100 ao código selecionado e rejeita a mesma operação após a inclusão', () => {
  const e = arquivo();
  const dados = {
    tipo: 'f100', periodo: '2025-01', indOper: '2', data: '2025-01-10', valor: '250,00',
    participante: participanteDoCadastro(novos[0].valores), codItem: 'I2',
    pis: { cst: '08' }, cofins: { cst: '08' }, descricao: 'Receita de teste',
  } as const;
  prepararInclusao(e, cnpj, novos, dados, { codigoParticipante: 'P2' }).confirmar();
  const [f100] = listar(e, 'F100');
  expect(get(f100, 'COD_PART')).toBe('P2');
  expect(get(f100, 'COD_ITEM')).toBe('I2');
  expect(get(f100, 'VL_OPER')).toBe('250');
  expect(() => prepararInclusao(e, cnpj, [], dados, { codigoParticipante: 'P2' })).toThrow('idêntica já existe');
  desfazer();
  expect(listar(e, 'F100')).toHaveLength(0);
});

it('vincula a NFS-e ao participante escolhido e grava os itens A170 e os totais do A100', () => {
  const e = arquivo();
  const dados = {
    tipo: 'servico', periodo: '2025-01', operacao: 'contratado', emissao: 'terceiros',
    numero: '12', situacao: '00', dataDocumento: '2025-01-10', indPagamento: '0',
    participante: participanteDoCadastro(novos[0].valores), valorIss: '5,00',
    itens: [{
      codigo: 'I2', descricao: 'Serviço de teste', natBcCred: '03', indOrigCred: '0',
      valorItem: '100', pis: { cst: '50', aliquota: '1,65' }, cofins: { cst: '50', aliquota: '7,60' },
    }],
  } as const;
  const previa = prepararInclusao(e, cnpj, novos, { ...dados, itens: [...dados.itens] }, { codigoParticipante: 'P2' });
  expect(listar(e, 'A100')).toHaveLength(0);
  previa.confirmar();
  const [nota] = listar(e, 'A100');
  const [item] = listar(e, 'A170');
  expect(get(nota, 'COD_PART')).toBe('P2');
  expect(get(nota, 'VL_BC_PIS')).toBe('100');
  expect(get(nota, 'VL_PIS')).toBe('1,65');
  expect(get(item, 'NAT_BC_CRED')).toBe('03');
  expect(get(item, 'COD_ITEM')).toBe('I2');
  desfazer();
  expect(listar(e, 'A100')).toHaveLength(0);
});

it('preserva a escrituração se um cadastro solicitado já existe', () => {
  const e = arquivo();
  expect(() => prepararInclusao(e, cnpj, [novos[1], { ...novos[0], valores: { ...novos[0].valores, COD_PART: 'P1' } }])).toThrow('já está cadastrado');
  expect(listar(e, '0190')).toHaveLength(0);
});

it('lista participante de outra escrituração e evita substituir um código do destino', () => {
  const destino = arquivo();
  const outro = arquivo();
  outro.periodo = '202502';
  const local = listar(destino, '0150')[0];
  const externo = listar(outro, '0150')[0];
  set(externo, 'NOME', 'Fornecedor de outro mês');
  set(externo, 'CNPJ', '');
  const lista = listarCadastros([destino, outro], destino, cnpj, '0150');
  expect(lista.map(({ codigo, local }) => [codigo, local])).toEqual([['P1', true], ['P1', false]]);
  const locais = new Map([['P1', local]]);
  expect(copiarParticipante(externo, locais)).toMatchObject({ COD_PART: 'P1-2', NOME: 'Fornecedor de outro mês' });
  expect(copiarParticipante(local, locais)).toBe('P1');
});

it('lista produtos do cadastro 0200 e mantém o produto do destino quando há conflito de código', () => {
  const destino = arquivo();
  const outro = arquivo();
  outro.periodo = '202502';
  prepararInclusao(destino, cnpj, novos.slice(1)).confirmar();
  prepararInclusao(outro, cnpj, [novos[1], { ...novos[2], valores: { ...novos[2].valores, DESCR_ITEM: 'Produto de outro período' } }]).confirmar();
  const linhas = listarCadastros([destino, outro], destino, cnpj, '0200');
  expect(linhas.map(({ codigo, local }) => [codigo, local])).toEqual([['I2', true], ['I2', false]]);
  expect(copiarCadastro('0200', linhas[1].registro, new Map([['I2', linhas[0].registro]])))
    .toMatchObject({ COD_ITEM: 'I2-2', DESCR_ITEM: 'Produto de outro período', UNID_INV: 'UN' });
  desfazer();
  desfazer();
});

it('calcula a contribuição em centavos e preserva a edição até mudar base ou alíquota', async () => {
  const { alterarCampoInclusao, CALCULO_TRIBUTO } = await import('./inclusaoManual');
  const mudar = (v: Record<string, string>, campo: string, texto: string) => alterarCampoInclusao(v, campo, texto, CALCULO_TRIBUTO);
  const calculado = mudar({ base: '1,00' }, 'aliquota', '0,50');
  expect(calculado.valor).toBe('0,01');
  const manual = mudar(calculado, 'valor', '0,03');
  expect(mudar(manual, 'cst', '50').valor).toBe('0,03');
  expect(mudar(manual, 'base', '100,30').valor).toBe('0,50');
  expect(mudar(manual, 'aliquota', '0').valor).toBe('0,00');
  expect(mudar(manual, 'base', '').valor).toBe('');
  expect(mudar(manual, 'aliquota', 'abc').valor).toBe('');
  expect(alterarCampoInclusao({ PISBase: '100,30', COFINSValor: '4,00' }, 'PISAliquota', '1,65',
    [{ base: 'PISBase', aliquota: 'PISAliquota', valor: 'PISValor' }])).toMatchObject({ PISValor: '1,65', COFINSValor: '4,00' });
});
