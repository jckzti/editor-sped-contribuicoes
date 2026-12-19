import { expect, it } from 'vitest';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { calcularReceitas0111 } from './receitas0111';

function escrituracao(cfops: string[]): Escrituracao {
  const cnpj = '11111111000111';
  const raiz = novoRegistro('0000');
  const nota = novoRegistro('C100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '70' });
  inserirFilho(raiz, nota);
  const receita = { CST_PIS: '01', CST_COFINS: '01' };
  inserirFilho(nota, novoRegistro('C170', { ...receita, CFOP: '5101', VL_ITEM: '120,50' }));
  for (const CFOP of cfops) inserirFilho(nota, novoRegistro('C170', { CFOP, VL_ITEM: '900,00' }));
  const estab = novoRegistro('0140', { CNPJ: cnpj });
  const bloco0 = novoRegistro('0001');
  inserirFilho(raiz, bloco0);
  inserirFilho(bloco0, estab);
  inserirFilho(estab, novoRegistro('0150', { COD_PART: 'P1', COD_PAIS: '1058' }));
  const a010 = novoRegistro('A010', { CNPJ: cnpj });
  inserirFilho(raiz, a010);
  const servico = novoRegistro('A100', { IND_OPER: '1', COD_SIT: '00', COD_PART: 'P1' });
  inserirFilho(a010, servico);
  inserirFilho(servico, novoRegistro('A170', { ...receita, VL_ITEM: '79,50' }));
  return { raiz, cnpj, periodo: '202307' } as Escrituracao;
}

it('desconsidera transferências e soma as vendas e os serviços do mês', () => {
  const e = escrituracao(['5151', '5152', '5153', '5155', '5156', '6151', '6156', '5408', '6409', '5552', '6557', '5658', '6659', '6556']);
  expect(calcularReceitas0111(e, false)).toEqual(['200', '0', '0', '0']);
});

it('exclui a baixa de estoque 5927 e mantém as vendas e os serviços na proposta', () => {
  expect(calcularReceitas0111(escrituracao(['5927']), false)).toEqual(['200', '0', '0', '0']);
});

it('mantém a conferência para CFOP de saída sem classificação segura', () => {
  expect(() => calcularReceitas0111(escrituracao(['5949']), false)).toThrow(/C100 70.*5949/);
});

it.each(['5209', '6209'])('exclui a devolução de transferência %s e mantém as vendas e os serviços na proposta', (cfop) => {
  expect(calcularReceitas0111(escrituracao([cfop]), false)).toEqual(['200', '0', '0', '0']);
});

it('soma C175 de NFC-e pelo valor da operação e classifica CST e regime sem contar C170 do modelo 65', () => {
  const e = escrituracao([]);
  const nfce = novoRegistro('C100', { IND_OPER: '1', COD_MOD: '65', COD_SIT: '00', NUM_DOC: '71' });
  inserirFilho(e.raiz, nfce);
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '80,50', ALIQ_PIS: '1,65', ALIQ_COFINS: '7,6' }));
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5102', CST_PIS: '06', CST_COFINS: '06', VL_OPR: '20' }));
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '15', ALIQ_PIS: '0,65', ALIQ_COFINS: '3' }));
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '6209', VL_OPR: '1000' }));
  inserirFilho(nfce, novoRegistro('C170', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_ITEM: '900' }));
  expect(calcularReceitas0111(e, false)).toEqual(['295,5', '20', '0', '0']);
});

it('lista pendência de C175 ausente ou com CFOP inválido nas NFC-e e ignora canceladas', () => {
  const e = escrituracao([]);
  const nfce = novoRegistro('C100', { IND_OPER: '1', COD_MOD: '65', COD_SIT: '00', NUM_DOC: '71' });
  inserirFilho(e.raiz, nfce);
  inserirFilho(e.raiz, novoRegistro('C100', { IND_OPER: '1', COD_MOD: '65', COD_SIT: '02', NUM_DOC: '72' }));
  expect(() => calcularReceitas0111(e, false)).toThrow(/C100 71: faltam itens C175/);
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5949', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '10' }));
  expect(() => calcularReceitas0111(e, false)).toThrow(/C100 71.*5949/);
});

it('separa receitas cumulativas e não cumulativas de NFC-e por alíquota no regime misto', () => {
  const raiz = novoRegistro('0000');
  const e = { raiz, cnpj: '11111111000111', periodo: '202307' } as Escrituracao;
  const nfce = novoRegistro('C100', { IND_OPER: '1', COD_MOD: '65', COD_SIT: '00' });
  inserirFilho(raiz, nfce);
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '100', ALIQ_PIS: '1,65', ALIQ_COFINS: '7,6' }));
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', VL_OPR: '50', ALIQ_PIS: '0,65', ALIQ_COFINS: '3' }));
  expect(calcularReceitas0111(e, true)).toEqual(['100', '0', '0', '50']);
});

it('exclui remessas e retornos sem receita, inclusive bonificação, doação e brinde', () => {
  const cfops = ['5901', '6901', '5910', '6910', '5911', '6912', '5905', '6906', '5915', '6916', '5917', '6918', '5920', '6921', '5208', '6208', '5554', '6555', '5663', '6664', '7930'];
  expect(calcularReceitas0111(escrituracao(cfops), false)).toEqual(['200', '0', '0', '0']);
});

it('propõe receita zero quando as saídas de NFC-e são exclusivamente sem receita', () => {
  const raiz = novoRegistro('0000');
  const e = { raiz, cnpj: '11111111000111', periodo: '202307' } as Escrituracao;
  const nfce = novoRegistro('C100', { IND_OPER: '1', COD_MOD: '65', COD_SIT: '00' });
  inserirFilho(raiz, nfce);
  inserirFilho(nfce, novoRegistro('C175', { CFOP: '5910', VL_OPR: '100' }));
  expect(calcularReceitas0111(e, false)).toEqual(['0', '0', '0', '0']);
});

it.each(['5501', '6922', '6949', '7949'])('mantém pendência de operação com possível receita %s', (cfop) => {
  expect(() => calcularReceitas0111(escrituracao([cfop]), false)).toThrow(new RegExp(cfop));
});
