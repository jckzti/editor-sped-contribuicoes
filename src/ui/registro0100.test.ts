import { expect, it } from 'vitest';
import { escreverTexto } from '../core/escritor';
import { lerSped } from '../core/leitor';
import { listar } from '../core/modelo';
import { desfazer, limparHistorico } from '../core/operacao';
import { gravarRegistro0100, prepararRegistro0100 } from './registro0100';

it('revisa e grava o contabilista somente na escrituração escolhida, com desfazer', () => {
  limparHistorico();
  const original = '|0100|Contabilista Teste|52998224725|SC001234||88000000|Rua Teste|1||Centro|4832000000||antes@example.com|4205407|';
  const txt = new TextEncoder().encode([
    '|0000|006|0|||01022025|28022025|Empresa Teste|12345678000195|SC|4205407||00|1|',
    '|0001|0|', original, '|0990|4|', '|9999|5|',
  ].join('\n'));
  const e = lerSped(txt, 'teste.txt');
  const outra = lerSped(txt, 'outra.txt');
  const [contabilista] = listar(e, '0100');
  const previa = prepararRegistro0100(contabilista, { NOME: 'Novo nome', CPF: '529.982.247-25', EMAIL: 'novo@example.com' });
  expect(previa.map(({ campo }) => campo)).toEqual(['NOME', 'EMAIL']);
  expect(escreverTexto(e)).toContain(original);
  expect(() => gravarRegistro0100(outra, contabilista, previa)).toThrow();
  expect(() => prepararRegistro0100(contabilista, { CPF: '11111111111' })).toThrow();
  expect(() => prepararRegistro0100(contabilista, { CRC: '' })).toThrow();
  gravarRegistro0100(e, contabilista, previa);
  expect(escreverTexto(e)).toContain(original.replace('Contabilista Teste', 'Novo nome').replace('antes@', 'novo@'));
  expect(escreverTexto(outra)).toContain(original);
  desfazer();
  expect(escreverTexto(e)).toContain(original);
});
