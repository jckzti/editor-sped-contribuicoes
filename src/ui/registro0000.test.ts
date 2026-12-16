import { expect, it } from 'vitest';
import { escreverTexto } from '../core/escritor';
import { lerSped } from '../core/leitor';
import { desfazer, limparHistorico, refazer } from '../core/operacao';
import { gravarRegistro0000, prepararRegistro0000 } from './registro0000';

it('revisa e grava o 0000, sincroniza a escrituração e permite desfazer', () => {
  limparHistorico();
  const original = '|0000|006|0|||01022025|28022025|Empresa Teste|12345678000195|SC|4205407||00|1|';
  const e = lerSped(new TextEncoder().encode(original + '\n|9999|2|\n'), 'teste.txt');
  const id = e.id;
  const previa = prepararRegistro0000(e, {
    NOME: 'Empresa Editada', DT_INI: '01/03/2025', DT_FIN: '31/03/2025', IND_NAT_PJ: '05', IND_ATIV: '9',
  });
  expect(escreverTexto(e)).toContain(original);
  expect(previa.map((m) => m.campo)).toEqual(['NOME', 'DT_INI', 'DT_FIN', 'IND_NAT_PJ', 'IND_ATIV']);
  expect(gravarRegistro0000(e, previa)).toBe(true);
  expect(e).toMatchObject({ id, nome: 'Empresa Editada', periodo: '202503', dtIni: '01032025', dtFim: '31032025' });
  expect(escreverTexto(e)).toContain('|0000|006|0|||01032025|31032025|Empresa Editada|12345678000195|SC|4205407||05|9|');
  expect(() => prepararRegistro0000(e, { IND_ATIV: '8' })).toThrow();
  expect(() => prepararRegistro0000(e, { DT_FIN: '01/02/2025' })).toThrow();
  expect(() => gravarRegistro0000(e, previa)).toThrow();
  desfazer();
  expect(e).toMatchObject({ id, nome: 'Empresa Teste', periodo: '202502' });
  expect(escreverTexto(e)).toContain(original);
  refazer();
  expect(e.periodo).toBe('202503');
  limparHistorico();
});
