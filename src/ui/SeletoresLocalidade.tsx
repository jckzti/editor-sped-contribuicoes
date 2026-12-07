import { useState } from 'react';
import dadosIbge from './municipiosIbge.json';
import dadosBacen from './paisesBacen.json';

type PropsSeletor = { valor: string; aoAlterar: (valor: string) => void };

const paises: Record<string, string> = dadosBacen.paises;
const opcoesPais = Object.entries(paises).sort(([, a], [, b]) => a.localeCompare(b, 'pt-BR'));

export function SeletorPais({ valor, aoAlterar }: PropsSeletor) {
  const nomeAnterior = paises[valor.replace(/^0+/, '').padStart(4, '0')];
  return <label>País *
    <select value={valor} onChange={(ev) => aoAlterar(ev.currentTarget.value)}>
      <option value="">Selecione</option>
      {valor && !Object.hasOwn(paises, valor) && <option value={valor}>{nomeAnterior ?? 'Código cadastrado'} · {valor}</option>}
      {opcoesPais.map(([codigo, nome]) => <option key={codigo} value={codigo}>{nome} · {codigo}</option>)}
    </select>
  </label>;
}

const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
const municipios = dadosIbge.municipios.map(([codigo, nome, uf]) => ({
  codigo, rotulo: nome + ' (' + uf + ') · ' + codigo, busca: normalizar(nome + ' ' + uf + ' ' + codigo),
})).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
const porCodigo = new Map(municipios.map((m) => [m.codigo, m.rotulo]));
const LIMITE_RESULTADOS = 80;

export function SeletorMunicipio({ valor, aoAlterar }: PropsSeletor) {
  const [busca, setBusca] = useState('');
  const termos = normalizar(busca).trim().split(/\s+/).filter(Boolean);
  const resultados = termos.length ? municipios.filter((m) => termos.every((termo) => m.busca.includes(termo))) : [];
  const visiveis = resultados.slice(0, LIMITE_RESULTADOS);
  const mostrarAtual = valor && !visiveis.some(({ codigo }) => codigo === valor);

  return <div className="seletor-municipio">
    <label>Buscar município
      <input type="search" placeholder="Nome, UF ou código IBGE" value={busca} onChange={(ev) => setBusca(ev.currentTarget.value)} />
    </label>
    <label>Município (IBGE)
      <select value={valor} onChange={(ev) => { aoAlterar(ev.currentTarget.value); setBusca(''); }}>
        <option value="">{termos.length ? 'Selecione' : 'Sem município'}</option>
        {mostrarAtual && <option value={valor}>{porCodigo.get(valor) ?? 'Código cadastrado · ' + valor}</option>}
        {visiveis.map(({ codigo, rotulo }) => <option key={codigo} value={codigo}>{rotulo}</option>)}
      </select>
    </label>
    {termos.length > 0 && (resultados.length === 0 || resultados.length > LIMITE_RESULTADOS) &&
      <small role="status">{resultados.length === 0 ? 'Nenhum município encontrado.' : 'Refine a busca para ver menos resultados.'}</small>}
  </div>;
}
