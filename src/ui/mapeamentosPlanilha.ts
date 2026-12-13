import { CAMPOS_PLANILHA } from './planilhaPropria';

export interface MapeamentoNomeado {
  id: string;
  nome: string;
  titulos: string[];
  mapa: string[];
}

const CHAVE_MAPEAMENTOS = 'sped:mapeamentos-nomeados-c100-c170';
const chave = (escopo: string) => escopo ? 'sped:mapeamentos-nomeados-' + escopo : CHAVE_MAPEAMENTOS;

export function atualizarMapaSalvo<T>(mapa: T[], escopo: string) {
  return mapa.map((id) => id === 'acao' || ((escopo === 'operacoes-principal' || escopo === 'depreciacao-principal' || escopo === 'aquisicao-principal') && id === 'vinculo') ? '' : id);
}

export function lerMapeamentosNomeados(escopo = '', campos = CAMPOS_PLANILHA): MapeamentoNomeado[] {
  const ids = new Set(campos.map(({ id }) => id));
  try {
    const dados: unknown = JSON.parse(localStorage.getItem(chave(escopo)) ?? '[]');
    if (!Array.isArray(dados)) return [];
    const campoValido = (id: string) => ids.has(id) || (escopo === 'operacoes-principal' && /^F111\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id)) ||
      (escopo === 'depreciacao-principal' && /^F129\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id)) ||
      (escopo === 'aquisicao-principal' && /^F139\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id)) ||
      (escopo === 'fretes-principal' && /^D111\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id)) ||
      (escopo === 'energia-principal' && /^C509\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id)) ||
      (escopo === 'servicos-principal' && /^A111\.(NUM_PROC|IND_PROC)(?:_\d+)?$/.test(id));
    return dados.map((m) => Array.isArray(m?.mapa) ? { ...m, mapa: atualizarMapaSalvo(m.mapa, escopo) } : m).filter((m): m is MapeamentoNomeado => m &&
      typeof m.id === 'string' && typeof m.nome === 'string' &&
      Array.isArray(m.titulos) && m.titulos.every((t: unknown) => typeof t === 'string') &&
      Array.isArray(m.mapa) && m.mapa.length === m.titulos.length &&
      m.mapa.every((id: unknown) => typeof id === 'string' && (id === '' || campoValido(id)) &&
        (!id || m.mapa.indexOf(id) === m.mapa.lastIndexOf(id))));
  } catch {
    return [];
  }
}

export function salvarMapeamentoNomeado(id: string, nome: string, titulos: string[], mapa: string[], escopo = '', campos = CAMPOS_PLANILHA) {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe um nome para o mapeamento.');
  if (!mapa.some(Boolean)) throw new Error('Vincule pelo menos um campo antes de salvar o mapeamento.');
  const salvos = lerMapeamentosNomeados(escopo, campos);
  if (salvos.some((m) => m.id !== id && m.nome.localeCompare(limpo, 'pt-BR', { sensitivity: 'accent' }) === 0)) {
    throw new Error('Já existe um mapeamento com esse nome.');
  }
  const salvo = { id: id || crypto.randomUUID(), nome: limpo, titulos, mapa };
  const lista = [...salvos.filter((m) => m.id !== salvo.id), salvo].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  localStorage.setItem(chave(escopo), JSON.stringify(lista));
  return { salvo, lista };
}

export function excluirMapeamentoNomeado(id: string, escopo = '', campos = CAMPOS_PLANILHA) {
  const lista = lerMapeamentosNomeados(escopo, campos).filter((m) => m.id !== id);
  localStorage.setItem(chave(escopo), JSON.stringify(lista));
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
