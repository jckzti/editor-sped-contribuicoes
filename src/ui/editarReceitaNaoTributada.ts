import { extrairFontes } from '../core/apuracao/fontes';
import { COFINS, PIS } from '../core/apuracao/tributos';
import { centavos, deEscala, paraEscala } from '../core/dec';
import { filhosDe, get, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { normalizarCampo } from '../core/edicao';
import { alterar, inserir, registrarAcao, remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { normalizarNumero } from '../core/util';
import catalogo from './naturezasReceita.json';

const naturezas: Readonly<Record<string, Readonly<Record<string, string>>>> = catalogo.descricoes;

export function prepararDetalheReceita(e: Escrituracao, pai: Registro, detalhe: Registro | undefined, natureza: string, entrada: string,
  conta = detalhe ? get(detalhe, 'COD_CTA') : '', complemento = detalhe ? get(detalhe, 'DESC_COMPL') : '') {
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
  conta = normalizar(tipoFilho, 'COD_CTA', conta);
  complemento = normalizar(tipoFilho, 'DESC_COMPL', complemento);
  if ((!detalhe || natureza !== get(detalhe, 'NAT_REC').trim() || conta !== get(detalhe, 'COD_CTA') || complemento !== get(detalhe, 'DESC_COMPL')) && filhos.some((f) => f !== detalhe &&
      get(f, 'NAT_REC').trim() === natureza && get(f, 'COD_CTA') === conta && get(f, 'DESC_COMPL') === complemento)) {
    throw new Error('Já existe um detalhamento com essa natureza, conta e descrição. Edite a linha existente.');
  }
  return { tipoFilho, conta, complemento, valor: deEscala(valor, 2), total: deEscala(total, 2) };
}

export function gravarDetalheReceita(e: Escrituracao, pai: Registro, detalhe: Registro | undefined, natureza: string, entrada: string,
  conta = detalhe ? get(detalhe, 'COD_CTA') : '', complemento = detalhe ? get(detalhe, 'DESC_COMPL') : '') {
  const proposta = prepararDetalheReceita(e, pai, detalhe, natureza, entrada, conta, complemento);
  executar(detalhe ? 'Editar natureza da receita' : 'Incluir natureza da receita', () => {
    const novo = novoRegistro(proposta.tipoFilho, {
      NAT_REC: natureza, VL_REC: proposta.valor, COD_CTA: proposta.conta, DESC_COMPL: proposta.complemento,
    });
    novo.origemInclusao = 'manual';
    const posicao = detalhe ? pai.filhos.indexOf(detalhe) : undefined;
    if (detalhe) remover(e, detalhe);
    inserir(e, pai, novo, posicao);
    alterar(e, pai, 'VL_TOT_REC', proposta.total);
    marcarCst(e, pai.reg, get(pai, cstReceita(pai.reg)));
  });
}

export const cstReceita = (reg: string) => reg === 'M400' ? 'CST_PIS' : 'CST_COFINS';
const filhoReceita = (reg: string) => reg === 'M400' ? 'M410' : 'M810';

function marcarCst(e: Escrituracao, reg: string, cst: string) {
  const chave = reg + ':' + cst;
  const antes = e.receitasNtManuais;
  if (antes?.includes(chave)) return;
  const depois = [...(antes ?? []), chave];
  registrarAcao(e, () => { e.receitasNtManuais = depois; }, () => { e.receitasNtManuais = antes; });
}

function normalizar(reg: string, campo: string, entrada: string) {
  const n = normalizarCampo(reg, campo, entrada);
  if ('erro' in n) throw new Error(n.erro);
  return n.valor;
}

export function prepararPrincipal(e: Escrituracao, reg: 'M400' | 'M800', pai: Registro | undefined,
  cst: string, valor: string, conta: string, descricao: string) {
  if (pai && !listar(e, reg).includes(pai)) throw new Error('O registro principal mudou.');
  const campo = cstReceita(reg);
  const anterior = pai ? get(pai, campo) : '';
  if (!['04', '05', '06', '07', '08', '09'].includes(cst) && (!pai || cst !== anterior)) {
    throw new Error('Escolha um CST de receita não tributada.');
  }
  if (pai && anterior !== cst && filhosDe(pai, filhoReceita(reg)).some((f) => !Object.hasOwn(naturezas[cst] ?? {}, get(f, 'NAT_REC')))) {
    throw new Error('O novo CST é incompatível com uma natureza vinculada.');
  }
  const campos = {
    [campo]: cst, VL_TOT_REC: normalizar(reg, 'VL_TOT_REC', valor),
    COD_CTA: normalizar(reg, 'COD_CTA', conta), DESC_COMPL: normalizar(reg, 'DESC_COMPL', descricao),
  };
  const centavos = paraEscala(campos.VL_TOT_REC, 2);
  if (centavos <= 0n || centavos > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Informe um valor de receita válido e maior que zero.');
  if ((!pai || cst !== anterior || campos.COD_CTA !== get(pai, 'COD_CTA')) && listar(e, reg).some((r) =>
    r !== pai && get(r, campo) === cst && get(r, 'COD_CTA') === campos.COD_CTA)) {
    throw new Error('Já existe um registro principal com esse CST e conta.');
  }
  return campos;
}

export function gravarPrincipal(e: Escrituracao, reg: 'M400' | 'M800', pai: Registro | undefined,
  cst: string, valor: string, conta: string, descricao: string) {
  const campos = prepararPrincipal(e, reg, pai, cst, valor, conta, descricao);
  executar(pai ? 'Editar receita bruta' : 'Incluir receita bruta', () => {
    if (pai) {
      marcarCst(e, reg, get(pai, cstReceita(reg)));
      for (const [campo, v] of Object.entries(campos)) alterar(e, pai, campo, v);
    } else {
      let bloco = listar(e, 'M001')[0];
      if (!bloco) {
        bloco = novoRegistro('M001', { IND_MOV: '0' });
        inserir(e, e.raiz, bloco);
      }
      if (!listar(e, 'M990').length) inserir(e, e.raiz, novoRegistro('M990'));
      inserir(e, bloco, novoRegistro(reg, campos));
    }
    marcarCst(e, reg, cst);
  });
}

export function prepararAtualizacaoReceitas(e: Escrituracao, reg: 'M400' | 'M800') {
  const tributo = reg === 'M400' ? PIS : COFINS;
  const receitas = new Map<string, number>();
  for (const op of extrairFontes(e, tributo, {}).receitas) {
    if (!['04', '05', '06', '07', '08', '09'].includes(op.cst) || (op.cst === '05' && op.aliq !== 0n)) continue;
    if (op.doc && ['A100', 'C100'].includes(op.doc.reg) && get(op.doc, 'IND_OPER') !== '1') continue;
    if (op.origem === 'F100' && !['1', '2'].includes(get(op.reg, 'IND_OPER'))) continue;
    receitas.set(op.cst, (receitas.get(op.cst) ?? 0) + op.receita);
  }
  const pais = new Map<string, Registro[]>();
  for (const pai of listar(e, reg)) {
    const cst = get(pai, cstReceita(reg));
    pais.set(cst, [...(pais.get(cst) ?? []), pai]);
  }
  return [...new Set([...pais.keys(), ...receitas.keys()])].sort().map((cst) => {
    const registros = pais.get(cst) ?? [];
    const pai = registros.length === 1 ? registros[0] : undefined;
    const atual = registros.reduce((soma, r) => soma + centavos(get(r, 'VL_TOT_REC')), 0);
    const novo = receitas.get(cst);
    const pendencia = registros.length > 1 ? 'Mais de um registro para o CST.' : !pai ? 'Cadastre o registro principal para este CST.'
      : novo === undefined ? 'Nenhuma receita identificada nos documentos para este CST.'
      : !Number.isSafeInteger(novo) || novo <= 0 ? 'Total dos documentos inválido para atualização.' : '';
    const totalNaturezas = pai ? filhosDe(pai, filhoReceita(reg)).reduce((soma, r) => soma + centavos(get(r, 'VL_REC')), 0) : undefined;
    return { cst, pai, atual, novo, pendencia, totalNaturezas };
  });
}

export function gravarAtualizacaoReceitas(e: Escrituracao, reg: 'M400' | 'M800', previa: ReturnType<typeof prepararAtualizacaoReceitas>) {
  const atual = prepararAtualizacaoReceitas(e, reg);
  if (atual.length !== previa.length || atual.some((l, i) => {
    const p = previa[i];
    return l.pai !== p.pai || l.cst !== p.cst || l.atual !== p.atual || l.novo !== p.novo
      || l.pendencia !== p.pendencia || l.totalNaturezas !== p.totalNaturezas;
  })) throw new Error('Os dados mudaram. Abra novamente a atualização e confira os valores.');
  return executar('Atualizar receita bruta por CST', () => {
    let alterados = 0;
    for (const { pai, atual: antes, novo, cst, pendencia } of atual) {
      if (!pai || pendencia || novo === undefined || antes === novo) continue;
      alterar(e, pai, 'VL_TOT_REC', deEscala(BigInt(novo), 2));
      marcarCst(e, reg, cst);
      alterados++;
    }
    return alterados;
  });
}

export function totalAposExclusao(pai: Registro, detalhe: Registro) {
  const total = filhosDe(pai, filhoReceita(pai.reg)).reduce((s, f) => f === detalhe ? s : s + paraEscala(get(f, 'VL_REC'), 2), 0n);
  if (total < 0n || total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Confira o total do CST antes de gravar.');
  return deEscala(total, 2);
}

export function excluirReceita(e: Escrituracao, pai: Registro, detalhe?: Registro) {
  if (!listar(e, pai.reg).includes(pai) || (detalhe && !filhosDe(pai, filhoReceita(pai.reg)).includes(detalhe))) {
    throw new Error('O registro mudou. Abra novamente a exclusão.');
  }
  const total = detalhe ? totalAposExclusao(pai, detalhe) : '';
  executar(detalhe ? 'Excluir natureza da receita' : 'Excluir receita bruta', () => {
    marcarCst(e, pai.reg, get(pai, cstReceita(pai.reg)));
    if (detalhe) alterar(e, pai, 'VL_TOT_REC', total);
    remover(e, detalhe ?? pai);
  });
}
