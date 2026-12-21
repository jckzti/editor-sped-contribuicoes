import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { escreverTexto } from '../core/escritor';
import { lerSped } from '../core/leitor';
import { get, inserirFilho, listar, novoRegistro } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { gravarPropostas0111, gravarRateio, incluirRateio, prepararProposta0111, prepararValoresRateio, TabelaPendencias0111, TelaRateio } from './TelaRateio';

function escrituracao(inicio: string, fim: string) {
  return lerSped(new TextEncoder().encode([
    '|0000|006|0|||' + inicio + '|' + fim + '|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|0|', '|0110|3|2|1||', '|0111|100|20|5|30|155|', '|0990|5|', '|9999|6|',
  ].join('\n')), inicio + '.txt');
}

it('soma as parcelas por centavo e recusa valores inválidos', () => {
  expect(prepararValoresRateio(['0,10', '0,20', '0', '0']).REC_BRU_TOTAL).toBe('0,3');
  expect(() => prepararValoresRateio(['1,005', '0', '0', '0'])).toThrow();
  expect(() => prepararValoresRateio(['0', '-1', '0', '0'])).toThrow();
});

it('grava o total e as parcelas apenas no período escolhido e permite desfazer', () => {
  const janeiro = escrituracao('01012025', '31012025');
  const fevereiro = escrituracao('01022025', '28022025');
  const [registro] = listar(fevereiro, '0111');
  gravarRateio(fevereiro, registro, ['100,01', '20,02', '5', '30']);
  expect(get(registro, 'REC_BRU_TOTAL')).toBe('155,03');
  expect(get(registro, 'REC_BRU_NCUM_TRIB_MI')).toBe('100,01');
  expect(get(listar(janeiro, '0111')[0], 'REC_BRU_TOTAL')).toBe('155');
  expect(fevereiro.alterada).toBe(true);
  expect(fevereiro.referencia0111?.valores).toEqual([10001, 2002, 500, 3000, 15503]);
  desfazer();
  expect(get(registro, 'REC_BRU_TOTAL')).toBe('155');
  expect(get(registro, 'REC_BRU_NCUM_TRIB_MI')).toBe('100');
  expect(fevereiro.referencia0111).toBeUndefined();
});

it('abre o primeiro período com 0111 e mostra a edição e o resumo em vez da grade detalhada', () => {
  const semRateio = lerSped(new TextEncoder().encode([
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|12345678000195|SC|4202404||00|9|',
    '|0001|0|', '|0110|1|1|1||', '|0990|4|', '|9999|5|',
  ].join('\n')), 'janeiro.txt');
  const fevereiro = escrituracao('01022025', '28022025');
  const html = renderToStaticMarkup(createElement(TelaRateio, {
    escrituracoes: [semRateio, fevereiro], versao: 0, mudou: () => {}, criterioDaEmpresa: () => 'ajustar-pelo-delta' as const,
  }));
  expect(html).toContain('value="' + fevereiro.id + '" selected=""');
  expect(html).toContain('Receita bruta do período');
  expect(html).toContain('Resumo por período');
  for (const titulo of ['Interno tributado', 'Interno não tributado', 'Exportação', 'Cumulativa', 'Receita bruta total']) {
    expect(html).toContain('>' + titulo + '</th>');
  }
  expect(html).toContain('Ajustar o 0111 pela variação da receita editada');
  expect(html).toContain('Sem registro 0111');
  expect(html).toContain('Editar valores');
});

function semRegistro0111(metodo: string) {
  const texto = escreverTexto(escrituracao('01012025', '31012025'))
    .replace('|0110|3|2|1||', '|0110|3|' + metodo + '|1||')
    .replace(/\|0111\|[^\r\n]*[\r\n]+/, '');
  return lerSped(new TextEncoder().encode(texto), 'sem-0111.txt');
}

it('oferece inclusão e grava um 0111 sob o 0110 proporcional, sem duplicar e com desfazer', () => {
  const e = semRegistro0111('2');
  const html = renderToStaticMarkup(createElement(TelaRateio, {
    escrituracoes: [e], versao: 0, mudou: () => {},
  }));
  expect(html).toContain('Incluir 0111');
  expect(listar(e, '0111')).toHaveLength(0);
  incluirRateio(e, ['10,10', '2,20', '0', '0']);
  const [registro] = listar(e, '0111');
  expect(registro.pai).toBe(listar(e, '0110')[0]);
  expect(escreverTexto(e)).toContain('|0111|10,1|2,2|0|0|12,3|');
  expect(() => incluirRateio(e, ['1', '2', '3', '4'])).toThrow();
  desfazer();
  expect(listar(e, '0111')).toHaveLength(0);
});

it('recusa inclusão quando o 0110 indica apropriação direta', () => {
  const e = semRegistro0111('1');
  expect(() => incluirRateio(e, ['10', '0', '0', '0'])).toThrow(/rateio proporcional/);
  expect(listar(e, '0111')).toHaveLength(0);
});

it('propõe receitas tributadas e cumulativas e grava somente 0111 após confirmação', () => {
  const e = semRegistro0111('2');
  const bloco = novoRegistro('C001', { IND_MOV: '0' });
  const estab = novoRegistro('C010', { CNPJ: e.cnpj });
  const nota = novoRegistro('C100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '10' });
  const m = novoRegistro('M200', { VL_TOT_CONT_NC_PER: '33' });
  inserirFilho(e.raiz, bloco);
  inserirFilho(e.raiz, m);
  inserirFilho(bloco, estab);
  inserirFilho(estab, nota);
  for (const [pis, cofins, valor] of [['1,65', '7,6', '100,25'], ['0,65', '3', '50,05']]) {
    inserirFilho(nota, novoRegistro('C170', { CFOP: '5102', CST_PIS: '01', CST_COFINS: '01', ALIQ_PIS: pis, ALIQ_COFINS: cofins, VL_ITEM: valor }));
  }
  for (const cfop of ['5201', '6556', '6413', '7211']) {
    inserirFilho(nota, novoRegistro('C170', { CFOP: cfop, VL_ITEM: '999,99', CST_PIS: '49', CST_COFINS: '49' }));
  }
  const registro0001 = listar(e, '0001')[0];
  const cadastro = novoRegistro('0140', { CNPJ: e.cnpj });
  inserirFilho(registro0001, cadastro);
  inserirFilho(cadastro, novoRegistro('0150', { COD_PART: 'P1', COD_PAIS: '1058' }));
  const servicos = novoRegistro('A001', { IND_MOV: '0' });
  const estabelecimentoServicos = novoRegistro('A010', { CNPJ: e.cnpj });
  const notaServico = novoRegistro('A100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '20', COD_PART: 'P1' });
  inserirFilho(e.raiz, servicos);
  inserirFilho(servicos, estabelecimentoServicos);
  inserirFilho(estabelecimentoServicos, notaServico);
  inserirFilho(notaServico, novoRegistro('A170', { CST_PIS: '01', CST_COFINS: '01', ALIQ_PIS: '1,65', ALIQ_COFINS: '7,6', VL_ITEM: '25' }));
  const anterior = m.campos.slice();
  const proposta = prepararProposta0111(e);
  expect(proposta.valores).toMatchObject({ REC_BRU_NCUM_TRIB_MI: '125,25', REC_BRU_CUM: '50,05', REC_BRU_TOTAL: '175,3' });
  expect(listar(e, '0111')).toHaveLength(0);
  gravarPropostas0111([proposta]);
  expect(listar(e, '0111')).toHaveLength(1);
  expect(m.campos).toEqual(anterior);
  expect(e.referencia0111?.valores).toEqual([12525, 0, 0, 5005, 17530]);
  desfazer();
  expect(listar(e, '0111')).toHaveLength(0);
});

it('lista todas as notas pendentes, sem gravar proposta parcial, e mostra os dados para localização', () => {
  const e = escrituracao('01012025', '31012025');
  const bloco = novoRegistro('C001', { IND_MOV: '0' });
  const estab = novoRegistro('C010', { CNPJ: '12345678000276' });
  inserirFilho(e.raiz, bloco);
  inserirFilho(bloco, estab);
  const primeira = novoRegistro('C100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '30', SER: '2', DT_DOC: '03012025' });
  const segunda = novoRegistro('C100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '31' });
  inserirFilho(estab, primeira);
  inserirFilho(estab, segunda);
  inserirFilho(segunda, novoRegistro('C170', { CFOP: '5949' }));
  inserirFilho(segunda, novoRegistro('C170', { CFOP: '5101', CST_PIS: '99', CST_COFINS: '99' }));
  const servicos = novoRegistro('A001');
  const estabServicos = novoRegistro('A010', { CNPJ: e.cnpj });
  inserirFilho(e.raiz, servicos);
  inserirFilho(servicos, estabServicos);
  inserirFilho(estabServicos, novoRegistro('A100', { IND_OPER: '1', COD_SIT: '00', NUM_DOC: '32' }));
  const proposta = prepararProposta0111(e);
  expect(proposta.valores).toBeUndefined();
  expect(proposta.pendencias?.map(({ nota, motivos }) => [get(nota, 'NUM_DOC'), motivos])).toEqual([
    ['30', ['faltam itens C170 para compor a receita.']],
    ['31', ['confira a natureza da receita do CFOP 5949.', 'CST ou regime de PIS/Pasep e Cofins sem enquadramento seguro.']],
    ['32', ['faltam itens A170 para compor a receita.', 'confira se a receita de serviços é de mercado interno ou exportação.']],
  ]);
  const html = renderToStaticMarkup(createElement(TabelaPendencias0111, {
    e, pendencias: proposta.pendencias!, aoLocalizarNota: () => {},
  }));
  for (const texto of ['30', '31', '03/01/2025', '12.345.678/0002-76', 'Localizar nota', '5949']) expect(html).toContain(texto);
  gravarPropostas0111([proposta]);
  expect(get(listar(e, '0111')[0], 'REC_BRU_TOTAL')).toBe('155');
});
