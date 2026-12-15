import { expect, it } from 'vitest';
import { escreverTexto } from './escritor';
import { verificarPerfil } from './apuracao/perfil';
import { get, inserirFilho, novoRegistro, type Escrituracao } from './modelo';
import { desfazer, limparHistorico } from './operacao';
import { editarSaldoCredor, excluirSaldo, gravarSaldo, lerSaldoCredor, localizarSaldo, prepararCamposSaldo, saldoCredorEditado } from './saldosCredores';

function fixture(tipo: '1100' | '1500', periodo: string) {
  const raiz = novoRegistro('0000');
  const bloco = novoRegistro('1001');
  const r = novoRegistro(tipo, {
    PER_APU_CRED: periodo, COD_CRED: '101', ORIG_CRED: '01',
    VL_CRED_APU: '950', VL_CRED_EXT_APU: '50', VL_TOT_CRED_APU: '1000', VL_CRED_DESC_PA_ANT: '100',
    VL_CRED_PER_EFD: '10', VL_CRED_DCOMP_EFD: '20', SLD_CRED_FIM: '870',
  });
  inserirFilho(raiz, bloco);
  inserirFilho(bloco, r);
  const e = { id: 'teste', periodo: '202610', raiz, alterada: false } as Escrituracao;
  return { e, r };
}

it('edita o 1100, atualiza os saldos e restaura a edição e o bloqueio ao desfazer', () => {
  limparHistorico();
  const { e, r } = fixture('1100', '092026');
  const antes = lerSaldoCredor(e, r);
  expect(editarSaldoCredor(e, r, {
    periodo: '2026-09', codigo: '101', credito: '1000', utilizadoAnterior: '120',
    utilizadoMes: '30', ressarcimento: '20',
  })).toBe(true);
  expect(lerSaldoCredor(e, r)).toMatchObject({ saldoAnterior: 88000, outrasUtilizacoes: 2000, saldo: 81000 });
  expect(get(r, 'VL_CRED_EXT_APU')).toBe('50');
  expect(verificarPerfil(e).map((a) => a.codigo)).toContain('APURACAO_SALDO_EDITADO');
  expect(desfazer()).not.toBeNull();
  expect(saldoCredorEditado(e)).toBe(false);
  expect(lerSaldoCredor(e, r)).toEqual(antes);
});

it('apresenta o desconto da origem como uso atual no 1500 do próprio mês', () => {
  limparHistorico();
  const { e, r } = fixture('1500', '102026');
  expect(lerSaldoCredor(e, r)).toMatchObject({ utilizadoAnterior: 0, saldoAnterior: 100000, utilizadoMes: 10000 });
  expect(() => editarSaldoCredor(e, r, {
    periodo: '2026-10', codigo: '101', credito: '1000', utilizadoAnterior: '0', utilizadoMes: '990', ressarcimento: '20',
  })).toThrow('ultrapassam');
  expect(saldoCredorEditado(e)).toBe(false);
});

it.each(['1100', '1500'] as const)('grava, altera e exclui %s com contadores e desfazer', (tipo) => {
  limparHistorico();
  const raiz = novoRegistro('0000');
  const e = { id: tipo, periodo: '202610', raiz, alterada: false, quebraLinha: '\n' } as Escrituracao;
  const entrada = {
    PER_APU_CRED: '09/2026', ORIG_CRED: '01', COD_CRED: '101',
    VL_CRED_APU: '1.000,00', VL_CRED_EXT_APU: '50', VL_CRED_DESC_PA_ANT: '100',
    VL_CRED_PER_PA_ANT: '5', VL_CRED_DCOMP_PA_ANT: '5', VL_CRED_DESC_EFD: '20',
    VL_CRED_PER_EFD: '10', VL_CRED_DCOMP_EFD: '3', VL_CRED_TRANS: '2', VL_CRED_OUT: '1',
  };
  const dados = prepararCamposSaldo(e, tipo, entrada);
  expect(dados).toMatchObject({ PER_APU_CRED: '092026', VL_TOT_CRED_APU: '1050', SD_CRED_DISP_EFD: '940', SLD_CRED_FIM: '904' });
  expect(gravarSaldo(e, tipo, dados)).toBe(true);
  expect(escreverTexto(e)).toContain('|' + tipo + '|092026|01||101|1000|50|1050|');
  expect(escreverTexto(e)).toContain('|1990|3|');
  expect(saldoCredorEditado(structuredClone(e))).toBe(true);
  expect(() => gravarSaldo(e, tipo, dados)).toThrow('Já existe');
  const r = localizarSaldo(e, tipo, dados)!;
  const novos = prepararCamposSaldo(e, tipo, { ...entrada, VL_CRED_DESC_EFD: '30' });
  expect(gravarSaldo(e, tipo, novos, r, 'excel')).toBe(true);
  expect(get(r, 'SLD_CRED_FIM')).toBe('894');
  excluirSaldo(e, tipo, r);
  expect(escreverTexto(e)).not.toContain('|' + tipo + '|');
  expect(escreverTexto(e)).toContain('|1001|1|');
  expect(saldoCredorEditado(structuredClone(e))).toBe(true);
  desfazer();
  expect(localizarSaldo(e, tipo, dados)).toBe(r);
  desfazer();
  expect(get(r, 'SLD_CRED_FIM')).toBe('904');
  desfazer();
  expect(saldoCredorEditado(e)).toBe(false);
});

it('rejeita valores divergentes do saldo calculado e período de crédito futuro', () => {
  const { e } = fixture('1100', '092026');
  const entrada = { PER_APU_CRED: '09/2026', ORIG_CRED: '01', COD_CRED: '101', VL_CRED_APU: '10', VL_CRED_DESC_PA_ANT: '0' };
  expect(() => prepararCamposSaldo(e, '1100', { ...entrada, SLD_CRED_FIM: '20' })).toThrow('diverge');
  expect(() => prepararCamposSaldo(e, '1100', { ...entrada, PER_APU_CRED: '11/2026' })).toThrow('período');
  expect(() => prepararCamposSaldo(e, '1100', { ...entrada, VL_CRED_DESC_EFD: '20' })).toThrow('ultrapassam');
});
