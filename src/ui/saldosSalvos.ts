import { criteriosDe, type ConfigApuracao } from '../core/apuracao';
import { proximoPeriodo } from '../core/apuracao/util';
import { centavos } from '../core/dec';
import { get, listar, type Escrituracao } from '../core/modelo';
import { periodoLegivel } from './formato';
import { carregarArquivosSalvos, listarArquivosSalvos, type ArquivoCatalogo } from './persistencia';

export function selecionarSaldosSalvos(abertos: Escrituracao[], catalogo: ArquivoCatalogo[]): Map<string, string> {
  const fontes = new Map<string, string>();
  const idsAbertos = new Set(abertos.map((e) => e.id));
  const fechados = catalogo.filter((e) => !idsAbertos.has(e.id));
  for (const atual of abertos) {
    const anteriores = [...abertos, ...fechados].filter((e) => e.cnpj === atual.cnpj && e.periodo < atual.periodo);
    const ultimo = anteriores.reduce((periodo, e) => e.periodo > periodo ? e.periodo : periodo, '');
    if (!ultimo) continue;
    if (proximoPeriodo(ultimo) !== atual.periodo) {
      throw new Error(`Há uma lacuna entre ${periodoLegivel(ultimo)} e ${periodoLegivel(atual.periodo)}. Importe ou abra os meses faltantes antes de encadear o saldo credor.`);
    }
    if (abertos.some((e) => e.cnpj === atual.cnpj && e.periodo === ultimo)) continue;
    const candidatos = fechados.filter((e) => e.cnpj === atual.cnpj && e.periodo === ultimo);
    if (candidatos.length !== 1 || candidatos[0].apuracaoDesatualizada) {
      throw new Error(`O saldo salvo de ${periodoLegivel(ultimo)} precisa de conferência. Abra o período correto e recalcule antes de encadear o saldo credor.`);
    }
    fontes.set(atual.id, candidatos[0].id);
  }
  return fontes;
}

export async function prepararSaldosSalvos(abertos: Escrituracao[], config: ConfigApuracao): Promise<Map<string, Escrituracao>> {
  const encadeados = abertos.filter((e) => criteriosDe(config, e.cnpj).saldoCredor === 'encadear');
  if (!encadeados.length) return new Map();
  const fontes = selecionarSaldosSalvos(encadeados, await listarArquivosSalvos());
  if (!fontes.size) return new Map();
  const ids = [...new Set(fontes.values())];
  const salvos = await carregarArquivosSalvos(ids, config, [], false);
  if (salvos.apuracaoDesatualizada || salvos.relatorios.some((r) => r.apuracao?.recalculada === false)) {
    throw new Error('Uma apuração anterior salva está pendente. Abra o período de origem e recalcule antes de encadear o saldo credor.');
  }
  const porId = new Map(salvos.escrituracoes.map((e) => [e.id, e]));
  for (const e of salvos.escrituracoes) {
    for (const tipo of ['1100', '1500']) {
      if (listar(e, tipo).some((r) => centavos(get(r, 'SLD_CRED_FIM')) > 0 &&
          (centavos(get(r, 'VL_CRED_TRANS')) || centavos(get(r, 'VL_CRED_OUT'))))) {
        throw new Error(`O saldo salvo de ${periodoLegivel(e.periodo)} tem transferências ou outras utilizações. Confira o ${tipo} do período antes de encadear.`);
      }
    }
  }
  return new Map([...fontes].map(([atual, anterior]) => [atual, porId.get(anterior)!]));
}
