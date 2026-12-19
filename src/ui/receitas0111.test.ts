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
