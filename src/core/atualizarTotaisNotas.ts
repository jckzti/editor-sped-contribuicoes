import { fmtCentavos } from './dec';
import { aplicarPlano } from './edicao';
import { DERIVADOS_C100, somasC100 } from './leituras';
import { get, type Escrituracao, type Registro } from './modelo';
import { executar } from './operacao';
import { centavosRapido } from './util';

const TRIBUTOS = ['VL_PIS', 'VL_COFINS'] as const;
const INDICES = TRIBUTOS.map((campo) => DERIVADOS_C100.findIndex(([nome]) => nome === campo));

export function prepararTotaisNotas(linhas: readonly { e: Escrituracao; reg: Registro }[]) {
  let semItens = 0;
  let invalidas = 0;
  const notas = linhas.flatMap(({ e, reg }) => {
    const itens = reg.filhos.filter((r) => r.reg === 'C170').length;
    if (!itens) { semItens++; return []; }
    const somas = somasC100(reg, false);
    const tributos = TRIBUTOS.map((campo, i) => ({
      campo, antes: centavosRapido(get(reg, campo)), depois: somas[INDICES[i]],
    }));
    if (tributos.some(({ depois }) => !Number.isSafeInteger(depois) || depois < 0)) { invalidas++; return []; }
    return tributos.some(({ antes, depois }) => antes !== depois) ? [{ e, reg, itens, tributos }] : [];
  });
  return { notas, semItens, invalidas, total: linhas.length };
}

export function aplicarTotaisNotas(previa: ReturnType<typeof prepararTotaisNotas>) {
  return executar('Atualizar PIS e Cofins das notas (C100)', () =>
    aplicarPlano(previa.notas.flatMap(({ e, reg, tributos }) => tributos
      .filter(({ antes, depois }) => antes !== depois)
      .map(({ campo, depois }) => ({ e, r: reg, campo, valor: fmtCentavos(depois) })))));
}
