import { expect, it } from 'vitest';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { buscarContasReceita } from './TelaReceitasNaoTributadas';

function escrituracao(codigo: string, nome: string): Escrituracao {
  const raiz = novoRegistro('0000');
  const bloco = novoRegistro('0001');
  inserirFilho(raiz, bloco);
  inserirFilho(bloco, novoRegistro('0500', { COD_CTA: codigo, NOME_CTA: nome }));
  return { raiz } as Escrituracao;
}

it('busca por código ou nome somente no plano de contas da escrituração selecionada', () => {
  const janeiro = escrituracao('0000006', 'Créditos a recuperar');
  const fevereiro = escrituracao('0000042', 'Caixa filial');
  expect(buscarContasReceita(janeiro, '0000006').map(([codigo]) => codigo)).toEqual(['0000006']);
  expect(buscarContasReceita(janeiro, ' creditos ').map(([codigo]) => codigo)).toEqual(['0000006']);
  expect(buscarContasReceita(janeiro, 'caixa')).toEqual([]);
  expect(buscarContasReceita(fevereiro, 'CAIXA').map(([codigo]) => codigo)).toEqual(['0000042']);
});
