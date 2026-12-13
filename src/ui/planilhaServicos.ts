import { indices } from '../core/cadastros';
import { cstCredito, cstReceita } from '../core/construir';
import { centavos, fmtCentavos } from '../core/dec';
import { aplicarPlano } from '../core/edicao';
import { estabNoBloco } from '../core/importar';
import { coluna } from '../core/linhas';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar } from '../core/operacao';
import { periodoIso } from '../core/util';
import {
  ACOES_PLANILHA, camposProcessosNumerados, mapasProcessosNaLinha, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia, type PendenciaCadastroPlanilha, type TratamentoPendencia,
} from './planilhaPropria';

const COMPLEMENTOS = ['A110', 'A111', 'A120'] as const;
export const FOLHAS_SERVICOS = ['Principal', ...COMPLEMENTOS] as const;
export type TipoFolhaServico = typeof FOLHAS_SERVICOS[number];
export type FolhaServico = { tipo: TipoFolhaServico; nome: string; folha: Folha; mapa: string[] };
type Campos = Record<string, string>;
type Filho = 'A110' | 'A111' | 'A120' | 'A170';
type Mudanca = { reg: Filho; existente?: Registro; campos: Campos };
type Grupo = {
  e: Escrituracao; cnpj: string; nota?: Registro; cabecalho: Campos;
  mudancas: Mudanca[]; linhas: LinhaPrevia[]; filhos: Map<string, Registro[]>; recebidos: Set<string>;
  conflito?: string;
};

const IDENTIDADE = ['IND_OPER', 'IND_EMIT', 'SER', 'SUB', 'NUM_DOC', 'COD_PART'];
const CANCELADA = new Set([...IDENTIDADE, 'COD_SIT']);
const TOTAIS = ['VL_BC_PIS', 'VL_PIS', 'VL_BC_COFINS', 'VL_COFINS'];
const CADASTRO = { '0150': 'COD_PART', '0200': 'COD_ITEM', '0500': 'COD_CTA' } as const;
const semZeros = (v: string) => v.replace(/^0+(?=\d)/, '');
const campoIdentificador = (campo: string, v: string) => campo === 'NUM_DOC' && /^\d+$/.test(v) ? semZeros(v) : v;
const identidade = (campos: Campos) => JSON.stringify(IDENTIDADE.map((campo) => campoIdentificador(campo, campos[campo] ?? '')));
const identidadeCompleta = (campos: Campos) => !!(campos.IND_OPER && campos.IND_EMIT && campos.NUM_DOC);
const normalizarTitulo = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const camposNota = ['CHV_NFSE', ...IDENTIDADE];
const identificadores = [
  { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
];

export function camposPlanilhaServico(tipo: TipoFolhaServico, colunas = 0) {
  const registros = tipo === 'Principal' ? ['A100', 'A170', ...COMPLEMENTOS] : ['A100', tipo];
  return [...identificadores, ...registros.flatMap((reg) => leiaute.registros[reg].campos.slice(1)
    .filter(({ nome }) => tipo === 'Principal' || reg !== 'A100' || camposNota.includes(nome))
    .map(({ nome }) => ({
      id: reg + '.' + nome,
      nome: reg + ' · ' + (coluna('servico', reg + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
    }))),
    ...(tipo === 'Principal' ? camposProcessosNumerados('A111', colunas, 1) : []),
    ...(tipo === 'A120' || tipo === 'Principal' ? [{ id: 'sequencial', nome: 'Sequencial A120 na nota' }] : []),
  ];
}

export function sugerirMapaServico(titulos: string[], atual: string[], tipo: TipoFolhaServico) {
  const apelidos: Record<string, string[]> = {
    ...Object.fromEntries(camposProcessosNumerados('A111', titulos.length).map(({ id, apelidos }) => [id, apelidos])),
    cnpj: ['CNPJ', 'Estabelecimento', 'CNPJ Estab'], periodo: ['Competência', 'Período', 'Data Ini'],
    'A100.CHV_NFSE': ['Chave NFS-e', 'Chave de acesso', 'Código de verificação'],
    'A100.NUM_DOC': ['Número da nota', 'Número NFS-e'], 'A100.COD_PART': ['Código do participante'],
    'A170.NUM_ITEM': ['Nº da linha', 'Número do item', 'Sequencial do item'],
    'A170.COD_ITEM': ['Produto', 'Código do serviço', 'Código do item'], sequencial: ['Sequencial', 'Ordem A120', 'A120.SEQUENCIAL'],
  };
  return sugerirMapaPorCampos(titulos, atual, camposPlanilhaServico(tipo, titulos.length), apelidos, { A100: 'c', A170: 'i' });
}

export function sugerirMapaPorCampos(titulos: string[], atual: string[], campos: { id: string; nome: string }[],
  apelidos: Record<string, string[]>, prefixos: Record<string, string>,
) {
  const alternativas = new Map<string, Set<string>>();
  const adicionar = (chave: string, id: string) => {
    const normal = normalizarTitulo(chave);
    const ids = alternativas.get(normal) ?? new Set();
    ids.add(id);
    alternativas.set(normal, ids);
  };
  for (const { id, nome } of campos) {
    for (const titulo of [id, nome, ...apelidos[id] ?? []]) adicionar(titulo, id);
    const [reg, campo] = id.split('.');
    if (!campo) continue;
    const prefixo = prefixos[reg] ?? reg;
    for (const variante of [campo, campo.replace(/^COD_/, '')]) {
      for (const titulo of [variante, prefixo + '_' + variante, reg + '_' + variante]) adicionar(titulo, id);
    }
  }
  const ocupados = new Set(atual.filter(Boolean));
  const sugestoes = titulos.map((titulo, i) => {
    if (atual[i]) return '';
    const ids = alternativas.get(normalizarTitulo(titulo)) ??
      alternativas.get(normalizarTitulo(/\[([^\]]+)\]$/.exec(titulo)?.[1] ?? titulo));
    const id = ids?.size === 1 ? [...ids][0] : '';
    return ocupados.has(id) ? '' : id;
  });
  return sugestoes.map((id, i) => atual[i] || (sugestoes.indexOf(id) === sugestoes.lastIndexOf(id) ? id : ''));
}

// A chave de unicidade do A100 no leiaute fiscal também se aplica quando a planilha informa CHV_NFSE.
function chaveFiscal(ler: (campo: string) => string) {
  return JSON.stringify([ler('IND_OPER'), ler('IND_EMIT'), ler('COD_SIT'), ler('SER'),
    campoIdentificador('NUM_DOC', ler('NUM_DOC')), ler('IND_EMIT') === '1' ? ler('COD_PART') : '']);
}

function chaveFilho(reg: Filho, ler: (campo: string) => string, sequencial: number) {
  switch (reg) {
    case 'A170': return semZeros(ler('NUM_ITEM'));
    case 'A110': return ler('COD_INF');
    case 'A111': return JSON.stringify([ler('NUM_PROC'), ler('IND_PROC')]);
    case 'A120': return String(sequencial);
  }
}

function indexar<K, V>(mapa: Map<K, V[]>, chave: K, valor: V) {
  const lista = mapa.get(chave);
  if (lista) lista.push(valor);
  else mapa.set(chave, [valor]);
}

function validarItem(cabecalho: Campos, item: Campos) {
  const prestado = cabecalho.IND_OPER === '1';
  if (prestado && (item.NAT_BC_CRED || item.IND_ORIG_CRED)) throw new Error('Natureza e origem do crédito só se aplicam a serviço contratado.');
  for (const cst of [item.CST_PIS, item.CST_COFINS]) {
    if (cstCredito(cst) && (prestado || !item.NAT_BC_CRED)) throw new Error('CST de crédito exige serviço contratado e natureza da base de crédito.');
    if (cstReceita(cst) && !prestado) throw new Error('CST de receita exige serviço prestado.');
  }
}

export function prepararPlanilhaServicos(folhas: FolhaServico[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}) {
  const linhas: LinhaPrevia[] = [];
  const destinos = new Map<string, Escrituracao[]>();
  const porChave = new Map<string, Registro[]>();
  const porNumero = new Map<string, Registro[]>();
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  const processos = new Map<Escrituracao, { judicial: Set<string>; administrativo: Set<string> }>();
  const notasPorChaveFiscal = new Map<string, Registro[]>();
  const a0450 = new Map<Escrituracao, Set<string>>();
  const grupos = new Map<string | Registro, Grupo>();
  for (const e of abertas) {
    processos.set(e, {
      judicial: new Set(listar(e, '1010').map((r) => get(r, 'NUM_PROC'))),
      administrativo: new Set(listar(e, '1020').map((r) => get(r, 'NUM_PROC'))),
    });
    a0450.set(e, new Set(listar(e, '0450').map((r) => get(r, 'COD_INF'))));
    for (const cnpj of indices(e).estabs.keys()) indexar(destinos, cnpj + '|' + periodoIso(e.periodo), e);
    for (const estab of listar(e, 'A010')) {
      const prefixo = JSON.stringify([e.id, get(estab, 'CNPJ')]);
      for (const nota of filhosDe(estab, 'A100')) {
        const ler = (c: string) => get(nota, c).trim();
        if (ler('CHV_NFSE')) indexar(porChave, prefixo + ler('CHV_NFSE'), nota);
        indexar(notasPorChaveFiscal, prefixo + chaveFiscal(ler), nota);
        indexar(porNumero, prefixo + identidade(Object.fromEntries(IDENTIDADE.map((c) => [c, ler(c)]))), nota);
      }
    }
  }
  const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });
  const novosPorNumero = new Map<string, Grupo[]>();
  const notasNaLinha = new Map<Folha['linhas'][number], Grupo>();
  const registros = folhas.flatMap((fonte) => {
    const principal = { ...fonte, complementoNaLinha: false };
    if (fonte.tipo !== 'Principal') return [principal];
    return [principal, ...COMPLEMENTOS.flatMap((tipo) => (tipo === 'A111'
      ? mapasProcessosNaLinha(fonte.mapa, tipo) : [fonte.mapa]).flatMap((mapaPar) => {
      const colunas = mapaPar.flatMap((campo, i) => campo.startsWith(tipo + '.') || (tipo === 'A120' && campo === 'sequencial') ? [i] : []);
      if (!colunas.length) return [];
      const linhas = fonte.folha.linhas.filter((linha) => colunas.some((i) => semPrefixo(linha.campos[i] ?? '')));
      const mapa = mapaPar.map((campo) => campo === 'cnpj' || campo === 'periodo' || campo.startsWith(tipo + '.') ||
        (tipo === 'A120' && campo === 'sequencial') ? campo : '');
      return [{ ...fonte, tipo, complementoNaLinha: true, folha: { ...fonte.folha, linhas }, mapa }];
    }))];
  });

  let linhaInterna = 1;
  for (const { tipo, nome, folha, mapa, complementoNaLinha } of registros.sort((a, b) => FOLHAS_SERVICOS.indexOf(a.tipo) - FOLHAS_SERVICOS.indexOf(b.tipo))) {
    const ids = mapa.filter(Boolean);
    const permitidos = new Set(camposPlanilhaServico(tipo, folha.titulos.length).map((c) => c.id));
    const posicoes = new Map(mapa.map((id, i) => [id, i]));
    if (new Set(ids).size !== ids.length || ids.some((id) => !permitidos.has(id))) throw new Error('Mapeamento inválido na folha ' + nome + '.');
    if (!posicoes.has('cnpj') || !posicoes.has('periodo')) throw new Error('Mapeie o CNPJ do estabelecimento e o período na folha ' + nome + '.');
    for (const origem of folha.linhas) {
      const ler = (id: string) => origem.campos[posicoes.get(id) ?? -1] ?? '';
      const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
      if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) {
        throw new Error(`Arquivo rejeitado. O CNPJ-raiz da folha ${nome}, linha ${origem.linha}, não corresponde à empresa em aberto.`);
      }
      const periodo = formatoPlanilha('periodo', origem.datas.get(posicoes.get('periodo') ?? -1) ?? ler('periodo'));
      const id = ++linhaInterna;
      const acao = acoes[id] ?? (normalizarTitulo(ler('acao')) || 'automatico') as Acao;
      const tratamento = tratamentos[id];
      const linha: LinhaPrevia = {
        cnpj, periodo, acao, linha: id, linhaExcel: origem.linha, folha: nome,
        nota: ler('A100.NUM_DOC') || ler('A100.CHV_NFSE'), chaveAcesso: semPrefixo(ler('A100.CHV_NFSE')),
        item: ler('A170.NUM_ITEM') || ler('sequencial'), registro: tipo === 'Principal' ? 'A170' : tipo,
        resultado: 'Sem alterações', detalhe: '',
      };
      linhas.push(linha);
      const notaDaLinha = complementoNaLinha ? notasNaLinha.get(origem) : undefined;
      try {
        if (complementoNaLinha && !notaDaLinha) throw new Error('Corrija os dados do A100 e do A170 desta linha antes de importar o complemento.');
        if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Ação inválida. Escolha Automático, Alterar ou Incluir.');
        const candidatos = destinos.get(cnpj + '|' + periodo) ?? [];
        if (candidatos.length !== 1) throw new Error(candidatos.length ? 'Mais de uma escrituração corresponde ao estabelecimento e período.' : 'Estabelecimento e período não estão em aberto.');
        const [e] = candidatos;
        const cad = indices(e).estabs.get(cnpj)!;
        const codSit = formatoPlanilha('A100.COD_SIT', ler('A100.COD_SIT'));
        const cab = lerCampos(origem, mapa, 'A100', codSit === '02' ? CANCELADA : undefined);
        const chaveDigitada = linha.chaveAcesso;
        if (chaveDigitada && origem.numeros.has(posicoes.get('A100.CHV_NFSE') ?? -1)) throw new Error('Informe a chave ou código da NFS-e como texto no Excel.');
        const codPart = tratamento?.codigos?.['0150'];
        if (codPart) cab.COD_PART = codPart;
        if (cab.COD_PART && !cad.part.has(cab.COD_PART)) {
          const correspondentes = [...cad.part.keys()].filter((c) => c.replace(/[.\/:\s_-]/g, '') === cab.COD_PART.replace(/[.\/:\s_-]/g, ''));
          if (correspondentes.length > 1) throw new Error('Código de participante ambíguo. Informe o código exato.');
          cab.COD_PART = correspondentes[0] ?? cab.COD_PART;
        }
        if (!notaDaLinha && !chaveDigitada && !identidadeCompleta(cab)) throw new Error('Informe a chave da NFS-e ou operação, emitente e número. Informe também série, subsérie e participante quando houver.');
        const prefixo = JSON.stringify([e.id, cnpj]);
        const numero = prefixo + identidade(cab);
        const chave = prefixo + chaveDigitada;
        const achadas = chaveDigitada ? porChave.get(chave) ?? [] : porNumero.get(numero) ?? [];
        if (achadas.length > 1) throw new Error('Mais de uma nota corresponde à identificação informada.');
        const nota = notaDaLinha?.nota ?? achadas[0];
        if (!nota && chaveDigitada && identidadeCompleta(cab) && porNumero.has(numero)) throw new Error('Já existe uma nota com esta identificação. Confira a chave da NFS-e.');
        const idGrupo = nota ?? (chaveDigitada ? 'chave:' + chave : 'numero:' + numero);
        const anteriores = !nota && !chaveDigitada ? novosPorNumero.get(numero) ?? [] : [];
        if (anteriores.length > 1) throw new Error('Mais de uma nota da planilha tem essa identificação. Informe a chave da NFS-e.');
        const anterior = (tipo !== 'Principal' || !chaveDigitada) ? anteriores[0] : undefined;
        let grupo = notaDaLinha ?? grupos.get(idGrupo) ?? anterior;
        if (!grupo) {
          if (tipo !== 'Principal') {
            if (!nota) throw new Error('Nota de serviço não localizada na escrituração ou na folha principal.');
          }
          grupo = { e, cnpj, nota, cabecalho: {}, mudancas: [], linhas: [], filhos: new Map(), recebidos: new Set() };
          if (nota) for (const reg of ['A110', 'A111', 'A120', 'A170'] as const) {
            filhosDe(nota, reg).forEach((filho, i) => indexar(grupo!.filhos, reg + chaveFilho(reg, (c) => get(filho, c), i + 1), filho));
          }
          grupos.set(idGrupo, grupo);
          if (!nota && identidadeCompleta(cab)) indexar(novosPorNumero, numero, grupo);
        }
        grupo.linhas.push(linha);
        if (nota) {
          linha.nota = get(nota, 'NUM_DOC');
          linha.chaveAcesso = get(nota, 'CHV_NFSE');
          for (const campo of IDENTIDADE) {
            if (cab[campo] && campoIdentificador(campo, cab[campo]) !== campoIdentificador(campo, get(nota, campo))) {
              throw new Error('O campo ' + campo + ' diverge da nota localizada.');
            }
            delete cab[campo];
          }
        }
        if (notaDaLinha && !nota) {
          linha.nota = grupo.cabecalho.NUM_DOC ?? '';
          linha.chaveAcesso = grupo.cabecalho.CHV_NFSE ?? '';
        }
        const efetivo = (campo: string) => cab[campo] ?? grupo.cabecalho[campo] ?? (nota ? get(nota, campo) : '');
        const situacao = efetivo('COD_SIT');
        if (!['00', '02'].includes(situacao)) throw new Error('Informe a situação 00 (regular) ou 02 (cancelada) para a nota de serviço.');
        if (situacao === '02' && (tipo !== 'Principal' || nota?.filhos.length || (nota && get(nota, 'COD_SIT') !== '02'))) {
          grupo.conflito = 'A nota cancelada só pode ser escriturada sem filhos.';
          throw new Error(grupo.conflito);
        }
        if (nota && get(nota, 'COD_SIT') === '02' && situacao !== '02') throw new Error('A nota existente está cancelada.');
        const cancelar = situacao === '02';
        if (cancelar) {
          delete cab.CHV_NFSE;
          linha.registro = 'A100';
          linha.item = '';
          if (acao === 'alterar' && !nota) throw new Error('Nota cancelada não localizada para alteração.');
          if (acao === 'incluir' && nota) throw new Error('A nota cancelada já existe.');
        }
        const reg: Filho = tipo === 'Principal' ? 'A170' : tipo;
        const dados = cancelar ? {} : lerCampos(origem, mapa, reg);
        if (reg === 'A170' && tratamento?.codigos?.['0200']) dados.COD_ITEM = tratamento.codigos['0200'];
        if (reg === 'A170' && tratamento?.codigos?.['0500']) dados.COD_CTA = tratamento.codigos['0500'];
        if (dados.COD_ITEM && !cad.item.has(dados.COD_ITEM)) {
          const correspondentes = [...cad.item.keys()].filter((c) => c.replace(/[.\/:\s_-]/g, '') === dados.COD_ITEM.replace(/[.\/:\s_-]/g, ''));
          if (correspondentes.length > 1) throw new Error('Código de item ambíguo. Informe o código exato.');
          dados.COD_ITEM = correspondentes[0] ?? dados.COD_ITEM;
        }
        if (dados.NUM_ITEM) dados.NUM_ITEM = semZeros(dados.NUM_ITEM);
        const sequencial = Number(formatoPlanilha('sequencial', ler('sequencial')));
        const chaveItem = reg + chaveFilho(reg, (c) => dados[c] ?? '', sequencial);
        const filhos = grupo.filhos.get(chaveItem) ?? [];
        if (!cancelar && filhos.length > 1) throw new Error('Mais de um registro filho corresponde à identificação informada.');
        const filho = cancelar ? undefined : filhos[0];
        if (!cancelar) {
          if (reg === 'A170' && !/^[1-9]\d*$/.test(dados.NUM_ITEM ?? '')) throw new Error('Informe um número sequencial de item maior que zero.');
          if (reg === 'A120' && (!Number.isSafeInteger(sequencial) || sequencial < 1)) throw new Error('Informe o sequencial do A120 na nota.');
          if (reg === 'A110' && !a0450.get(e)?.has(dados.COD_INF)) throw new Error('Cadastre o código da informação complementar (0450) nesta escrituração.');
          if (reg === 'A111') {
            const referencias = processos.get(e)!;
            const temProcesso = dados.IND_PROC === '1' ? referencias.judicial.has(dados.NUM_PROC)
              : dados.IND_PROC === '3' ? referencias.administrativo.has(dados.NUM_PROC)
              : referencias.judicial.has(dados.NUM_PROC) || referencias.administrativo.has(dados.NUM_PROC);
            if (!temProcesso) throw new Error('Informe o processo correspondente no registro 1010 ou 1020 desta escrituração.');
          }
          if (acao === 'alterar' && !filho) throw new Error('Registro filho não localizado para alteração.');
          if (acao === 'incluir' && filho) throw new Error('O registro filho já existe.');
          if (grupo.recebidos.has(chaveItem)) throw new Error('Registro filho repetido na planilha.');
          if (reg === 'A170' && !filho && !dados.COD_ITEM) linha.naoIgnoravel = true;
        }
        const cadastros: PendenciaCadastroPlanilha[] = [];
        const participante = efetivo('COD_PART');
        if ((!cancelar && efetivo('IND_OPER') === '0' && !participante) || (participante && !cad.part.has(participante))) {
          cadastros.push({ registro: '0150', codigo: participante });
          linha.naoIgnoravel ||= !participante;
        }
        if (reg === 'A170' && !cancelar) {
          const codigo = dados.COD_ITEM ?? (filho ? get(filho, 'COD_ITEM') : '');
          if (!codigo || !cad.item.has(codigo)) cadastros.push({ registro: '0200', codigo: codigo });
          if (dados.COD_CTA && !indices(e).contas.has(dados.COD_CTA)) cadastros.push({ registro: '0500', codigo: dados.COD_CTA });
        }
        linha.cadastros = notaDaLinha ? [] : cadastros;
        if (!notaDaLinha && cadastros.length && (linha.naoIgnoravel || tratamento?.acao !== 'ignorar')) {
          throw new Error('Confira os cadastros indicados para esta linha.');
        }
        if (!cancelar) {
          if (!filho) exigirCampos(reg, dados);
          if (reg === 'A170') {
            const campos = Object.fromEntries(leiaute.registros.A170.campos.slice(1).map(({ nome }) => [nome, dados[nome] ?? (filho ? get(filho, nome) : '')]));
            validarItem({ IND_OPER: efetivo('IND_OPER') }, campos);
          }
          if (reg === 'A120' && !filho) {
            const existentes = nota ? filhosDe(nota, 'A120').length : 0;
            const novas = grupo.mudancas.filter((m) => m.reg === 'A120' && !m.existente).length;
            if (sequencial !== existentes + novas + 1) throw new Error('Para incluir um A120, use o próximo sequencial da nota e mantenha as inclusões em ordem crescente.');
          }
          grupo.recebidos.add(chaveItem);
        }
        for (const [campo, valor] of Object.entries(cab)) {
          if (grupo.cabecalho[campo] !== undefined && grupo.cabecalho[campo] !== valor) {
            grupo.conflito = 'As linhas da mesma nota divergem no campo A100.' + campo + '.';
            throw new Error(grupo.conflito);
          }
        }
        Object.assign(grupo.cabecalho, cab);
        const mudancas = filho ? Object.fromEntries(Object.entries(dados).filter(([c, v]) => c !== 'NUM_ITEM' && mudouCampo(filho, c, v))) : dados;
        if (!cancelar && (!filho || Object.keys(mudancas).length)) grupo.mudancas.push({ reg, existente: filho, campos: mudancas });
        const mudouNota = nota && Object.entries(cab).some(([c, v]) => mudouCampo(nota, c, v));
        linha.resultado = cancelar ? (nota || grupo.linhas.some((l) => l.resultado === 'Incluir nota sem itens') ? 'Sem alterações' : 'Incluir nota sem itens') :
          reg === 'A170' ? (filho ? (mudouNota || Object.keys(mudancas).length ? 'Alterar item' : 'Sem alterações') : nota ? 'Incluir item' : 'Incluir nota e item') :
          filho ? (Object.keys(mudancas).length ? 'Alterar complemento' : 'Sem alterações') : 'Incluir complemento';
        linha.dados = [...Object.entries(cab).map(([c, v]) => 'A100.' + c + '=' + v), ...Object.entries(dados).map(([c, v]) => reg + '.' + c + '=' + v)].join(' · ');
        if (tipo === 'Principal') notasNaLinha.set(origem, grupo);
        linha.detalhe = cancelar ? 'A100 cancelado sem registros filhos.' : linha.registro + ' · ' + (linha.resultado === 'Sem alterações' ? 'Campos informados já conferem.' : 'Registro apto.');
      } catch (e) {
        pendencia(linha, (e as Error).message);
        if (notaDaLinha) notaDaLinha.conflito ??= 'Corrija os complementos informados na folha Principal antes de importar a nota.';
      }
    }
  }
  for (const duplicadas of novosPorNumero.values()) {
    if (duplicadas.length > 1) for (const grupo of duplicadas) grupo.conflito = 'Duas notas da planilha têm a mesma identificação.';
  }
  const novasPorChaveFiscal = new Map<string, Grupo[]>();
  for (const grupo of grupos.values()) {
    if (grupo.nota || !grupo.linhas.some((l) => !l.erro && l.resultado !== 'Sem alterações')) continue;
    const chave = JSON.stringify([grupo.e.id, grupo.cnpj]) + chaveFiscal((c) => grupo.cabecalho[c] ?? '');
    if (notasPorChaveFiscal.has(chave)) grupo.conflito = 'Já existe um A100 com a mesma chave fiscal nesta escrituração.';
    indexar(novasPorChaveFiscal, chave, grupo);
  }
  for (const duplicadas of novasPorChaveFiscal.values()) {
    if (duplicadas.length > 1) for (const grupo of duplicadas) grupo.conflito = 'Duas notas da planilha têm a mesma chave fiscal do A100.';
  }
  const aptos: Grupo[] = [];
  for (const grupo of grupos.values()) {
    const { nota, cabecalho, mudancas } = grupo;
    try {
      if (grupo.conflito) throw new Error(grupo.conflito);
      if (!grupo.linhas.some((l) => !l.erro && l.resultado !== 'Sem alterações')) continue;
      if (!nota) {
        if (!grupo.e.raiz.filhos.some((r) => r.reg === 'A001')) throw new Error('A escrituração não tem o Bloco A.');
        const itens = mudancas.filter((m) => m.reg === 'A170');
        if (cabecalho.COD_SIT === '02') {
          for (const campo of ['IND_OPER', 'IND_EMIT', 'NUM_DOC']) if (!cabecalho[campo]) throw new Error('Informe ' + campo + ' da nota cancelada.');
        } else {
          if (!itens.length) throw new Error('A nota regular precisa de pelo menos um item A170 apto.');
          const somar = (campo: string) => itens.reduce((soma, m) => soma + centavos(m.campos[campo]), 0);
          for (const campo of TOTAIS) cabecalho[campo] ??= fmtCentavos(somar(campo));
          cabecalho.VL_DESC ??= fmtCentavos(somar('VL_DESC'));
          if (cabecalho.VL_DOC === undefined) {
            const valor = somar('VL_ITEM') - centavos(cabecalho.VL_DESC);
            if (valor < 0) throw new Error('O desconto da nota excede o valor dos itens.');
            cabecalho.VL_DOC = fmtCentavos(valor);
          }
          exigirCampos('A100', cabecalho);
        }
      }
      const alterouA120 = mudancas.some((m) => m.reg === 'A120');
      const a120 = alterouA120 || (nota && filhosDe(nota, 'A120').length);
      if (alterouA120) {
        const itensExistentes = nota ? filhosDe(nota, 'A170') : [];
        const itensAlterados = new Map(mudancas.filter((m) => m.reg === 'A170' && m.existente).map((m) => [m.existente!, m.campos]));
        const itensNovos = mudancas.filter((m) => m.reg === 'A170' && !m.existente).map((m) => m.campos);
        const camposCredito = ['IND_ORIG_CRED', 'CST_PIS', 'CST_COFINS'];
        const permiteA120 = (item: Campos) => item.IND_ORIG_CRED === '1' &&
          [item.CST_PIS, item.CST_COFINS].some((cst) => /^5[0-6]$/.test(cst));
        const importado = itensNovos.some(permiteA120) || itensExistentes.some((r) =>
          permiteA120(Object.fromEntries(camposCredito.map((campo) => [campo, itensAlterados.get(r)?.[campo] ?? get(r, campo)]))));
        if ((cabecalho.IND_OPER ?? (nota && get(nota, 'IND_OPER'))) !== '0' || !importado) {
          throw new Error('O A120 exige serviço contratado do exterior com item A170 de origem 1 e CST de crédito de 50 a 56.');
        }
      }
      if (!a120 && mudancas.some((m) => m.reg === 'A170' && (m.campos.IND_ORIG_CRED ?? (m.existente && get(m.existente, 'IND_ORIG_CRED'))) === '1')) {
        throw new Error('Serviço importado exige o registro A120 na nota.');
      }
      aptos.push(grupo);
    } catch (e) {
      for (const linha of grupo.linhas) if (!linha.erro) pendencia(linha, (e as Error).message);
    }
  }
  return {
    linhas, pendencias: linhas.filter((l) => l.erro).length,
    notasNovas: aptos.filter((g) => !g.nota).length,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria de serviços', () => {
      if (!somenteAptas && linhas.some((l) => l.erro)) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, cnpj, nota, cabecalho, mudancas } of aptos) {
        const destino = nota ?? novoRegistro('A100', cabecalho);
        if (!nota) {
          destino.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'A001', 'A010', cnpj), destino);
        } else {
          aplicarPlano(Object.entries(cabecalho).filter(([c, v]) => mudouCampo(nota, c, v)).map(([campo, valor]) => ({ e, r: nota, campo, valor })));
        }
        for (const { reg, existente, campos } of mudancas) {
          if (existente) aplicarPlano(Object.entries(campos).map(([campo, valor]) => ({ e, r: existente, campo, valor })));
          else {
            const r = novoRegistro(reg, campos);
            r.origemInclusao = 'excel';
            inserir(e, destino, r);
          }
        }
      }
    }),
  };
}
