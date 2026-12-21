import { expect, it } from 'vitest';
import { resumoImportacao } from './ImportarPlanilhaPropria';
import type { LinhaPrevia } from './planilhaPropria';

it('libera a conclusão quando as únicas linhas aptas já conferem e têm cadastro ignorado', () => {
  const conferida: LinhaPrevia = {
    cnpj: '12345678000195', periodo: '2025-01', linha: 2, nota: '1', item: '1', chaveAcesso: '',
    acao: 'automatico', resultado: 'Sem alterações', detalhe: 'Os dados já conferem.',
    cadastros: [{ registro: '0200', codigo: 'ITEM' }],
  };
  const bloqueada: LinhaPrevia = { ...conferida, linha: 3, resultado: 'Pendência', erro: true };
  const resumo = resumoImportacao({ linhas: [conferida, bloqueada], pendencias: 1, notasNovas: 0, aplicar: () => ({}) as never });
  expect(resumo.aptas).toBe(1);
  expect(resumo.importadas).toEqual([]);
  expect(resumo.conferidasComPendencia).toEqual([conferida]);
  expect(resumo.recusadas).toEqual([bloqueada]);
});

it('conta exclusões aptas e deixa ocorrências ambíguas no relatório de pendências', () => {
  const excluir: LinhaPrevia = {
    cnpj: '12345678000195', periodo: '2025-01', linha: 2, nota: '1', item: '5102', chaveAcesso: '',
    acao: 'automatico', resultado: 'Excluir C175', detalhe: 'Excluir C175 existente.',
  };
  const bloqueada = { ...excluir, linha: 3, resultado: 'Pendência', erro: true };
  const resumo = resumoImportacao({ linhas: [excluir, bloqueada], pendencias: 1, notasNovas: 0, aplicar: () => ({}) as never });
  expect(resumo.aptas).toBe(1);
  expect(resumo.exclusoes).toEqual([excluir]);
  expect(resumo.recusadas).toEqual([bloqueada]);
});