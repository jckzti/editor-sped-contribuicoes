import tabelas from '../core/tabelas.json';
import catalogo from './cfopCatalogo.json';

const titulos: Record<string, string> = catalogo.codigos;
const naturezas: Record<string, string> = tabelas.natBcCred;

export function naturezaDoCfop(cfop: string, cfopNatBc: Readonly<Record<string, string>>): string {
  const codigo = cfopNatBc[cfop];
  if (!codigo) return 'Sem natureza configurada';
  return naturezas[codigo] ? `${codigo} · ${naturezas[codigo]}` : codigo;
}

export function SelecionarCfop({ cfop, cfopNatBc, aoEscolher }: {
  cfop: string; cfopNatBc: Readonly<Record<string, string>>; aoEscolher: (codigo: string) => void;
}) {
  const codigos = [...new Set([...Object.keys(titulos), ...Object.keys(cfopNatBc)])].sort();
  return <label>CFOP
    <select value={cfop} onChange={(ev) => aoEscolher(ev.target.value)}>
      <option value="">Selecione</option>
      {codigos.map((codigo) => <option key={codigo} value={codigo}>
        {codigo} · {titulos[codigo] ?? 'Código da configuração da apuração'}
      </option>)}
    </select>
  </label>;
}
