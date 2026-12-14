import { expect, it } from 'vitest';
import { correspondePeriodo, selecionarVisiveis } from './filtroPeriodos';

it('filtra por ano, mês num ano ou mês em todos os anos', () => {
  const periodos = ['202607', '2026-06', '202507', '202505'];
  expect(periodos.filter((p) => correspondePeriodo(p, { ano: '2026' }))).toEqual(['202607', '2026-06']);
  expect(periodos.filter((p) => correspondePeriodo(p, { mes: '07', ano: '2025' }))).toEqual(['202507']);
  expect(periodos.filter((p) => correspondePeriodo(p, { mes: '07' }))).toEqual(['202607', '202507']);
});

it('preserva as marcações fora do filtro ao marcar e desmarcar os períodos visíveis', () => {
  const visiveis = new Set(['jun-26', 'jul-26']);
  const marcados = selecionarVisiveis(['jul-25', 'jul-26'], visiveis);
  expect(marcados).toEqual(['jul-25', 'jul-26', 'jun-26']);
  expect(selecionarVisiveis(marcados, visiveis)).toEqual(['jul-25']);
  expect(selecionarVisiveis(marcados, new Set())).toEqual(marcados);
});
