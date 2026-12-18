import { expect, it } from 'vitest';
import { lerSped } from '../core/leitor';
import { filhosDe, get, listar } from '../core/modelo';
import { desfazer } from '../core/operacao';
import { resumoImportacao } from './ImportarPlanilhaPropria';
import { prepararPlanilhaCadastro, sugerirMapaCadastro } from './planilhaCadastros';

const matriz = '12345678000195';
const filial = '12345678000276';

it('importa a primeira unidade válida por estabelecimento e período e mantém as demais como pendência', () => {
  const criar = (mes: string) => lerSped(Buffer.from([
    '|0000|006|0|||01' + mes + '2025|28' + mes + '2025|EMPRESA TESTE|' + matriz + '|SC|4202404||00|9|',
    '|0001|0|', '|0140|1|EMPRESA TESTE|' + matriz + '|SC||4202404|||',
    '|0190|UN|Unidade|', '|0140|2|FILIAL TESTE|' + filial + '|SC||4202404|||', '|0990|5|', '|9999|7|',
  ].join('\n'), 'latin1'), 'teste.txt');
  const janeiro = criar('01');
  const fevereiro = criar('02');
  const titulos = ['CNPJ estabelecimento', 'Competência', 'Código da unidade', 'Descrição'];
  const mapa = sugerirMapaCadastro(titulos, [], '0190');
  expect(mapa).toEqual(['cnpj', 'periodo', '0190.UNID', '0190.DESCR']);
  const folha = {
    titulos,
    linhas: [
      [matriz, '2025-01', 'CX', ''],
      [matriz, '2025-01', 'CX', 'Caixa'],
      [matriz, '2025-01', 'CX', 'Outra descrição'],
      [matriz, '2025-01', 'UN', 'Unidade revisada'],
      [matriz, '2025-01', 'UN', 'Não sobrescrever'],
      [filial, '2025-01', 'CX', 'Caixa filial'],
      [matriz, '2025-02', 'CX', 'Caixa fevereiro'],
    ].map((campos, i) => ({ campos, linha: i + 2, datas: new Map<number, string>(), numeros: new Set<number>() })),
  };
  const previa = prepararPlanilhaCadastro(folha, mapa, [janeiro, fevereiro], '0190');
  expect(previa.linhas.map((l) => l.resultado)).toEqual([
    'Pendência', 'Incluir unidade', 'Pendência', 'Alterar unidade', 'Pendência', 'Incluir unidade', 'Incluir unidade',
  ]);
  expect(previa.linhas[2].detalhe).toContain('linha 3');
  expect(resumoImportacao(previa).aptas).toBe(4);
  previa.aplicar(true);
  const [estab, outro] = listar(janeiro, '0140');
  expect(filhosDe(estab, '0190').map((r) => get(r, 'DESCR'))).toEqual(['Unidade revisada', 'Caixa']);
  expect(filhosDe(outro, '0190').map((r) => get(r, 'DESCR'))).toEqual(['Caixa filial']);
  expect(listar(fevereiro, '0190').map((r) => get(r, 'DESCR'))).toEqual(['Unidade', 'Caixa fevereiro']);
  expect(listar(janeiro, '0190')[1].origemInclusao).toBe('excel');
  desfazer();
  expect(listar(janeiro, '0190').map((r) => get(r, 'DESCR'))).toEqual(['Unidade']);
});
