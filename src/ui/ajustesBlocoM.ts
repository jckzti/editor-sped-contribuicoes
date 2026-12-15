import { centavos, fmtCentavos } from '../core/dec';
import { normalizarCampo } from '../core/edicao';
import { filhosDe, get, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { alterar, inserir, remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { codigosAjusteBlocoM } from './codigosAjusteBlocoM';

const ajustesPorPai: Readonly<Record<string, string>> = { M100: 'M110', M500: 'M510', M210: 'M220', M610: 'M620' };
export const registroDoAjuste = (pai: Registro) => ajustesPorPai[pai.reg];
const dinheiro = (r: Registro, campo: string) => centavos(get(r, campo));

export function detalharAjustes(pai: Registro) {
  const credito = pai.reg === 'M100' || pai.reg === 'M500';
  const reducao = dinheiro(pai, 'VL_AJUS_REDUC');
  const acrescimo = dinheiro(pai, 'VL_AJUS_ACRES');
  const bruto = dinheiro(pai, credito ? 'VL_CRED' : 'VL_CONT_APUR');
  return { credito, reducao, acrescimo, bruto, ajustado: bruto - reducao + acrescimo };
}

export function prepararAjuste(e: Escrituracao, pai: Registro, campos: Record<string, string> | null, existente?: Registro) {
  const reg = registroDoAjuste(pai);
  if (!reg || !listar(e, pai.reg).includes(pai)) throw new Error('A linha selecionada mudou. Abra novamente o lançamento.');
  if ((campos === null && !existente) || (existente &&
      (!filhosDe(pai, reg).includes(existente) || existente.origemInclusao !== 'manual'))) {
    throw new Error('Somente ajustes manuais vinculados a esta linha podem ser editados ou excluídos.');
  }
  if (existente?.filhos.length) throw new Error('O ajuste tem registros de detalhamento vinculados.');
  const dados: Record<string, string> = {};
  if (campos) for (const campo of ['IND_AJ', 'VL_AJ', 'COD_AJ', 'NUM_DOC', 'DESCR_AJ', 'DT_REF']) {
    const resultado = normalizarCampo(reg, campo, campos[campo] ?? '');
    if ('erro' in resultado) throw new Error(resultado.erro);
    dados[campo] = resultado.valor;
  }
  if (campos && !codigosAjusteBlocoM(e.periodo).some(({ codigo }) => codigo === dados.COD_AJ)) {
    throw new Error('Selecione um código da Tabela 4.3.8 válido para o período.');
  }
  const valor = campos ? centavos(dados.VL_AJ) : 0;
  if (campos && (!Number.isSafeInteger(valor) || valor <= 0)) throw new Error('Informe um valor positivo com até duas casas decimais.');
  const anterior = detalharAjustes(pai);
  const filhos = filhosDe(pai, reg);
  const soma = (indicador: string) => filhos.filter((r) => get(r, 'IND_AJ') === indicador).reduce((n, r) => n + dinheiro(r, 'VL_AJ'), 0);
  if (soma('0') !== anterior.reducao || soma('1') !== anterior.acrescimo) {
    throw new Error('Os ajustes já escriturados não conferem com o total desta linha. Confira o detalhamento antes de alterar os ajustes.');
  }
  const valorAnterior = existente ? dinheiro(existente, 'VL_AJ') : 0;
  const indicadorAnterior = existente ? get(existente, 'IND_AJ') : '';
  const reducao = anterior.reducao - (indicadorAnterior === '0' ? valorAnterior : 0) + (dados.IND_AJ === '0' ? valor : 0);
  const acrescimo = anterior.acrescimo - (indicadorAnterior === '1' ? valorAnterior : 0) + (dados.IND_AJ === '1' ? valor : 0);
  return { reg, dados, valor, anterior, reducao, acrescimo, ajustado: anterior.bruto - reducao + acrescimo };
}

export function gravarAjuste(e: Escrituracao, pai: Registro, campos: Record<string, string> | null, existente?: Registro) {
  const proposta = prepararAjuste(e, pai, campos, existente);
  executar(campos === null ? 'Excluir ajuste da apuração' : existente ? 'Editar ajuste da apuração' : 'Lançar ajuste da apuração', () => {
    if (campos === null) remover(e, existente!);
    else if (existente) {
      for (const [campo, valor] of Object.entries(proposta.dados)) alterar(e, existente, campo, valor);
    } else {
      const ajuste = novoRegistro(proposta.reg, proposta.dados);
      ajuste.origemInclusao = 'manual';
      inserir(e, pai, ajuste);
    }
    alterar(e, pai, 'VL_AJUS_REDUC', fmtCentavos(proposta.reducao));
    alterar(e, pai, 'VL_AJUS_ACRES', fmtCentavos(proposta.acrescimo));
  });
}
