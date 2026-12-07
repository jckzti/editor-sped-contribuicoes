import { CAMPOS_PLANILHA } from './planilhaPropria';

export interface MapeamentoNomeado {
  id: string;
  nome: string;
  titulos: string[];
  mapa: string[];
}

const CHAVE_MAPEAMENTOS = 'sped:mapeamentos-nomeados-c100-c170';
const CAMPOS = new Set(CAMPOS_PLANILHA.map(({ id }) => id));

export function lerMapeamentosNomeados(): MapeamentoNomeado[] {
  try {
    const dados: unknown = JSON.parse(localStorage.getItem(CHAVE_MAPEAMENTOS) ?? '[]');
    if (!Array.isArray(dados)) return [];
    return dados.filter((m): m is MapeamentoNomeado => m &&
      typeof m.id === 'string' && typeof m.nome === 'string' &&
      Array.isArray(m.titulos) && m.titulos.every((t: unknown) => typeof t === 'string') &&
      Array.isArray(m.mapa) && m.mapa.length === m.titulos.length &&
      m.mapa.every((id: unknown) => typeof id === 'string' && (id === '' || CAMPOS.has(id)) &&
        (!id || m.mapa.indexOf(id) === m.mapa.lastIndexOf(id))));
  } catch {
    return [];
  }
}

export function salvarMapeamentoNomeado(id: string, nome: string, titulos: string[], mapa: string[]) {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe um nome para o mapeamento.');
  if (!mapa.some(Boolean)) throw new Error('Vincule pelo menos um campo antes de salvar o mapeamento.');
  const salvos = lerMapeamentosNomeados();
  if (salvos.some((m) => m.id !== id && m.nome.localeCompare(limpo, 'pt-BR', { sensitivity: 'accent' }) === 0)) {
    throw new Error('Já existe um mapeamento com esse nome.');
  }
  const salvo = { id: id || crypto.randomUUID(), nome: limpo, titulos, mapa };
  const lista = [...salvos.filter((m) => m.id !== salvo.id), salvo].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  localStorage.setItem(CHAVE_MAPEAMENTOS, JSON.stringify(lista));
  return { salvo, lista };
}

export function excluirMapeamentoNomeado(id: string) {
  const lista = lerMapeamentosNomeados().filter((m) => m.id !== id);
  localStorage.setItem(CHAVE_MAPEAMENTOS, JSON.stringify(lista));
  return lista;
}

export function aplicarMapeamentoNomeado(modelo: MapeamentoNomeado, titulos: string[]) {
  if (titulos.length === modelo.titulos.length && titulos.every((t, i) => t === modelo.titulos[i])) {
    return [...modelo.mapa];
  }
  const colunaPorTitulo = new Map<string, string>();
  const titulosRepetidos = new Set<string>();
  for (const [i, titulo] of modelo.titulos.entries()) {
    if (colunaPorTitulo.has(titulo)) titulosRepetidos.add(titulo);
    colunaPorTitulo.set(titulo, modelo.mapa[i]);
  }
  return titulos.map((titulo, i) => titulo && !titulosRepetidos.has(titulo) &&
    titulos.indexOf(titulo) === i && titulos.lastIndexOf(titulo) === i ? colunaPorTitulo.get(titulo) ?? '' : '');
}
