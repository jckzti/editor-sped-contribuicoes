import * as XLSX from 'xlsx';
import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { get, listar, novoRegistro } from '../core/modelo';
import { desfazer, executar } from '../core/operacao';
import { inserir } from '../core/mutacao';
import { linhasDe } from '../core/linhas';
import { temPendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { dvChave } from '../core/util';
import { prepararSpedFiscal } from './spedFiscal';
import { formatoPlanilha, lerFolhaPropria } from './planilhaPropria';
import { prepararPlanilhaEnergia, sugerirMapaEnergia, type TipoFolhaEnergia } from './planilhaEnergia';

const cnpj = '12345678000195';
const ids = ['cnpj', 'periodo', 'C500.COD_PART', 'C500.COD_MOD', 'C500.NUM_DOC'];
const ident = [cnpj, '01/2025', ':P1', '6', '123'];

function sessao() {
  const linhas = [
    '|0000|006|0|||01012025|31012025|EMPRESA TESTE|' + cnpj + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + cnpj + '|SC||4202404|||',
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||', '|0990|4|',
    '|C001|1|', '|C990|2|', '|1001|0|', '|1010|P0001|SC|01|01|||', '|1010|P0002|SC|01|01|||', '|1990|4|', '|9999|13|',
  ];
  return lerSped(new TextEncoder().encode(linhas.join('\n')), 'teste.txt');
}

function folha(tipo: TipoFolhaEnergia, titulos: string[], ...dados: string[][]) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...dados]), tipo);
  const f = lerFolhaPropria(pasta, tipo);
  return { tipo, nome: tipo, folha: f, mapa: sugerirMapaEnergia(f.titulos, [], tipo) };
}

const principal = () => folha('Principal', [...ids, 'C500.COD_SIT', 'C500.DT_DOC', 'C500.VL_DOC'], [...ident, '0', '1/1/25', '100']);
const processo = (numero: string) => folha('C509', [...ids, 'C509.NUM_PROC', 'C509.IND_PROC'], [...ident, numero, '1']);
function complemento(reg: 'C501' | 'C505') {
  const tributo = reg === 'C501' ? 'PIS' : 'COFINS';
  const campos = ['CST_' + tributo, 'VL_ITEM', 'NAT_BC_CRED', 'VL_BC_' + tributo, 'ALIQ_' + tributo, 'VL_' + tributo];
  return folha(reg, [...ids, ...campos.map((c) => reg + '.' + c)],
    [...ident, '50', reg === 'C501' ? '50,125' : '50.124', '4', '50', reg === 'C501' ? '1,65' : '7,6', reg === 'C501' ? '0,83' : '3,8'],
    [...ident, '98', '50', '', '0', '0', '0']);
}

it('remove só o apóstrofo inicial da chave de acesso na planilha', () => {
  const chave = '21250506272793000184660001195019611021548361';
  expect(formatoPlanilha('C500.CHV_DOCe', "'" + chave)).toBe(chave);
  expect(formatoPlanilha('C500.CHV_DOCe', chave)).toBe(chave);
  expect(formatoPlanilha('C500.CHV_DOCe', chave + "'")).toBe(chave + "'");
});

it('mostra nos complementos da mesma linha o motivo da pendência do C500', () => {
  const e = sessao();
  const titulos = [...ids, 'C500.COD_SIT', 'C500.DT_DOC', 'C500.VL_DOC', 'C501.CST_PIS', 'C505.CST_COFINS'];
  const fonte = folha('Principal', titulos, [...ident, '0', '1/1/25', 'inválido', '50', '50']);
  const previa = prepararPlanilhaEnergia([fonte], [e]);
  expect(previa.linhas.map((l) => l.registro)).toEqual(['C500', 'C501', 'C505']);
  for (const linha of previa.linhas) expect(linha.detalhe).toContain('VL_DOC');
});

it('importa C500, C501, C505 e C509 mapeados na mesma linha e recusa um complemento inválido', () => {
  const e = sessao();
  const cabecalho = principal().folha;
  const pis = complemento('C501').folha;
  const cofins = complemento('C505').folha;
  const titulos = [...cabecalho.titulos, ...pis.titulos.slice(ids.length), ...cofins.titulos.slice(ids.length), 'C509.NUM_PROC', 'C509.IND_PROC', 'Número do processo 2', 'Origem do processo 2'];
  const dados = [...cabecalho.linhas[0].campos, ...pis.linhas[0].campos.slice(ids.length)];
  const valoresCofins = cofins.linhas[0].campos.slice(ids.length);
  const invalida = folha('Principal', titulos, [...dados, 'inválido', ...valoresCofins.slice(1)]);
  const recusada = prepararPlanilhaEnergia([invalida], [e]);
  expect(recusada.notasNovas).toBe(0);
  recusada.aplicar(true);
  expect(listar(e, 'C500')).toHaveLength(0);

  const semReferencia = prepararPlanilhaEnergia([folha('Principal', titulos, [...dados, ...valoresCofins, 'P0001', '1', 'AUSENTE', '1'])], [e]);
  expect(semReferencia.linhas.findLast((l) => l.registro === 'C509')?.detalhe).toMatch(/1010 ou 1020/);
  semReferencia.aplicar(true);
  expect(listar(e, 'C500')).toHaveLength(0);

  const previa = prepararPlanilhaEnergia([folha('Principal', titulos, [...dados, ...valoresCofins, 'P0001', '1', 'P0002', '1'])], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => [l.registro, l.linhaExcel])).toEqual([['C500', 2], ['C501', 2], ['C505', 2], ['C509', 2], ['C509', 2]]);
  previa.aplicar();
  const [doc] = listar(e, 'C500');
  expect(get(listar(e, 'C501')[0], 'VL_ITEM')).toBe('50,13');
  expect(get(listar(e, 'C505')[0], 'VL_ITEM')).toBe('50,12');
  expect(doc.filhos.map((r) => r.reg)).toEqual(['C501', 'C505', 'C509', 'C509']);
  expect(listar(e, 'C509').map((r) => get(r, 'NUM_PROC'))).toEqual(['P0001', 'P0002']);
  expect([get(doc, 'VL_PIS'), get(doc, 'VL_COFINS')]).toEqual(['0,83', '3,8']);
  desfazer();
});

it('inclui C500 e filhos, atualiza um CST sem apagar campos e desfaz em uma operação', () => {
  const e = sessao();
  const previa = prepararPlanilhaEnergia([processo('P0001'), complemento('C505'), principal(), complemento('C501')], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.notasNovas).toBe(1);
  previa.aplicar();
  const [doc] = listar(e, 'C500');
  expect(doc.origemInclusao).toBe('excel');
  expect(doc.filhos.map((r) => r.reg)).toEqual(['C501', 'C501', 'C505', 'C505', 'C509']);
  expect([get(doc, 'VL_PIS'), get(doc, 'VL_COFINS')]).toEqual(['0,83', '3,8']);
  const revisao = prepararPlanilhaEnergia([
    principal(),
    folha('C501', [...ids, 'C501.CST_PIS', 'C501.VL_BC_PIS', 'C501.VL_PIS'], [...ident, '50', '100', '1,65']),
    processo('P0001'),
  ], [e]);
  expect(revisao.linhas.map((l) => l.resultado)).toEqual(['Sem alterações', 'Alterar complemento', 'Sem alterações']);
  revisao.aplicar();
  expect([get(doc, 'VL_PIS'), get(doc, 'VL_COFINS')]).toEqual(['1,65', '3,8']);
  expect(get(listar(e, 'C501')[0], 'ALIQ_PIS')).toBe('1,65');
  desfazer();
  expect(get(doc, 'VL_PIS')).toBe('0,83');
  desfazer();
  expect(listar(e, 'C500')).toHaveLength(0);
});

it('impede importação parcial de novo C500 com tributo ou processo pendente', () => {
  const e = sessao();
  const semCofins = prepararPlanilhaEnergia([principal(), complemento('C501')], [e]);
  expect(semCofins.pendencias).toBe(3);
  const semProcesso = prepararPlanilhaEnergia([principal(), complemento('C501'), complemento('C505'), processo('AUSENTE')], [e]);
  expect(semProcesso.linhas.at(-1)?.detalhe).toMatch(/1010 ou 1020/);
  expect(semProcesso.notasNovas).toBe(0);
  semProcesso.aplicar(true);
  expect(listar(e, 'C500')).toHaveLength(0);
});

it('detecta documento duplicado no lote e rejeita CNPJ-raiz de outra empresa', () => {
  const e = sessao();
  const duas = folha('Principal', [...ids, 'C500.COD_SIT', 'C500.DT_DOC', 'C500.VL_DOC'],
    [...ident, '0', '1/1/25', '100'], [...ident, '0', '1/1/25', '100']);
  const previa = prepararPlanilhaEnergia([duas, complemento('C501'), complemento('C505')], [e]);
  expect(previa.linhas[1].detalhe).toMatch(/mais de uma vez/);
  expect(previa.notasNovas).toBe(0);
  expect(() => prepararPlanilhaEnergia([folha('Principal', ids, ['11222333000181', ...ident.slice(1)])], [e])).toThrow(/CNPJ-raiz/);
});


it('distingue complementos de mesmo CST pela posição informada', () => {
  const e = sessao();
  const repetidos = (reg: 'C501' | 'C505') => {
    const tributo = reg === 'C501' ? 'PIS' : 'COFINS';
    const campos = ['CST_' + tributo, 'VL_ITEM', 'VL_BC_' + tributo, 'ALIQ_' + tributo, 'VL_' + tributo];
    return folha(reg, [...ids, 'Posição do complemento', ...campos.map((c) => reg + '.' + c)],
      [...ident, '1', '98', '40', '0', '0', '0'], [...ident, '2', '98', '60', '0', '0', '0']);
  };
  const previa = prepararPlanilhaEnergia([principal(), repetidos('C501'), repetidos('C505')], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  const alteracao = prepararPlanilhaEnergia([principal(), folha('C501',
    [...ids, 'Posição do complemento', 'C501.CST_PIS', 'C501.VL_ITEM'], [...ident, '2', '98', '65'])], [e]);
  expect(alteracao.pendencias, JSON.stringify(alteracao.linhas)).toBe(0);
  alteracao.aplicar();
  expect(listar(e, 'C501').map((r) => get(r, 'VL_ITEM'))).toEqual(['40', '65']);
  desfazer();
  desfazer();
});

function importarContaFiscal(e: ReturnType<typeof sessao>) {
  const base = '4225011122233300018166001000000072100000000';
  const chave = base + dvChave(base);
  const campos = Array<string>(34).fill('');
  Object.assign(campos, { 0: 'C500', 1: '0', 2: '1', 3: 'P1', 4: '66', 5: '00', 6: '1',
    7: '2', 8: '04', 9: '72', 10: '10012025', 11: '11012025', 12: '300,50', 18: '290', 19: '50,11', 27: chave });
  const txt = new TextEncoder().encode([
    '|0000|020|0|01012025|31012025|EMPRESA TESTE|' + cnpj + '||SC|12345678|4202404|||A|1|',
    '|0001|0|', '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||', '|0990|3|',
    '|C001|0|', '|' + campos.join('|') + '|', '|C990|3|', '|9999|8|',
  ].join('\n'));
  const previa = prepararSpedFiscal(txt, [e], [], 'energia');
  expect(previa.prontas).toBe(1);
  return { chave, documento: previa.aplicar()[0].nota };
}

it('preenche C501 e C505 existentes do SPED Fiscal e remove pares vazios redundantes após revisão', () => {
  const e = sessao();
  const { chave, documento } = importarContaFiscal(e);
  const [pisOriginal] = listar(e, 'C501');
  const [cofinsOriginal] = listar(e, 'C505');
  expect(linhasDe(e, 'energia')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(documento)).toBe(true);
  const pis = complemento('C501').folha;
  const cofins = complemento('C505').folha;
  const titulos = ['cnpj', 'periodo', 'C500.CHV_DOCe', ...pis.titulos.slice(ids.length), ...cofins.titulos.slice(ids.length)];
  const fonte = folha('Principal', titulos, [cnpj, '2025-01', chave, ...pis.linhas[0].campos.slice(ids.length), ...cofins.linhas[0].campos.slice(ids.length)]);
  const previa = prepararPlanilhaEnergia([fonte], [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Sem alterações', 'Alterar complemento', 'Alterar complemento']);
  expect(get(pisOriginal, 'CST_PIS')).toBe('');
  previa.aplicar();
  expect(listar(e, 'C500')).toEqual([documento]);
  expect(listar(e, 'C501')).toEqual([pisOriginal]);
  expect(listar(e, 'C505')).toEqual([cofinsOriginal]);
  expect(linhasDe(e, 'energia')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(documento)).toBe(false);
  expect(pisOriginal.origemInclusao).toBe('sped-fiscal');
  expect([get(documento, 'VL_PIS'), get(documento, 'VL_COFINS')]).toEqual(['0,83', '3,8']);

  executar('Simular duplicidade antiga', () => {
    for (const reg of ['C501', 'C505']) {
      const vazio = novoRegistro(reg);
      vazio.origemInclusao = 'sped-fiscal';
      inserir(e, documento, vazio);
    }
  });
  expect(linhasDe(e, 'energia')).toHaveLength(2);
  const revisao = prepararPlanilhaEnergia([fonte], [e]);
  expect(revisao.pendencias).toBe(0);
  expect(revisao.linhas.some((l) => l.detalhe.includes('Remover 2 complemento(s) vazio(s)'))).toBe(true);
  revisao.aplicar();
  expect(linhasDe(e, 'energia')).toHaveLength(1);
  expect(temPendenciaSpedFiscal(documento)).toBe(false);
  expect(prepararPlanilhaEnergia([fonte], [e]).linhas.every((l) => l.resultado === 'Sem alterações')).toBe(true);
  desfazer();
  expect(linhasDe(e, 'energia')).toHaveLength(2);
  desfazer(); desfazer(); desfazer();
});

it('reutiliza o par fiscal pendente e acrescenta um segundo par legítimo de energia', () => {
  const e = sessao();
  const { chave } = importarContaFiscal(e);
  const fontes = (['C501', 'C505'] as const).map((reg) => {
    const c = complemento(reg).folha;
    return folha(reg, ['cnpj', 'periodo', 'C500.CHV_DOCe', ...c.titulos.slice(ids.length)], ...c.linhas.map((l) => [cnpj, '2025-01', chave, ...l.campos.slice(ids.length)]));
  });
  const previa = prepararPlanilhaEnergia(fontes, [e]);
  expect(previa.pendencias, JSON.stringify(previa.linhas)).toBe(0);
  previa.aplicar();
  expect(linhasDe(e, 'energia')).toHaveLength(2);
  expect(listar(e, 'C501').map((r) => get(r, 'CST_PIS'))).toEqual(['50', '98']);
  expect(listar(e, 'C505').map((r) => get(r, 'CST_COFINS'))).toEqual(['50', '98']);
  desfazer(); desfazer();
});
