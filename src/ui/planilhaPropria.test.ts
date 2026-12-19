import * as XLSX from 'xlsx';
import { recontar } from '../core/contadores';
import { aplicarTotaisNotas, prepararTotaisNotas } from '../core/atualizarTotaisNotas';
import { filtrar, linhasDe } from '../core/linhas';
import { prepararInclusao } from './inclusaoManual';
import { expect, it } from 'vitest';
import { escreverTexto } from '../core/escritor';
import { lerSped } from '../core/leitor';
import { get, inserirFilho, listar, novoRegistro, set } from '../core/modelo';
import { estadoDaLinha } from './celulas';
import { desfazer } from '../core/operacao';
import { abrirPlanilhaPropria, formatoPlanilha, lerFolhaPropria, prepararPlanilhaPropria, sugerirMapa } from './planilhaPropria';

const cnpj = '12345678000195';
function destino() {
  return lerSped(new TextEncoder().encode([
    `|0000|006|0|||01012025|31012025|EMPRESA TESTE|${cnpj}|SC|4202404||00|9|`,
    '|0001|0|', `|0140|1|EMPRESA TESTE|${cnpj}|SC||4202404|||`,
    '|0150|P1|FORNECEDOR|1058|11222333000181|||4202404||||||',
    '|0190|UN|UNIDADE|', '|0200|I1|ITEM|||UN|01|48211000||48|||', '|0990|6|',
    '|C001|0|', `|C010|${cnpj}|2|`,
    '|C100|0|1|P1|01|00|001|1||10012025|10012025|100|1|0|0|100|9|0|0|0|0|0|0|0|0|0|0|0|0|0|',
    '|C170|1|I1||1|UN|100|0|0|000|1101||0|0|0|0|0|0|0|||0|0|0|50|100|1,65|||1,65|50|100|7,6|||7,6||',
    '|C990|4|', '|M001|1|', '|M990|2|', '|9001|0|', '|9990|2|', '|9999|16|',
  ].join('\n')), 'teste.txt');
}

const cabecalhos = ['Produto', 'Ação', 'Estabelecimento', 'Nº da linha', 'Número NF', 'Competência',
  'C100.IND_OPER', 'C100.IND_EMIT', 'C100.COD_MOD', 'C100.SER', 'C100.COD_PART', 'C100.COD_SIT',
  'C100.DT_DOC', 'C100.IND_PGTO', 'C100.IND_FRT', 'C100.VL_DOC',
  'Valor total', 'C170.CFOP', 'C170.CST_PIS', 'C170.CST_COFINS', 'C170.UNID'];

function linha(nota: string, item: string, acao: string, valor: string, total = '') {
  return ['I1', acao, cnpj, item, nota, '2025-01', '0', '1', '01', '1', 'P1', '00', '10/01/2025', '1', '9',
    total, valor, '1101', '50', '50', 'UN'];
}

function preparar(e: ReturnType<typeof destino>, linhas: (string | number)[][], acoes = {}, titulos = cabecalhos, tratamentos: Parameters<typeof prepararPlanilhaPropria>[4] = {}) {
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([titulos, ...linhas]), 'Itens');
  const folha = lerFolhaPropria(pasta, 'Itens');
  return prepararPlanilhaPropria(folha, sugerirMapa(folha.titulos), [e], acoes, tratamentos);
}

it('aplica edição, novo item com sequencial livre e nova nota a partir da mesma folha e desfaz tudo', () => {
  const e = destino();
  const linhas = [linha('1', '001', 'Alterar', '125'), linha('1', '5', 'Automático', '20'), linha('2', '3', 'Incluir', '40', '40')];
  const previa = preparar(e, linhas);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Incluir item', 'Incluir nota e item']);
  expect(listar(e, 'C170')).toHaveLength(1);
  previa.aplicar();
  const notas = listar(e, 'C100');
  expect(notas.map((r) => [get(r, 'NUM_DOC'), r.filhos.map((f) => get(f, 'NUM_ITEM'))])).toEqual([['1', ['1', '5']], ['2', ['3']]]);
  expect(get(notas[0].filhos[0], 'VL_ITEM')).toBe('125');
  expect(get(notas[0].filhos[0], 'VL_PIS')).toBe('1,65');
  expect(get(notas[1], 'VL_DOC')).toBe('40');
  desfazer();
  expect(listar(e, 'C170').map((r) => get(r, 'VL_ITEM'))).toEqual(['100']);
  expect(listar(e, 'C100')).toHaveLength(1);
});

it('bloqueia ambiguidades, períodos fechados e chaves numéricas, e permite corrigir a ação na prévia', () => {
  const e = destino();
  const nova = linha('1', '7', 'Alterar', '20');
  expect(preparar(e, [nova]).linhas[0].detalhe).toMatch(/não localizado/);
  expect(preparar(e, [nova], { 2: 'incluir' }).linhas[0].resultado).toBe('Incluir item');
  expect(preparar(e, [nova, nova], { 2: 'incluir' }).linhas[1].detalhe).toMatch(/repetidos/);
  const fora = [...nova];
  fora[5] = '2025-02';
  expect(preparar(e, [fora]).linhas[0].detalhe).toMatch(/em aberto/);
  const conflito = preparar(e, [linha('2', '1', 'Incluir', '20', '20'), linha('2', '2', 'Incluir', '30', '30')]);
  expect(conflito.linhas[1].detalhe).toMatch(/conflitantes/);
  expect(() => conflito.aplicar()).toThrow(/pendências/);
  const chaveNumerica = preparar(e, [[...nova, 1e43]], {}, [...cabecalhos, 'Chave NF']);
  expect(chaveNumerica.linhas[0].detalhe).toContain('texto de 44 dígitos');
  expect(listar(e, 'C170')).toHaveLength(1);
});

it('localiza nota pela chave de acesso sem depender do cabeçalho ou da posição das colunas', () => {
  const e = destino();
  const chave = '52060433009911002506550120000007800267301615';
  set(listar(e, 'C100')[0], 'CHV_NFE', chave);
  const titulos = ['Valor do item [C170.VL_ITEM]', 'Chave NF', 'Competência', 'CNPJ estabelecimento [cnpjEstab]', 'Nº da linha'];
  const previa = preparar(e, [['150', chave, '2025-01', cnpj, '1']], {}, titulos);
  expect(previa.linhas[0]).toMatchObject({ nota: '1', item: '1', resultado: 'Alterar item' });
  previa.aplicar();
  expect(get(listar(e, 'C170')[0], 'VL_ITEM')).toBe('150');
  desfazer();
});

it('normaliza datas, chaves e códigos com correspondência única e informa cadastros ausentes sem criar fichas', () => {
  const e = destino();
  const parte = listar(e, '0150')[0];
  const original = listar(e, 'C100')[0];
  const chave = '52060433009911002506550120000007800267301615';
  set(original, 'CHV_NFE', chave);
  set(parte, 'COD_PART', 'P-1');
  set(original, 'COD_PART', 'P-1');
  const existentes = [...linha('1', '0:1', 'Alterar', '101'), chave.match(/.{1,4}/g)!.join(' ')];
  existentes[0] = 'I:1';
  existentes[2] = '12.345.678/0001-95';
  existentes[5] = '01/2025';
  existentes[12] = '10.01.2025';
  const nova = [...linha('8', '1', 'Incluir', '30', '30'), ''];
  nova[0] = 'ITEM/SEM';
  nova[10] = 'FOR-SEM';
  nova[12] = '11:01:2025';
  const previa = preparar(e, [existentes, nova], {}, [...cabecalhos, 'Chave NF'], { 3: { acao: 'ignorar' } });
  expect(previa.pendencias).toBe(0);
  expect(previa.linhas[0]).toMatchObject({ resultado: 'Alterar item', cadastros: [] });
  expect(previa.linhas[1].cadastros).toEqual([{ registro: '0150', codigo: 'FOR-SEM' }, { registro: '0200', codigo: 'ITEM/SEM' }]);
  previa.aplicar();
  const criada = listar(e, 'C100')[1];
  expect([get(criada, 'DT_DOC'), get(criada, 'COD_PART'), get(criada.filhos[0], 'COD_ITEM')]).toEqual(['11012025', 'FOR-SEM', 'ITEM/SEM']);
  expect(listar(e, '0150')).toHaveLength(1);
  expect(listar(e, '0200')).toHaveLength(1);
  expect(estadoDaLinha(linhasDe(e, 'item').find((l) => l.reg === criada.filhos[0])!)).toBe('pendente');
  desfazer();
});

it('corrige cadastros compartilhados e permite ignorar código de item vazio', () => {
  const e = destino();
  const primeiro = linha('2', '1', 'Incluir', '20', '20');
  const segundo = linha('2', '2', 'Incluir', '20', '20');
  const semCodigo = linha('2', '3', 'Incluir', '20', '20');
  primeiro[20] = segundo[20] = 'KG';
  semCodigo[0] = '';
  const linhas = [primeiro, segundo, semCodigo];
  const previa = preparar(e, linhas, {}, cabecalhos, { 2: { acao: 'ignorar' }, 4: { acao: 'ignorar' } });
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Incluir nota e item', 'Pendência', 'Incluir nota e item']);
  expect(previa.linhas[1].cadastros).toEqual([{ registro: '0190', codigo: 'KG' }]);
  expect(previa.linhas[2].cadastros).toEqual([{ registro: '0200', codigo: '' }]);
  previa.aplicar(true);
  expect(listar(e, 'C100')[1].filhos.map((r) => get(r, 'NUM_ITEM'))).toEqual(['1', '3']);
  const pendente = linhasDe(e, 'item').find((l) => get(l.reg, 'NUM_ITEM') === '3')!;
  expect(get(pendente.reg, 'COD_ITEM')).toBe('');
  expect(estadoDaLinha(pendente)).toBe('pendente');
  set(pendente.reg, 'COD_ITEM', 'I1');
  expect(estadoDaLinha(pendente)).toBe('nova');
  desfazer();

  prepararInclusao(e, get(listar(e, '0140')[0], 'CNPJ'), [
    { tipo: '0190', valores: { UNID: 'KG', DESCR: 'Quilograma' }, avulso: true },
  ]).confirmar();
  const reavaliada = preparar(e, linhas);
  expect(reavaliada.linhas.map((l) => l.resultado)).toEqual(['Incluir nota e item', 'Incluir nota e item', 'Pendência']);
  const corrigida = preparar(e, linhas, {}, cabecalhos, { 4: { codigos: { '0200': 'I1' } } });
  expect(corrigida.pendencias).toBe(0);
  corrigida.aplicar();
  expect(listar(e, 'C100')[1].filhos.map((r) => get(r, 'NUM_ITEM'))).toEqual(['1', '2', '3']);
  desfazer();
});

it('recusa código ambíguo e ignora a nota inteira com cabeçalhos em conflito ao importar somente as aptas', () => {
  const e = destino();
  const estab = listar(e, '0140')[0];
  inserirFilho(estab, novoRegistro('0200', { COD_ITEM: 'I-1', DESCR_ITEM: 'Outro item', UNID_INV: 'UN' }));
  const ambiguo = linha('1', '1', 'Alterar', '120');
  ambiguo[0] = 'I/1';
  const ok = linha('3', '1', 'Incluir', '30', '30');
  const previa = preparar(e, [ambiguo, linha('2', '1', 'Incluir', '20', '20'), linha('2', '2', 'Incluir', '21', '21'), ok]);
  expect(previa.linhas[0].detalhe).toContain('ambíguo');
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Pendência', 'Pendência', 'Pendência', 'Incluir nota e item']);
  previa.aplicar(true);
  expect(listar(e, 'C100').map((r) => get(r, 'NUM_DOC'))).toEqual(['1', '3']);
  desfazer();
});

it.each(['2025-01', '31/01/2025', new Date(2025, 0, 31)])('usa mês e ano da competência %s', (periodo) => {
  const e = destino();
  const entrada: (string | Date)[] = linha('1', '1', 'Alterar', '110');
  entrada[5] = periodo;
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([cabecalhos, entrada], { dateNF: 'm/d/yy' }), 'Itens');
  const dados = lerFolhaPropria(abrirPlanilhaPropria(XLSX.write(pasta, { bookType: 'xlsx', type: 'array' })), 'Itens');
  const previa = prepararPlanilhaPropria(dados, sugerirMapa(dados.titulos), [e]);
  expect(previa.linhas[0]).toMatchObject({ periodo: '2025-01', resultado: 'Alterar item' });
});

it('rejeita toda a planilha se houver CNPJ de outra empresa, mesmo com linhas compatíveis', () => {
  const e = destino();
  const compativel = linha('1', '1', 'Alterar', '125');
  const outraEmpresa = linha('1', '1', 'Alterar', '125');
  outraEmpresa[2] = '11.222.333/0001-81';
  expect(() => preparar(e, [compativel, outraEmpresa])).toThrow(/CNPJ-raiz 11222333 da linha 3/);
  expect(get(listar(e, 'C170')[0], 'VL_ITEM')).toBe('100');

  const filial = linha('1', '1', 'Alterar', '125');
  filial[2] = '12.345.678/0002-76';
  expect(preparar(e, [compativel, filial]).linhas.map((l) => l.resultado)).toEqual(['Alterar item', 'Pendência']);
});

it('mapeia cabeçalhos técnicos e descritivos sem sobrescrever vínculos ou adivinhar títulos ambíguos', () => {
  const titulos = [': ChavE NF-e', 'C170 - CFOP', 'Código do item', 'VL_DESC', 'Descrição desconhecida', 'Ação'];
  expect(sugerirMapa(titulos, ['', '', '', '', 'C170.DESCR_COMPL', ''])).toEqual([
    'C100.CHV_NFE', 'C170.CFOP', 'C170.COD_ITEM', '', 'C170.DESCR_COMPL', 'acao',
  ]);
  expect(sugerirMapa(['Produto', 'Código do item'])).toEqual(['', '']);
  expect(sugerirMapa(['Produto', 'Código do item'], ['C170.COD_ITEM', ''])).toEqual(['C170.COD_ITEM', '']);
});

it('ignora dois-pontos iniciais nos valores e mantém dois-pontos no meio do texto', () => {
  const e = destino();
  const entrada = linha('1', '1', 'Alterar', '0').map((v) => ': ' + v);
  const previa = preparar(e, [[...entrada, ': Observação: conferida']], {}, [...cabecalhos, 'C170.DESCR_COMPL']);
  expect(previa.pendencias).toBe(0);
  previa.aplicar();
  const [item] = listar(e, 'C170');
  expect(get(item, 'VL_ITEM')).toBe('0');
  expect(get(item, 'DESCR_COMPL')).toBe('Observação: conferida');
  desfazer();
});

it('reconhece abreviações do leiaute com prefixo de bloco ou registro e evita colisões', () => {
  expect(sugerirMapa(['c_mod'])).toEqual(['C100.COD_MOD']);
  expect(sugerirMapa(['c_cod_mod', 'c_item', 'c170_sit', 'c_part'])).toEqual([
    'C100.COD_MOD', 'C170.COD_ITEM', '', 'C100.COD_PART',
  ]);
  expect(sugerirMapa(['c_vl_desc', 'C170_VL_DESC', 'c100_mod'])).toEqual([
    '', 'C170.VL_DESC', 'C100.COD_MOD',
  ]);
  expect(sugerirMapa(['c_mod', 'COD_MOD'])).toEqual(['', 'C100.COD_MOD']);
  expect(sugerirMapa(['c_mod', 'c_cod_mod'])).toEqual(['', '']);
  expect(sugerirMapa(['c_mod', 'COD_MOD'], ['', 'C100.COD_MOD'])).toEqual(['', 'C100.COD_MOD']);
});

it('interpreta o prefixo i_ como item da nota e preserva a prioridade do nome exato', () => {
  expect(sugerirMapa(['i_num_item', 'i_vl_desc', 'i_cod_mod', 'COD_MOD'])).toEqual([
    'C170.NUM_ITEM', 'C170.VL_DESC', '', 'C100.COD_MOD',
  ]);
  expect(sugerirMapa(['i_num_item', 'C170.NUM_ITEM'])).toEqual(['', 'C170.NUM_ITEM']);
});

it('mostra e grava CST ICMS com três dígitos sem preencher campos vazios nem truncar códigos', () => {
  expect(['0', '20', '060', '', '1234'].map((v) => formatoPlanilha('C170.CST_ICMS', v))).toEqual(['000', '020', '060', '', '1234']);
  const e = destino();
  const [item] = listar(e, 'C170');
  set(item, 'CST_ICMS', '0');
  const titulos = [...cabecalhos, 'i_cst_icms'];
  const previa = preparar(e, [[...linha('1', '1', 'Alterar', '100'), 0]], {}, titulos);
  expect(previa.pendencias).toBe(0);
  previa.aplicar();
  expect(get(item, 'CST_ICMS')).toBe('000');
  desfazer();
  expect(preparar(e, [[...linha('1', '1', 'Alterar', '100'), 1234]], {}, titulos).pendencias).toBe(1);
});

it('formata COD_SIT do C100 em dois dígitos e valida a situação após o preenchimento', () => {
  expect(['0', '1', '00', '', '123'].map((v) => formatoPlanilha('C100.COD_SIT', v))).toEqual(['00', '01', '00', '', '123']);
  const e = destino();
  const entrada: (string | number)[] = linha('2', '1', 'Incluir', '40', '40');
  const posicao = cabecalhos.indexOf('C100.COD_SIT');
  entrada[posicao] = 0;
  const previa = preparar(e, [entrada]);
  expect(previa.pendencias).toBe(0);
  previa.aplicar();
  expect(get(listar(e, 'C100')[1], 'COD_SIT')).toBe('00');
  desfazer();
  entrada[posicao] = 2;
  expect(preparar(e, [entrada]).linhas[0].resultado).toBe('Incluir nota sem itens');
  entrada[posicao] = 123;
  expect(preparar(e, [entrada]).pendencias).toBe(1);
});

it('interpreta datas escritas no padrão brasileiro e usa o valor real das células de data', () => {
  const e = destino();
  const entrada: (string | Date)[] = linha('1', '1', 'Alterar', '100');
  entrada[cabecalhos.indexOf('C100.DT_DOC')] = '1/3/23';
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet([
    [...cabecalhos, 'C100.DT_E_S'], [...entrada, new Date(2023, 3, 2)],
  ], { dateNF: 'm/d/yy' }), 'Itens');
  const folha = lerFolhaPropria(abrirPlanilhaPropria(XLSX.write(pasta, { bookType: 'xlsx', type: 'array' })), 'Itens');
  const previa = prepararPlanilhaPropria(folha, sugerirMapa(folha.titulos), [e]);
  expect(previa.pendencias).toBe(0);
  expect(previa.linhas[0].detalhe).toContain('01/03/2023');
  expect(previa.linhas[0].detalhe).toContain('02/04/2023');
  previa.aplicar();
  const [nota] = listar(e, 'C100');
  expect([get(nota, 'DT_DOC'), get(nota, 'DT_E_S')]).toEqual(['01032023', '02042023']);
  desfazer();
  const invalida = linha('1', '1', 'Alterar', '100');
  invalida[cabecalhos.indexOf('C100.DT_DOC')] = '31/02/23';
  expect(preparar(e, [invalida]).linhas[0].detalhe).toMatch(/data inexistente/);
});

it('importa C100 sem C170 para 02, 04 e 05, agrupando linhas e ignorando valores dos itens', () => {
  const e = destino();
  const titulos = ['Estabelecimento', 'Competência', 'C100.IND_OPER', 'C100.IND_EMIT', 'C100.COD_MOD',
    'C100.COD_SIT', 'C100.SER', 'Número NF', 'Chave NF', 'C170.VL_ITEM', 'C100.VL_DOC'];
  const chave = '52060433009911002506550120000007800267301615';
  const nota = (numero: string, situacao: string, acesso: string, modelo = '55') =>
    [cnpj, '2025-01', '1', '0', modelo, situacao, '1', numero, acesso, 'ignorar valor do item', '120'];
  const cancelada = nota('2', '02', chave);
  const previa = preparar(e, [cancelada, cancelada, nota('3', '04', chave), nota('4', '05', '')], {}, titulos);
  expect(previa.linhas.slice(0, 3).map((l) => l.erro)).toEqual([true, true, true]);
  expect(previa.notasNovas).toBe(1);

  const valida = preparar(e, [cancelada, cancelada, nota('3', '04', '41180678393592000146558900000006041028190697'), nota('4', '05', 'ignorada')], {}, titulos);
  expect(valida.pendencias).toBe(0);
  expect(valida.notasNovas).toBe(3);
  expect(valida.linhas.map((l) => l.resultado)).toEqual(['Incluir nota sem itens', 'Sem alterações', 'Incluir nota sem itens', 'Incluir nota sem itens']);
  valida.aplicar();
  const notas = listar(e, 'C100').slice(1);
  expect(notas.map((n) => [get(n, 'COD_SIT'), get(n, 'VL_DOC'), n.filhos.length])).toEqual([['02', '', 0], ['04', '', 0], ['05', '', 0]]);
  expect(get(notas[2], 'CHV_NFE')).toBe('');
  expect(preparar(e, [cancelada], {}, titulos).linhas[0].resultado).toBe('Sem alterações');
  desfazer();
  expect(listar(e, 'C100')).toHaveLength(1);
});

it('preserva a nota quando o mesmo arquivo pede alterações com itens e cancelamento', () => {
  const e = destino();
  const cancelada = linha('1', '1', 'Automático', '0');
  cancelada[cabecalhos.indexOf('C100.COD_SIT')] = '02';
  const previa = preparar(e, [linha('1', '1', 'Alterar', '150'), cancelada, linha('2', '1', 'Incluir', '20', '20')]);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Pendência', 'Pendência', 'Incluir nota e item']);
  previa.aplicar(true);
  const [original] = listar(e, 'C100');
  expect([get(original, 'COD_SIT'), get(original.filhos[0], 'VL_ITEM')]).toEqual(['00', '100']);
  desfazer();
});

it.each(['02', '03', '05'])('converte uma nota existente para situação %s sem filhos e permite desfazer', (situacao) => {
  const e = destino();
  const [original] = listar(e, 'C100');
  const titulos = [...cabecalhos, 'C100.CHV_NFE'];
  if (situacao === '05') set(original, 'CHV_NFE', '41180678393592000146558900000006041028190697');
  const cancelada = (item: string) => {
    const dados = linha('1', item, 'Automático', 'texto que não é valor', '99');
    dados[cabecalhos.indexOf('C100.COD_SIT')] = situacao;
    return [...dados, situacao === '05' ? 'campo a descartar' : ''];
  };
  const previa = preparar(e, [cancelada('1'), cancelada('2')], {}, titulos);
  expect(previa.linhas.map((l) => l.resultado)).toEqual(['Alterar nota sem itens', 'Sem alterações']);
  expect(previa.linhas[0].detalhe).toMatch(/Descartar dados de item em 2/);
  expect(() => previa.aplicar()).toThrow(/Confirme as alterações de situação/);
  expect(original.filhos).toHaveLength(1);
  previa.aplicar(true, true);
  expect(listar(e, 'C100')).toEqual([original]);
  expect(original.filhos).toEqual([]);
  expect(['COD_SIT', 'COD_PART', 'DT_DOC', 'VL_DOC', 'VL_MERC', 'VL_PIS', 'VL_COFINS', 'CHV_NFE'].map((c) => get(original, c)))
    .toEqual([situacao, '', '', '', '', '', '', '']);
  const exportado = lerSped(Buffer.from(escreverTexto(e), 'latin1'), 'saida.txt');
  expect(listar(exportado, 'C170')).toHaveLength(0);
  expect(get(listar(exportado, 'C100')[0], 'VL_DOC')).toBe('');
  desfazer();
  expect(get(original, 'COD_SIT')).toBe('00');
  expect(get(original, 'VL_DOC')).toBe('100');
  expect(original.filhos).toHaveLength(1);
});

it('atualiza somente PIS e Cofins do C100 filtrado depois de importar os itens', () => {
  const e = destino();
  const nota = listar(e, 'C100')[0];
  const outra = novoRegistro('C100', { NUM_DOC: '2', VL_PIS: '9', VL_COFINS: '11' });
  inserirFilho(nota.pai!, outra);
  inserirFilho(outra, novoRegistro('C170', { VL_PIS: '1', VL_COFINS: '2' }));
  const titulos = [...cabecalhos, 'C170.VL_PIS', 'C170.VL_COFINS'];
  preparar(e, [[...linha('1', '1', 'Alterar', '100'), '4', '8'],
    [...linha('1', '2', 'Incluir', '10'), '0,25', '0,5']], {}, titulos).aplicar();
  const antes = escreverTexto(e);
  const filtradas = filtrar(linhasDe(e, 'nota'), [{ coluna: 'C100.NUM_DOC', op: 'igual', valor: '1' }]);
  const previa = prepararTotaisNotas(filtradas);
  expect(previa.notas).toHaveLength(1);
  expect(previa.notas[0].tributos.map(({ depois }) => depois)).toEqual([425, 850]);
  expect(escreverTexto(e)).toBe(antes);
  const valorNota = get(nota, 'VL_DOC');
  expect(aplicarTotaisNotas(previa)).toBe(2);
  expect([get(nota, 'VL_PIS'), get(nota, 'VL_COFINS'), get(nota, 'VL_DOC')]).toEqual(['4,25', '8,5', valorNota]);
  expect([get(outra, 'VL_PIS'), get(outra, 'VL_COFINS')]).toEqual(['9', '11']);
  expect(prepararTotaisNotas(filtradas).notas).toHaveLength(0);
  desfazer();
  expect(escreverTexto(e)).toBe(antes);
  desfazer();
});

it('preserva notas sem C170 e notas com valor de tributo inválido nos itens', () => {
  const e = destino();
  const nota = listar(e, 'C100')[0];
  const semItens = novoRegistro('C100', { NUM_DOC: '2', VL_PIS: '3' });
  inserirFilho(nota.pai!, semItens);
  set(nota.filhos[0], 'VL_COFINS', 'inválido');
  const previa = prepararTotaisNotas(linhasDe(e, 'nota'));
  expect(previa).toEqual({ notas: [], semItens: 1, invalidas: 1, total: 2 });
  expect(aplicarTotaisNotas(previa)).toBe(0);
  expect(get(semItens, 'VL_PIS')).toBe('3');
});

it('grava zeros por quantidade do C170 em branco na inclusão e na edição', () => {
  const e = destino();
  const original = listar(e, 'C170')[0];
  const campos = ['QUANT_BC_PIS', 'ALIQ_PIS_QUANT', 'QUANT_BC_COFINS', 'ALIQ_COFINS_QUANT'];
  for (const campo of campos) set(original, campo, '1');
  const titulos = [...cabecalhos, ...campos.map((c) => 'C170.' + c)];
  const previa = preparar(e, [
    [...linha('1', '1', 'Alterar', '100'), 0, '0,00', '0.000', ':0'],
    [...linha('1', '2', 'Incluir', '10'), '0', '0,005', '', 0],
  ], {}, titulos);
  previa.aplicar();
  const [, novo] = listar(e, 'C170');
  expect(campos.map((c) => get(original, c))).toEqual(['', '', '', '']);
  expect(campos.map((c) => get(novo, c))).toEqual(['', '0,005', '', '']);
  expect(get(original, 'VL_PIS')).toBe('1,65');
  desfazer();
  expect(campos.map((c) => get(original, c))).toEqual(['1', '1', '1', '1']);
});

it.each(['1,116.54', '1.116,54'])('importa %s como 1116,54 no C100 e C170', (valor) => {
  const e = destino();
  const previa = preparar(e, [linha('1', '1', 'Alterar', valor, valor)]);
  expect(previa.pendencias).toBe(0);
  previa.aplicar();
  expect(get(listar(e, 'C100')[0], 'VL_DOC')).toBe('1116,54');
  expect(get(listar(e, 'C170')[0], 'VL_ITEM')).toBe('1116,54');
  desfazer();
});

it('converte o formato americano antes do arredondamento e preserva códigos textuais', () => {
  expect(formatoPlanilha('D100.VL_DOC', '1,116.54')).toBe('1116,54');
  expect(formatoPlanilha('D100.VL_DOC', '1,116.545')).toBe('1116,55');
  expect(formatoPlanilha('C170.COD_ITEM', '1,116.54')).toBe('1,116.54');
});

it('atualiza PIS e Cofins da NFC-e filtrada pela soma dos C175, com revisão e desfazer', () => {
  let e = destino();
  const original = listar(e, 'C100')[0];
  let nfce = novoRegistro('C100', { COD_MOD: '65', NUM_DOC: '151', VL_DOC: '100', VL_PIS: '9', VL_COFINS: '11' });
  inserirFilho(original.pai!, nfce);
  inserirFilho(nfce, novoRegistro('C175', { VL_PIS: '1,65', VL_COFINS: '7,60' }));
  inserirFilho(nfce, novoRegistro('C175', { VL_PIS: '0,25', VL_COFINS: '0,50' }));
  inserirFilho(nfce, novoRegistro('C170', { VL_PIS: '99', VL_COFINS: '99' }));
  let semC175 = novoRegistro('C100', { COD_MOD: '65', NUM_DOC: '152', VL_PIS: '3' });
  inserirFilho(original.pai!, semC175);
  inserirFilho(semC175, novoRegistro('C170', { VL_PIS: '1' }));
  let invalida = novoRegistro('C100', { COD_MOD: '65', NUM_DOC: '153', VL_COFINS: '4' });
  inserirFilho(original.pai!, invalida);
  inserirFilho(invalida, novoRegistro('C175', { VL_COFINS: 'inválido' }));
  // Reabre a fixture como arquivo original para que o teste de desfazer inclua os totalizadores.
  recontar(e);
  e = lerSped(new TextEncoder().encode(escreverTexto(e)), 'nfce-teste.txt');
  [, nfce, semC175, invalida] = listar(e, 'C100');
  const antes = escreverTexto(e);
  const filtradas = filtrar(linhasDe(e, 'nota'), [{ coluna: 'C100.COD_MOD', op: 'igual', valor: '65' }]);
  const previa = prepararTotaisNotas(filtradas);
  expect(previa).toMatchObject({ semItens: 1, invalidas: 1, total: 3 });
  expect(previa.notas).toHaveLength(1);
  expect(previa.notas[0].tributos.map(({ depois }) => depois)).toEqual([190, 810]);
  expect(escreverTexto(e)).toBe(antes);
  expect(aplicarTotaisNotas(previa)).toBe(2);
  expect([get(nfce, 'VL_PIS'), get(nfce, 'VL_COFINS'), get(nfce, 'VL_DOC')]).toEqual(['1,9', '8,1', '100']);
  expect(get(semC175, 'VL_PIS')).toBe('3');
  expect(get(invalida, 'VL_COFINS')).toBe('4');
  desfazer();
  expect(escreverTexto(e)).toBe(antes);
});
