import { fmtCentavos } from './dec';
import { aplicarPlano } from './edicao';
import { get, type Escrituracao, type Registro } from './modelo';
import { executar } from './operacao';
import { centavosRapido } from './util';

const TRIBUTOS = ['VL_PIS', 'VL_COFINS'] as const;

export function prepararTotaisNotas(linhas: readonly { e: Escrituracao; reg: Registro }[]) {
  let semItens = 0;
  let invalidas = 0;
  const notas = linhas.flatMap(({ e, reg }) => {
    const nfce = get(reg, 'COD_MOD') === '65';
    const filhos = reg.filhos.filter((r) => r.reg === (nfce ? 'C175' : 'C170'));
    const itens = filhos.length;
    if (!itens) { semItens++; return []; }
    const tributos = TRIBUTOS.map((campo) => ({
      campo, antes: centavosRapido(get(reg, campo)),
      depois: filhos.reduce((total, filho) => total + centavosRapido(get(filho, campo)), 0),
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
