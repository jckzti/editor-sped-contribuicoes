import { expect, it } from 'vitest';
import type { Escrituracao } from '../core/modelo';
import type { ArquivoCatalogo } from './persistencia';
import { selecionarSaldosSalvos } from './saldosSalvos';

const aberto = (periodo: string) => ({ id: 'aberto-' + periodo, cnpj: 'empresa', periodo }) as Escrituracao;
const salvo = (periodo: string, cnpj = 'empresa', apuracaoDesatualizada = false): ArquivoCatalogo => ({
  id: cnpj + periodo, cnpj, periodo, empresa: cnpj, nomeArquivo: '', alterada: false, apuracaoDesatualizada,
});

it('usa o mês fechado imediatamente anterior da mesma empresa e prioriza a versão aberta', () => {
  const fev = aberto('202502');
  const jan = aberto('202501');
  const biblioteca = [salvo('202501'), salvo('202501', 'outra')];
  expect([...selecionarSaldosSalvos([fev], biblioteca)]).toEqual([[fev.id, 'empresa202501']]);
  expect(selecionarSaldosSalvos([jan, fev], biblioteca).size).toBe(0);
});

it('interrompe diante de lacuna, duplicidade ou saldo salvo desatualizado', () => {
  const mar = aberto('202503');
  expect(() => selecionarSaldosSalvos([mar], [salvo('202501')])).toThrow(/lacuna/);
  expect(() => selecionarSaldosSalvos([mar], [salvo('202502', 'empresa', true)])).toThrow(/conferência/);
  const fev = salvo('202502');
  expect(() => selecionarSaldosSalvos([mar], [fev, { ...fev, id: 'outro' }])).toThrow(/conferência/);
});
