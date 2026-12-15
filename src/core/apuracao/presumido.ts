import { filhosDe, get, listar, type Escrituracao } from '../modelo';
import { grupoDoCodCred, type Grupo } from './rateio';
import type { Tributo } from './tributos';
import { aliqEsc } from './util';

export type VinculosCst67 = Record<string, Grupo[]>;
const chave = (aliq: bigint, natBc: string) => `${aliq}|${natBc}`;

export function aprenderVinculosCst67(e: Escrituracao, t: Tributo): VinculosCst67 {
  const vinculos: VinculosCst67 = {};
  for (const credito of listar(e, t.M100)) {
    const codigo = get(credito, 'COD_CRED');
    const grupo = grupoDoCodCred(codigo);
    if (!grupo || codigo.slice(1) !== '07') continue;
    const aliq = aliqEsc(get(credito, `ALIQ_${t.sfx}`));
    for (const detalhe of filhosDe(credito, t.M105)) {
      if (get(detalhe, `CST_${t.sfx}`) !== '67') continue;
      const grupos = vinculos[chave(aliq, get(detalhe, 'NAT_BC_CRED'))] ??= [];
      if (!grupos.includes(grupo)) grupos.push(grupo);
    }
  }
  return vinculos;
}

export function gruposCst67(vinculos: VinculosCst67 | undefined, aliq: bigint, natBc: string): Grupo[] {
  const grupos = vinculos?.[chave(aliq, natBc)];
  return grupos?.length === 1 ? grupos : [];
}
