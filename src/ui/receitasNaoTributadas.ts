import { centavos } from '../core/dec';
import { filhosDe, get, listar, type Escrituracao, type Registro } from '../core/modelo';

export interface DetalheReceita {
  natureza: string;
  complemento: string;
  valor: number;
  registro?: Registro;
}

export interface ReceitaTributo {
  total: number;
  pais?: Registro[];
  detalhes: DetalheReceita[];
}

interface ReceitaPorCst {
  cst: string;
  pis?: ReceitaTributo;
  cofins?: ReceitaTributo;
}

const REGISTROS = [
  { tributo: 'pis', pai: 'M400', filho: 'M410', campo: 'CST_PIS' },
  { tributo: 'cofins', pai: 'M800', filho: 'M810', campo: 'CST_COFINS' },
] as const;

export function receitasNaoTributadas(e: Escrituracao, incluirRegistros = false): ReceitaPorCst[] {
  const porCst = new Map<string, ReceitaPorCst>();
  for (const { tributo, pai, filho, campo } of REGISTROS) {
    for (const registro of listar(e, pai)) {
      const cst = get(registro, campo).trim();
      const linha = porCst.get(cst) ?? { cst };
      const valores = linha[tributo] ??= { total: 0, detalhes: [] };
      if (incluirRegistros) (valores.pais ??= []).push(registro);
      valores.total += centavos(get(registro, 'VL_TOT_REC'));
      for (const detalhe of filhosDe(registro, filho)) {
        valores.detalhes.push({
          ...(incluirRegistros ? { registro: detalhe } : {}),
          natureza: get(detalhe, 'NAT_REC').trim(),
          complemento: get(detalhe, 'DESC_COMPL').trim(),
          valor: centavos(get(detalhe, 'VL_REC')),
        });
      }
      porCst.set(cst, linha);
    }
  }
  return [...porCst.values()].sort((a, b) => a.cst.localeCompare(b.cst));
}
