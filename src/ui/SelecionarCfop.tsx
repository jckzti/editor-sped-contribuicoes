import { useState } from 'react';
import tabelas from '../core/tabelas.json';
import catalogo from './cfopCatalogo.json';
import { Dialogo } from './Dialogo';

const titulos: Record<string, string> = catalogo.codigos;
const naturezas: Record<string, string> = tabelas.natBcCred;
const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

export function naturezaDoCfop(cfop: string, cfopNatBc: Readonly<Record<string, string>>): string {
  const codigo = cfopNatBc[cfop];
  if (!codigo) return 'Sem natureza configurada';
  return naturezas[codigo] ? `${codigo} · ${naturezas[codigo]}` : codigo;
}

export function SelecionarCfop({ cfopNatBc, aoEscolher, aoVoltar }: {
  cfopNatBc: Readonly<Record<string, string>>; aoEscolher: (codigo: string) => void; aoVoltar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const termo = normalizar(busca.trim());
  const codigoBuscado = /^\d(?:\.?\d{0,3})$/.test(termo) ? termo.replace('.', '') : termo;
  const codigos = [...new Set([...Object.keys(titulos), ...Object.keys(cfopNatBc)])].sort();
  const encontrados = codigos.filter((codigo) => codigo.includes(codigoBuscado) || normalizar(titulos[codigo] ?? '').includes(termo));
  return <Dialogo titulo="Selecionar CFOP" tamanho="largo" aoFechar={aoVoltar}
    rodape={<button onClick={aoVoltar}>Voltar à inclusão</button>}>
    <label className="participantes-busca">Buscar CFOP por código ou descrição
      <input type="search" autoFocus value={busca} onChange={(ev) => setBusca(ev.target.value)} />
    </label>
    <p role="status">{encontrados.length} de {codigos.length} códigos.</p>
    <div className="participantes-lista">
      <table>
        <thead><tr><th>CFOP</th><th>Descrição</th><th>Natureza de crédito (quando aplicável)</th><th>Ação</th></tr></thead>
        <tbody>{encontrados.map((codigo) => <tr key={codigo}>
          <td>{codigo}</td><td>{titulos[codigo] ?? 'Código da configuração da apuração'}</td>
          <td>{naturezaDoCfop(codigo, cfopNatBc)}</td>
          <td><button aria-label={`Selecionar CFOP ${codigo}`} onClick={() => aoEscolher(codigo)}>Selecionar</button></td>
        </tr>)}</tbody>
      </table>
      {encontrados.length === 0 && <p>Nenhum CFOP encontrado.</p>}
    </div>
  </Dialogo>;
}
