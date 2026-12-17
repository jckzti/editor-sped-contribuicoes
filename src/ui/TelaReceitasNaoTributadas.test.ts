import { expect, it } from 'vitest';
import { get, inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { gravarAtualizacaoReceitas, prepararAtualizacaoReceitas } from './editarReceitaNaoTributada';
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

it('separa os CSTs de PIS e Cofins e atualiza apenas o registro revisado', () => {
  const e = escrituracao('0000006', 'Caixa');
  const bloco = novoRegistro('M001');
  inserirFilho(e.raiz, bloco);
  const pis = novoRegistro('M400', { CST_PIS: '06', VL_TOT_REC: '100' });
  const cofins = novoRegistro('M800', { CST_COFINS: '07', VL_TOT_REC: '90' });
  inserirFilho(bloco, pis);
  inserirFilho(bloco, cofins);
  const natureza = novoRegistro('M410', { NAT_REC: '121', VL_REC: '100' });
  inserirFilho(pis, natureza);
  const venda = novoRegistro('C100', { IND_OPER: '1', COD_SIT: '00' });
  inserirFilho(e.raiz, venda);
  inserirFilho(venda, novoRegistro('C170', { CST_PIS: '06', CST_COFINS: '07', CFOP: '5101', VL_ITEM: '125,50' }));
  inserirFilho(venda, novoRegistro('C170', { CST_PIS: '49', CST_COFINS: '49', CFOP: '5927', VL_ITEM: '50' }));
  const propostaPis = prepararAtualizacaoReceitas(e, 'M400');
  expect(propostaPis[0]).toMatchObject({ cst: '06', atual: 10000, novo: 12550 });
  expect(prepararAtualizacaoReceitas(e, 'M800')[0]).toMatchObject({ cst: '07', atual: 9000, novo: 12550 });
  expect(get(pis, 'VL_TOT_REC')).toBe('100');
  expect(gravarAtualizacaoReceitas(e, 'M400', propostaPis)).toBe(1);
  expect(get(pis, 'VL_TOT_REC')).toBe('125,5');
  expect(get(cofins, 'VL_TOT_REC')).toBe('90');
  expect(get(natureza, 'VL_REC')).toBe('100');
  inserirFilho(bloco, novoRegistro('M400', { CST_PIS: '06', VL_TOT_REC: '1', COD_CTA: '2' }));
  expect(prepararAtualizacaoReceitas(e, 'M400')[0].pendencia).toMatch(/Mais de um/);
});
