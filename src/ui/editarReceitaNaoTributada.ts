import { deEscala, paraEscala } from '../core/dec';
import { filhosDe, get, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { alterar, inserir, remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { normalizarNumero } from '../core/util';
import catalogo from './naturezasReceita.json';

const naturezas: Readonly<Record<string, Readonly<Record<string, string>>>> = catalogo.descricoes;

export function prepararDetalheReceita(e: Escrituracao, pai: Registro, detalhe: Registro | undefined, natureza: string, entrada: string) {
  if (pai.reg !== 'M400' && pai.reg !== 'M800' || !listar(e, pai.reg).includes(pai)) throw new Error('O registro principal não está mais no período selecionado.');
  const tipoFilho = pai.reg === 'M400' ? 'M410' : 'M810';
  const cst = get(pai, pai.reg === 'M400' ? 'CST_PIS' : 'CST_COFINS').trim();
  const filhos = filhosDe(pai, tipoFilho);
  if (detalhe && !filhos.includes(detalhe)) throw new Error('O detalhamento mudou. Abra novamente a edição.');
  if (!Object.hasOwn(naturezas[cst] ?? {}, natureza)) throw new Error('Escolha uma natureza válida para o CST.');
  const normal = normalizarNumero(entrada);
  if (!normal || !/^\d+(?:\.\d{1,2})?$/.test(normal)) throw new Error('Informe um valor positivo com até duas casas decimais.');
  const valor = paraEscala(normal, 2);
  if (valor <= 0n) throw new Error('Informe um valor maior que zero.');
  const total = filhos.reduce((soma, filho) => filho === detalhe ? soma : soma + paraEscala(get(filho, 'VL_REC'), 2), valor);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < 0n) throw new Error('Confira o total do CST antes de gravar.');
  const conta = detalhe ? get(detalhe, 'COD_CTA') : '';
  const complemento = detalhe ? get(detalhe, 'DESC_COMPL') : '';
  if ((!detalhe || natureza !== get(detalhe, 'NAT_REC').trim()) && filhos.some((f) => f !== detalhe &&
      get(f, 'NAT_REC').trim() === natureza && get(f, 'COD_CTA') === conta && get(f, 'DESC_COMPL') === complemento)) {
    throw new Error('Já existe um detalhamento com essa natureza, conta e descrição. Edite a linha existente.');
  }
  return { tipoFilho, conta, complemento, valor: deEscala(valor, 2), total: deEscala(total, 2) };
}

export function gravarDetalheReceita(e: Escrituracao, pai: Registro, detalhe: Registro | undefined, natureza: string, entrada: string) {
  const proposta = prepararDetalheReceita(e, pai, detalhe, natureza, entrada);
  executar(detalhe ? 'Editar natureza da receita' : 'Incluir natureza da receita', () => {
    const novo = novoRegistro(proposta.tipoFilho, {
      NAT_REC: natureza, VL_REC: proposta.valor, COD_CTA: proposta.conta, DESC_COMPL: proposta.complemento,
    });
    novo.origemInclusao = 'manual';
    const posicao = detalhe ? pai.filhos.indexOf(detalhe) : undefined;
    if (detalhe) remover(e, detalhe);
    inserir(e, pai, novo, posicao);
    alterar(e, pai, 'VL_TOT_REC', proposta.total);
  });
}
