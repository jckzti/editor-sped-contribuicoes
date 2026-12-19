import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar, novoRegistro } from '../core/modelo';
import { inserir, remover } from '../core/mutacao';
import { desfazer, executar } from '../core/operacao';
import { linhasDe } from '../core/linhas';
import { temPendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { dvChave } from '../core/util';
import { prepararSpedFiscal } from './spedFiscal';
import { lerFolhaPropria } from './planilhaPropria';
import { prepararPlanilhaFretes, sugerirMapaFrete, type TipoFolhaFrete } from './planilhaFretes';

const cnpj = '12345678000195';
const destino = [cnpj, '01/2025'];
const ids = ['cnpj', 'periodo', 'D100.IND_EMIT', 'D100.COD_MOD', 'D100.NUM_DOC', 'D100.COD_PART'];
const ident = [...destino, '1', '8', '22', ':P1'];
const principal = [...ids, 'D100.IND_OPER', 'D100.COD_SIT', 'D100.DT_DOC', 'D100.IND_FRT', 'D100.VL_DOC', 'D100.VL_SERV'];
const dadosPrincipal = [...ident, '0', '0', '1/1/25', '1', '100,125', '100'];

function sessao() {
  const linhas = [
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||',
    '|0990|4|', '|D001|1|', '|D990|2|', '|1001|0|', '|1010|P0001|SC|01|01|||', '|1010|P0002|SC|01|01|||', '|1990|4|', '|9999|13|',
  ];
  return lerSped(new TextEncoder().encode(linhas.join('\n')), 'teste.txt');
}

function folha(tipo: TipoFolhaFrete, titulos: string[], ...dados: string[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), tipo);
  const f = lerFolhaPropria(pasta, tipo);
  return { tipo, nome: tipo, folha: f, mapa: sugerirMapaFrete(f.titulos, [], tipo) };
}

function parcela(reg: 'D101' | 'D105', ...naturezas: string[]) {
  const trib = reg === 'D101' ? 'PIS' : 'COFINS';
  const campos = ['IND_NAT_FRT', 'VL_ITEM', 'CST_' + trib, 'NAT_BC_CRED', 'VL_BC_' + trib, 'ALIQ_' + trib, 'VL_' + trib];
  return folha(reg, [...ids, ...campos.map((c) => reg + '.' + c)], ...naturezas.map((n) =>
    [...ident, n, reg === 'D101' ? '50,125' : '50.124', '50', '07', '50', reg === 'D101' ? '1,65' : '7,60', reg === 'D101' ? '0,83' : '3,80']));
}

it('mapeia e grava D100, D101, D105 e D111 da mesma linha do Excel', () => {
  const e = sessao();
  const pis = parcela('D101', '2');
  const cofins = parcela('D105', '2');
  const titulos = [...principal, ...pis.folha.titulos.slice(ids.length), ...cofins.folha.titulos.slice(ids.length), 'D111.NUM_PROC', 'D111.IND_PROC', 'Número do processo 2', 'Origem do processo 2'];
  const dadosPis = pis.folha.linhas[0].campos.slice(ids.length);
  const dadosCofins = cofins.folha.linhas[0].campos.slice(ids.length);
  const processoInvalido = folha('Principal', titulos, [...dadosPrincipal, ...dadosPis, ...dadosCofins, 'P0001', '1', 'AUSENTE', '1']);
  const recusada = prepararPlanilhaFretes([processoInvalido], [e]);
  expect(recusada.linhas.findLast((l) => l.registro === 'D111')?.detalhe).toMatch(/1010 ou 1020/);
  recusada.aplicar(true);
  expect(listar(e, 'D100')).toHaveLength(0);

  const origem = folha('Principal', titulos, [...dadosPrincipal, ...dadosPis, ...dadosCofins, 'P0001', '1', 'P0002', '1']);
  const previa = prepararPlanilhaFretes([origem], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => [l.registro, l.linhaExcel])).toEqual([['D100', 2], ['D101', 2], ['D105', 2], ['D111', 2], ['D111', 2]]);
  previa.aplicar();
  expect(get(listar(e, 'D101')[0], 'VL_ITEM')).toBe('50,13');
  expect(get(listar(e, 'D105')[0], 'VL_ITEM')).toBe('50,12');
  expect(listar(e, 'D100')[0].filhos.map((r) => [r.reg, get(r, r.reg === 'D111' ? 'NUM_PROC' : 'IND_NAT_FRT')])).toEqual([['D101', '2'], ['D105', '2'], ['D111', 'P0001'], ['D111', 'P0002']]);

  const invalida = folha('Principal', titulos, [...dadosPrincipal, ...dadosPis, 'inválido', ...dadosCofins.slice(1)]);
  const revisao = prepararPlanilhaFretes([invalida], [e]);
  expect(revisao.pendencias).toBeGreaterThan(0);
  revisao.aplicar(true);
  expect(listar(e, 'D100')[0].filhos).toHaveLength(4);
  desfazer();
});

it('inclui D100, D101, D105 e D111, pareia as naturezas em folhas com ordem diferente e desfaz', () => {
  const e = sessao();
  const previa = prepararPlanilhaFretes([
    folha('Principal', principal, dadosPrincipal),
    parcela('D101', '2', '0'),
    parcela('D105', '0', '2'),
    folha('D111', [...ids, 'D111.NUM_PROC', 'D111.IND_PROC'], [...ident, 'P0001', '1']),
  ], [e]);
  expect(previa.pendencias).toBe(0);
  expect(previa.notasNovas).toBe(1);
  expect(listar(e, 'D100')).toHaveLength(0);
  previa.aplicar();
  expect(listar(e, 'D100')).toHaveLength(1);
  expect(get(listar(e, 'D100')[0], 'VL_DOC')).toBe('100,13');
  expect(listar(e, 'D101').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['0', '2']);
  expect(listar(e, 'D105').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['0', '2']);
  expect(listar(e, 'D111')).toHaveLength(1);
  const edicao = prepararPlanilhaFretes([
    folha('Principal', [...ids, 'D100.VL_DOC'], [...ident, '130.124']),
    folha('D105', [...ids, 'D105.IND_NAT_FRT', 'D105.VL_COFINS'], [...ident, '2', '3,88']),
  ], [e]);
  expect(edicao.linhas.map((l) => l.resultado)).toEqual(['Alterar frete', 'Alterar complemento']);
  edicao.aplicar();
  expect(get(listar(e, 'D100')[0], 'VL_DOC')).toBe('130,12');
  expect(get(listar(e, 'D100')[0], 'VL_SERV')).toBe('100');
  expect(listar(e, 'D105').map((r) => get(r, 'VL_COFINS'))).toEqual(['3,8', '3,88']);
  desfazer();
  desfazer();
  expect(listar(e, 'D100')).toHaveLength(0);
});

it('completa a natureza que falta antes dos complementos já escriturados', () => {
  const e = sessao();
  const cabecalho = folha('Principal', principal, dadosPrincipal);
  prepararPlanilhaFretes([cabecalho, parcela('D101', '0', '2'), parcela('D105', '2', '0')], [e]).aplicar();
  executar('Simular complemento faltante', () => remover(e, listar(e, 'D105')[0]));

  const previa = prepararPlanilhaFretes([cabecalho, parcela('D105', '0')], [e]);
  expect(previa.pendencias).toBe(0);
  previa.aplicar();
  expect(listar(e, 'D105').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['0', '2']);
  desfazer();
  expect(listar(e, 'D105').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['2']);
  desfazer();
  desfazer();
});

it('mantém o frete pendente se houver duas linhas do mesmo tributo para uma natureza', () => {
  const e = sessao();
  const previa = prepararPlanilhaFretes([
    folha('Principal', principal, dadosPrincipal), parcela('D101', '0', '0'), parcela('D105', '0'),
  ], [e]);
  expect(previa.linhas[0].detalhe).toMatch(/repetido/);
  previa.aplicar(true);
  expect(listar(e, 'D100')).toHaveLength(0);
});

it('bloqueia frete regular sem os dois complementos e barra CNPJ de outra raiz em folha adicional', () => {
  const e = sessao();
  const f = folha('Principal', principal, dadosPrincipal);
  const previa = prepararPlanilhaFretes([f, parcela('D101', '2')], [e]);
  expect(previa.linhas[0].detalhe).toMatch(/D101 e D105/);
  previa.aplicar(true);
  expect(listar(e, 'D100')).toHaveLength(0);
  expect(() => prepararPlanilhaFretes([f, folha('D111', [...ids, 'D111.NUM_PROC'], ['99999999000100', ...ident.slice(1), 'P0001'])], [e]))
    .toThrow(/CNPJ-raiz/);
});

it('aceita D100 cancelado sem complementos e bloqueia alterar a situação de um frete regular por engano', () => {
  const e = sessao();
  const titulos = [...ids, 'D100.IND_OPER', 'D100.COD_SIT'];
  prepararPlanilhaFretes([folha('Principal', titulos, [...ident, '0', '2'])], [e]).aplicar();
  const frete = listar(e, 'D100')[0];
  expect(get(frete, 'COD_SIT')).toBe('02');
  expect(frete.filhos).toHaveLength(0);
  const tentativa = prepararPlanilhaFretes([folha('Principal', principal, dadosPrincipal), parcela('D101', '2')], [e]);
  expect(tentativa.linhas.every((l) => l.erro)).toBe(true);
  desfazer();
});

it('confere os dados da chave do CT-e antes de aceitar o D100', () => {
  const e = sessao();
  const prefixo = '4225011122233300018157001000000022100000000';
  const soma = [...prefixo].reverse().reduce((s, d, i) => s + Number(d) * (2 + i % 8), 0);
  const dv = 11 - soma % 11;
  const chave = prefixo + (dv >= 10 ? 0 : dv);
  const titulos = [...principal, 'D100.SER', 'D100.CHV_CTE'];
  const dados = [...dadosPrincipal];
  dados[3] = '57';
  const previa = prepararPlanilhaFretes([folha('Principal', titulos, [...dados, '2', chave])], [e]);
  expect(previa.linhas[0].detalhe).toMatch(/série ou número.*diverge/);
  const correta = prepararPlanilhaFretes([folha('Principal', titulos, [...dados, '1', chave])], [e]);
  expect(correta.linhas[0].detalhe).toMatch(/D101 e D105/);
});

function importarFreteFiscal(e: ReturnType<typeof sessao>) {
  const base = '4225011122233300018157001000000022100000000';
  const chave = base + dvChave(base);
  const registro = (reg: string, campos: Record<string, string>) => '|' + novoRegistro(reg, campos).campos.join('|') + '|';
  const txt = new TextEncoder().encode([
    '|0000|020|0|01012025|31012025|EMPRESA TESTE|' + cnpj + '||SC|12345678|4202404|||A|1|',
    '|0001|0|', registro('0150', { COD_PART: 'P1', NOME: 'Fornecedor', COD_PAIS: '1058', CNPJ: '11222333000181', COD_MUN: '4202404' }),
    '|0990|3|', '|D001|0|', registro('D100', { IND_OPER: '0', IND_EMIT: '1', COD_PART: 'P1', COD_MOD: '57',
      COD_SIT: '00', NUM_DOC: '22', SER: '1', CHV_CTE: chave, DT_DOC: '10012025', VL_DOC: '100', VL_SERV: '100', 'TP_CT-e': '0' }),
    '|D990|3|', '|9001|0|', '|9990|2|', '|9999|10|',
  ].join('\n'));
  const previa = prepararSpedFiscal(txt, [e], [], 'frete');
  expect(previa.prontas).toBe(1);
  const [incluido] = previa.aplicar();
  return { chave, frete: incluido.nota };
}

it('preenche D101 e D105 vazios do SPED Fiscal na mesma nota e corrige pares vazios redundantes na reimportação', () => {
  const e = sessao();
  const { chave, frete } = importarFreteFiscal(e);
  const [pisOriginal] = listar(e, 'D101');
  const [cofinsOriginal] = listar(e, 'D105');
  expect(linhasDe(e, 'frete')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(frete)).toBe(true);
  const pis = parcela('D101', '0');
  const cofins = parcela('D105', '0');
  const titulos = ['cnpj', 'periodo', 'D100.CHV_CTE', ...pis.folha.titulos.slice(ids.length), ...cofins.folha.titulos.slice(ids.length)];
  const principal = folha('Principal', titulos, [cnpj, '2025-01', chave, ...pis.folha.linhas[0].campos.slice(ids.length), ...cofins.folha.linhas[0].campos.slice(ids.length)]);
  const previa = prepararPlanilhaFretes([principal], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Sem alterações', 'Alterar complemento', 'Alterar complemento']);
  expect(get(pisOriginal, 'IND_NAT_FRT')).toBe('');
  previa.aplicar();
  expect(listar(e, 'D100')).toEqual([frete]);
  expect(listar(e, 'D101')).toEqual([pisOriginal]);
  expect(listar(e, 'D105')).toEqual([cofinsOriginal]);
  expect(linhasDe(e, 'frete')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(frete)).toBe(false);
  expect(pisOriginal.origemInclusao).toBe('sped-fiscal');

  executar('Simular duplicidade antiga', () => {
    for (const reg of ['D101', 'D105']) {
      const vazio = novoRegistro(reg);
      vazio.origemInclusao = 'sped-fiscal';
      inserir(e, frete, vazio);
    }
  });
  expect(linhasDe(e, 'frete')).toHaveLength(2);
  const revisao = prepararPlanilhaFretes([principal], [e]);
  expect(revisao.pendencias).toBe(0);
  expect(revisao.linhas.some((l) => l.detalhe.includes('Remover 2 complemento(s) vazio(s)'))).toBe(true);
  expect(linhasDe(e, 'frete')).toHaveLength(2);
  revisao.aplicar();
  expect(linhasDe(e, 'frete')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(frete)).toBe(false);
  desfazer();
  expect(linhasDe(e, 'frete')).toHaveLength(2);
  desfazer(); desfazer(); desfazer();
});

it('reaproveita complementos vazios e alinha múltiplas naturezas de fretes fiscais em ordem diferente', () => {
  const e = sessao();
  const { chave } = importarFreteFiscal(e);
  const fontes = (['D101', 'D105'] as const).map((reg) => {
    const p = parcela(reg, ...(reg === 'D101' ? ['2', '0'] : ['0', '2']));
    return folha(reg, ['cnpj', 'periodo', 'D100.CHV_CTE', ...p.folha.titulos.slice(ids.length)],
      ...p.folha.linhas.map((l) => [cnpj, '2025-01', chave, ...l.campos.slice(ids.length)]));
  });
  const previa = prepararPlanilhaFretes(fontes, [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  expect(linhasDe(e, 'frete')).toHaveLength(2);
  expect(listar(e, 'D101').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['0', '2']);
  expect(listar(e, 'D105').map((r) => get(r, 'IND_NAT_FRT'))).toEqual(['0', '2']);
  desfazer(); desfazer();
});
