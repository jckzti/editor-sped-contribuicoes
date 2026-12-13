import { indices } from '../core/cadastros';
import { cstCredito, cstReceita } from '../core/construir';
import { centavos, fmtCentavos, mulAliq, paraEscala } from '../core/dec';
import { baseImobilizado, MESES_PARCELAS } from '../core/imobilizado';
import { aplicarPlano } from '../core/edicao';
import { estabNoBloco } from '../core/importar';
import { coluna, linhasDe } from '../core/linhas';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { alterar, inserir } from '../core/mutacao';
import { executar } from '../core/operacao';
import { periodoIso } from '../core/util';
import { idLinha } from './importarExcel';
import { sugerirMapaPorCampos } from './planilhaServicos';
import {
  ACOES_PLANILHA, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia, type PendenciaCadastroPlanilha, type TratamentoPendencia,
} from './planilhaPropria';

export const FOLHAS_OPERACOES = ['Principal'] as const;
export const FOLHAS_DEPRECIACAO = ['Principal'] as const;
export const FOLHAS_AQUISICAO = ['Principal', 'F139'] as const;
export type TipoFolhaOperacao = 'Principal' | 'F139';
export type RegistroPrincipal = 'F100' | 'F120' | 'F130';
const GRADES = { F100: 'f100', F120: 'imobDepreciacao', F130: 'imobAquisicao' } as const;
const FILHOS = { F100: 'F111', F120: 'F129', F130: 'F139' } as const;
export type FolhaOperacao = { tipo: TipoFolhaOperacao; nome: string; folha: Folha; mapa: string[] };
type Campos = Record<string, string>;
type Operacao = {
  e: Escrituracao; cnpj: string; registro?: Registro; campos?: Campos;
  processos: Campos[]; vinculo?: string; linhaNova?: LinhaPrevia;
};

const CAMPOS_PROCESSO = ['NUM_PROC', 'IND_PROC'] as const;
const campoProcesso = (filho: string, campo: string, i: number) => filho + '.' + campo + (i === 0 ? '' : '_' + (i + 1));
const paresProcesso = (colunas: number) => Array.from({ length: Math.max(2, Math.floor(colunas / 2)) }, (_, i) => i);

export function camposPlanilhaOperacao(tipo: TipoFolhaOperacao, principal: RegistroPrincipal = 'F100', colunas = 0) {
  const reg = tipo === 'Principal' ? principal : tipo;
  return [
    { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' },
    { id: 'identificador', nome: 'Identificador do editor' },
    ...(principal !== 'F130' ? [] : [{ id: 'acao', nome: 'Ação' }, { id: 'vinculo', nome: 'Código de vínculo na planilha' }]),
    ...leiaute.registros[reg].campos.slice(1).map(({ nome }) => ({
      id: reg + '.' + nome, nome: reg + ' · ' + (coluna(GRADES[principal], reg + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']',
    })),
    ...(principal !== 'F130' ? paresProcesso(colunas).flatMap((i) => CAMPOS_PROCESSO.map((c, j) => ({
      id: campoProcesso(FILHOS[principal], c, i), nome: FILHOS[principal] + ' · ' + (j === 0 ? 'Número do processo' : 'Origem do processo') + (i ? ' ' + (i + 1) : ''),
    }))) : []),
  ];
}

export function sugerirMapaOperacao(titulos: string[], atual: string[], tipo: TipoFolhaOperacao, principal: RegistroPrincipal = 'F100') {
  return sugerirMapaPorCampos(titulos, atual, camposPlanilhaOperacao(tipo, principal, titulos.length), {
    cnpj: ['CNPJ', 'Estabelecimento', 'CNPJ Estab', 'cnpjEstab'],
    periodo: ['Competência', 'Período', 'Data Ini'],
    identificador: ['ID do editor'], vinculo: ['Grupo', 'Vínculo'],
    ...Object.fromEntries(paresProcesso(titulos.length).flatMap((i) => CAMPOS_PROCESSO.map((c, j) => {
      const sufixo = i ? ' ' + (i + 1) : '';
      return [campoProcesso(FILHOS[principal], c, i), [c + sufixo, (j === 0 ? 'Número do processo' : 'Origem do processo') + sufixo,
        (j === 0 ? 'num_processo' : 'origem_processo') + sufixo]];
    }))),
    'F100.COD_PART': ['Código do participante'], 'F100.COD_ITEM': ['Código do item'],
    'F100.VL_OPER': ['Valor da operação'], 'F100.DT_OPER': ['Data da operação'],
    'F120.VL_OPER_DEP': ['Encargo de depreciação', 'Valor da depreciação'],
    'F120.DESC_BEM_IMOB': ['Descrição do bem'],
    'F130.DESC_BEM_IMOB': ['Descrição do bem'],
    'F130.MES_OPER_AQUIS': ['Mês da aquisição', 'Mês/ano da aquisição'],
    'F130.VL_OPER_AQUIS': ['Valor de aquisição'],
  }, { F100: 'f', F120: 'f', F130: 'f' });
}

function conferirTributacao(campos: Campos) {
  for (const tributo of ['PIS', 'COFINS']) {
    const cst = campos['CST_' + tributo];
    if (cstCredito(cst) && (campos.IND_OPER !== '0' || !campos.NAT_BC_CRED)) {
      throw new Error('CST de crédito exige operação de aquisição e natureza da base de cálculo.');
    }
    if (cstReceita(cst) && campos.IND_OPER === '0') throw new Error('CST de receita não se aplica à aquisição.');
  }
}

function conferirImobilizadoPlanilha(registro: 'F120' | 'F130', dados: Campos, periodo: string, existente?: Registro) {
  const ler = (campo: string) => dados[campo] ?? (existente ? get(existente, campo) : '');
  const aquisicao = registro === 'F130';
  const entrada = aquisicao ? 'VL_OPER_AQUIS' : 'VL_OPER_DEP';
  const mudou = (campo: string) => campo in dados && (!existente || mudouCampo(existente, campo, dados[campo]));
  const mudouTotal = !existente || [entrada, 'PARC_OPER_NAO_BC_CRED', 'VL_BC_CRED'].some(mudou);
  const mudouBase = mudouTotal || mudou('IND_NR_PARC');
  const total = centavos(ler(entrada)) - centavos(ler('PARC_OPER_NAO_BC_CRED'));
  if (mudouTotal && total < 0) throw new Error('A parcela sem direito a crédito excede o valor informado.');
  const parcelas = aquisicao ? ler('IND_NR_PARC') : '';
  if (aquisicao) {
    if ((!existente || mudou('NAT_BC_CRED')) && ler('NAT_BC_CRED') !== '10') throw new Error('Informe a natureza da base 10 para o F130.');
    const mes = ler('MES_OPER_AQUIS');
    if (mes && (!existente || mudou('MES_OPER_AQUIS')) &&
        (!/^(0[1-9]|1[0-2])[0-9]{4}$/.test(mes) || mes.slice(2) + '-' + mes.slice(0, 2) > periodo)) {
      throw new Error('Informe o mês da aquisição no formato MMAAAA, até o período da escrituração.');
    }
    if (mudouBase && !MESES_PARCELAS[parcelas] && parcelas !== '9') throw new Error('Informe um indicador de parcelas válido para o F130.');
    if (!existente && dados.VL_OPER_AQUIS) dados.VL_BC_CRED ??= fmtCentavos(total);
    if (mudouTotal && (!ler('VL_BC_CRED') || centavos(ler('VL_BC_CRED')) !== total)) {
      throw new Error('Informe VL_BC_CRED igual ao valor da aquisição menos a parcela sem crédito.');
    }
  }
  const base = baseImobilizado(novoRegistro(registro, {
    [entrada]: ler(entrada), PARC_OPER_NAO_BC_CRED: ler('PARC_OPER_NAO_BC_CRED'), ...(aquisicao ? { IND_NR_PARC: parcelas } : {}),
  }));
  for (const tributo of ['PIS', 'COFINS']) {
    const cst = 'CST_' + tributo;
    const campoBase = 'VL_BC_' + tributo;
    const aliquota = 'ALIQ_' + tributo;
    const valor = 'VL_' + tributo;
    const mudouTributo = mudouBase || [cst, campoBase, aliquota, valor].some(mudou);
    if (!mudouTributo) continue;
    if (cstReceita(ler(cst))) throw new Error('O ' + registro + ' não aceita CST de receita.');
    if (!cstCredito(ler(cst))) continue;
    if (!existente && Number.isFinite(base)) dados[campoBase] ??= fmtCentavos(base);
    const baseInformada = centavos(ler(campoBase));
    if (!ler(campoBase) || baseInformada < 0 || (aquisicao && parcelas === '9' && baseInformada > total) ||
        (Number.isFinite(base) && Math.abs(baseInformada - base) > (aquisicao ? 1 : 0))) {
      throw new Error('Informe ' + campoBase + (aquisicao ? ' de acordo com a periodicidade do crédito.' : ' igual ao encargo menos a parcela sem crédito.'));
    }
    if (paraEscala(ler(aliquota), 4) <= 0n) throw new Error('Informe alíquota positiva de ' + tributo + ' para o CST de crédito.');
    const calculado = mulAliq(baseInformada, ler(aliquota));
    if (!existente) dados[valor] ??= fmtCentavos(calculado);
    if (!ler(valor) || centavos(ler(valor)) !== calculado) throw new Error('Informe ' + valor + ' de acordo com a base e a alíquota.');
  }
}

type Referencias = { judicial: Set<string>; administrativo: Set<string> };

function conferirReferencia(filho: string, dados: Campos, ref: Referencias) {
  exigirCampos(filho, dados);
  const judicial = ref.judicial.has(dados.NUM_PROC);
  const administrativo = ref.administrativo.has(dados.NUM_PROC);
  if (!(dados.IND_PROC === '1' ? judicial : dados.IND_PROC === '3' ? administrativo : judicial || administrativo)) {
    throw new Error('Informe o processo ' + dados.NUM_PROC + ' no registro 1010 ou 1020 correspondente.');
  }
}

function processosDaLinha(filho: string, origem: Folha['linhas'][number], mapa: string[], ref: Referencias, existente?: Registro) {
  const chave = (n: string, i: string) => JSON.stringify([n, i]);
  const vinculados = new Set((existente ? filhosDe(existente, filho) : []).map((r) => chave(get(r, 'NUM_PROC'), get(r, 'IND_PROC'))));
  const vistos = new Set<string>();
  const novos: Campos[] = [];
  const pares = new Map<number, string[]>();
  mapa.forEach((campo, coluna) => {
    if (!campo.startsWith(filho + '.')) return;
    const m = /^(NUM_PROC|IND_PROC)(?:_(\d+))?$/.exec(campo.slice(5));
    if (!m) return;
    const numero = Number(m[2] ?? 1);
    const posicoes = pares.get(numero) ?? [];
    posicoes[m[1] === 'NUM_PROC' ? 0 : 1] = origem.campos[coluna] ?? '';
    pares.set(numero, posicoes);
  });
  for (const [numero, entradas] of [...pares].sort(([a], [b]) => a - b)) {
    const [num = '', ind = ''] = entradas;
    if (!semPrefixo(num) && !semPrefixo(ind)) continue;
    if (!semPrefixo(num) || !semPrefixo(ind)) throw new Error(filho + ', processo ' + numero + ': informe número e origem juntos.');
    const dados = lerCampos({ ...origem, campos: [num, ind] }, CAMPOS_PROCESSO.map((c) => filho + '.' + c), filho);
    conferirReferencia(filho, dados, ref);
    const id = chave(dados.NUM_PROC, dados.IND_PROC);
    if (vistos.has(id)) throw new Error('Processo repetido na mesma linha: ' + dados.NUM_PROC + '.');
    vistos.add(id);
    if (!vinculados.has(id)) novos.push(dados);
  }
  return novos;
}

export function prepararPlanilhaOperacoes(folhas: FolhaOperacao[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}, principal: RegistroPrincipal = 'F100') {
  const identificarAutomaticamente = principal !== 'F130';
  const processosInline = principal !== 'F130';
  const tipoGrade = GRADES[principal];
  const filho = FILHOS[principal];
  const linhas: LinhaPrevia[] = [];
  const destinos = new Map<string, Escrituracao[]>();
  const registros = new Map<string, Operacao>();
  const novas = new Map<string, Operacao[]>();
  const processos = new Map<Escrituracao, { judicial: Set<string>; administrativo: Set<string> }>();
  const operacoes = new Set<Operacao>();
  const registrados = new Set<Registro>();
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  for (const e of abertas) {
    processos.set(e, {
      judicial: new Set(listar(e, '1010').map((r) => get(r, 'NUM_PROC'))),
      administrativo: new Set(listar(e, '1020').map((r) => get(r, 'NUM_PROC'))),
    });
    for (const cnpj of indices(e).estabs.keys()) {
      const chave = JSON.stringify([cnpj, periodoIso(e.periodo)]);
      destinos.set(chave, [...destinos.get(chave) ?? [], e]);
    }
    for (const l of linhasDe(e, tipoGrade)) {
      if (!l.est) continue;
      const cnpj = get(l.est, 'CNPJ');
      registros.set(idLinha(l), { e, cnpj, registro: l.reg, processos: [] });
    }
  }

  let id = 1;
  for (const { tipo, folha, nome, mapa } of [...folhas].sort((a, b) => Number(b.tipo === 'Principal') - Number(a.tipo === 'Principal'))) {
    if (tipo !== 'Principal' && (processosInline || tipo !== filho)) throw new Error('Tipo de folha incompatível com ' + principal + '.');
    const reg = tipo === 'Principal' ? principal : filho;
    const camposValidos = new Set(camposPlanilhaOperacao(tipo, principal, folha.titulos.length).map((c) => c.id));
    const mapeados = mapa.filter(Boolean);
    const posicoes = new Map(mapa.map((campo, i) => [campo, i]));
    if (mapeados.some((c) => !camposValidos.has(c)) || new Set(mapeados).size !== mapeados.length) {
      throw new Error('Mapeamento inválido na folha ' + nome + '.');
    }
    if (!posicoes.has('cnpj') || !posicoes.has('periodo')) throw new Error('Mapeie o estabelecimento e o período na folha ' + nome + '.');
    for (const origem of folha.linhas) {
      const ler = (campo: string) => origem.campos[posicoes.get(campo) ?? -1] ?? '';
      const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
      const periodo = formatoPlanilha('periodo', origem.datas.get(posicoes.get('periodo') ?? -1) ?? ler('periodo'));
      if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) throw new Error('CNPJ-raiz de outra empresa na folha ' + nome + ', linha ' + origem.linha + '.');
      const destino = JSON.stringify([cnpj, periodo]);
      const identificador = semPrefixo(ler('identificador'));
      const vinculo = semPrefixo(ler('vinculo'));
      const chaveVinculo = JSON.stringify([destino, vinculo]);
      id++;
      let acao = identificarAutomaticamente ? 'automatico' : acoes[id] ?? (semPrefixo(ler('acao')).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() || 'automatico') as Acao;
      const linha: LinhaPrevia = {
        cnpj, periodo, acao, linha: id, linhaExcel: origem.linha, folha: nome, registro: reg,
        nota: identificador || vinculo, chaveAcesso: '', item: '', resultado: 'Sem alterações', detalhe: '',
      };
      linhas.push(linha);
      try {
        if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Escolha uma ação válida.');
        const candidatos = destinos.get(destino) ?? [];
        if (candidatos.length !== 1) throw new Error(candidatos.length ? 'Há mais de uma escrituração para este destino.' : 'Estabelecimento e período não estão em aberto.');
        const [e] = candidatos;
        let operacao = identificador ? registros.get(identificador) : undefined;
        if (identificador && (!operacao || operacao.e !== e || operacao.cnpj !== cnpj)) {
          if (!identificarAutomaticamente) throw new Error('Identificador do editor não encontrado neste estabelecimento e período. Use um Excel exportado da sessão atual.');
          operacao = undefined;
        }
        if (identificarAutomaticamente || (tipo === 'Principal' && acao === 'automatico' && !posicoes.has('acao'))) {
          linha.acao = acao = operacao ? 'alterar' : 'incluir';
        }
        const identificadorSemCorrespondencia = identificarAutomaticamente && !!identificador && !operacao;
        const v = tratamentos[id];
        const dados = lerCampos(origem, mapa, reg);
        if (tipo === 'Principal') {
          const existente = operacao?.registro;
          if (existente && acao === 'incluir') throw new Error('O identificador pertence a uma operação existente.');
          if (!existente && acao !== 'incluir') throw new Error('Para alterar, informe um Identificador do editor válido. Para incluir, deixe-o em branco.');
          if (existente && registrados.has(existente)) throw new Error('Identificador repetido na folha principal.');
          const codigos = { '0150': 'COD_PART', '0200': 'COD_ITEM', '0500': 'COD_CTA' } as const;
          const cad = indices(e);
          const estabelecimento = cad.estabs.get(cnpj)!;
          const tabelas = { '0150': estabelecimento.part, '0200': estabelecimento.item, '0500': cad.contas };
          const pendencias: PendenciaCadastroPlanilha[] = [];
          for (const registro of ['0150', '0200', '0500'] as const) {
            const campo = codigos[registro];
            const corrigido = v?.codigos?.[registro];
            if (corrigido) dados[campo] = corrigido;
            if (dados[campo] && !tabelas[registro].has(dados[campo])) pendencias.push({ registro, codigo: dados[campo] });
          }
          linha.cadastros = pendencias;
          if (pendencias.length && v?.acao !== 'ignorar') throw new Error('Confira os cadastros indicados para esta linha.');
          if (!existente && (principal !== 'F130' || !dados.VL_OPER_AQUIS)) exigirCampos(principal, dados);
          if (principal !== 'F100') conferirImobilizadoPlanilha(principal, dados, periodo, existente);
          if (!existente && principal === 'F130') exigirCampos(principal, dados);
          if (!existente && !e.raiz.filhos.some((r) => r.reg === 'F001')) throw new Error('A escrituração não tem o Bloco F.');
          if (principal === 'F100') conferirTributacao(Object.fromEntries(leiaute.registros.F100.campos.slice(1)
            .map(({ nome }) => [nome, dados[nome] ?? (existente ? get(existente, nome) : '')])));
          const processosNovos = processosInline ? processosDaLinha(filho, origem, mapa, processos.get(e)!, existente) : [];
          if (!existente) {
            operacao = { e, cnpj, campos: dados, processos: processosNovos, vinculo: vinculo ? chaveVinculo : undefined, linhaNova: linha };
            if (vinculo) {
              const anteriores = novas.get(chaveVinculo) ?? [];
              anteriores.push(operacao);
              novas.set(chaveVinculo, anteriores);
            }
            linha.resultado = 'Incluir operação';
          } else {
            registrados.add(existente);
            const mudancas = Object.fromEntries(Object.entries(dados).filter(([campo, valor]) => mudouCampo(existente, campo, valor)));
            operacao!.campos = mudancas;
            operacao!.processos.push(...processosNovos);
            if (Object.keys(mudancas).length || processosNovos.length) linha.resultado = 'Alterar operação';
          }
          if (processosInline) {
            linha.processosVinculados = processosNovos.length;
            linha.item = processosNovos.map((p) => p.NUM_PROC).join(', ');
          }
        } else {
          if (identificador && vinculo) throw new Error('Informe apenas o identificador do editor ou o código de vínculo.');
          const vinculadas = novas.get(chaveVinculo);
          if (vinculo && vinculadas?.length === 1) operacao = vinculadas[0];
          if (!operacao || operacao.e !== e || operacao.cnpj !== cnpj) throw new Error(principal + ' não localizado ou vínculo ambíguo na folha principal.');
          exigirCampos(filho, dados);
          const ref = processos.get(e)!;
          const judicial = ref.judicial.has(dados.NUM_PROC);
          const administrativo = ref.administrativo.has(dados.NUM_PROC);
          if (!(dados.IND_PROC === '1' ? judicial : dados.IND_PROC === '3' ? administrativo : judicial || administrativo)) {
            throw new Error('Informe o processo correspondente no registro 1010 ou 1020.');
          }
          const igual = (lerCampo: (c: string) => string) => lerCampo('NUM_PROC') === dados.NUM_PROC && lerCampo('IND_PROC') === dados.IND_PROC;
          const encontrados = operacao.registro ? filhosDe(operacao.registro, filho).filter((r) => igual((c) => get(r, c))) : [];
          if (encontrados.length > 1 || operacao.processos.some((p) => igual((c) => p[c]))) throw new Error('Processo repetido para a operação.');
          if (acao === 'alterar' && !encontrados.length) throw new Error('Processo referenciado não localizado para alteração.');
          if (acao === 'incluir' && encontrados.length) throw new Error('O processo já está vinculado à operação.');
          if (!encontrados.length) {
            operacao.processos.push(dados);
            linha.resultado = 'Incluir complemento';
          }
          linha.item = dados.NUM_PROC;
        }
        operacoes.add(operacao!);
        linha.detalhe = linha.resultado === 'Sem alterações' ? 'Campos informados já conferem.'
          : (identificadorSemCorrespondencia ? 'Identificador sem correspondência neste estabelecimento e período. Incluir como novo ' + reg + '.' : reg + ' apto.')
            + (linha.processosVinculados ? ' Vincular ' + linha.processosVinculados + ' processo(s) ' + filho + '.' : '');
        linha.dados = [
          ...Object.entries(dados).map(([c, valor]) => reg + '.' + c + '=' + valor),
          ...(processosInline ? operacao!.processos.map((p) => filho + '.NUM_PROC=' + p.NUM_PROC + ' / ' + filho + '.IND_PROC=' + p.IND_PROC) : []),
        ].join(' · ');
      } catch (e) {
        Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe: (e as Error).message });
      }
    }
  }
  const aptas = [...operacoes].filter((o) => {
    if (!o.vinculo || novas.get(o.vinculo)?.length === 1) return true;
    Object.assign(o.linhaNova!, { erro: true, resultado: 'Pendência', detalhe: 'Código de vínculo repetido na folha principal.' });
    return false;
  });
  const pendencias = linhas.filter((l) => l.erro).length;
  return {
    linhas, pendencias, notasNovas: [...aptas].filter((o) => !o.registro).length,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria · ' + principal, () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, cnpj, registro, campos, processos } of aptas) {
        const pai = registro ?? novoRegistro(principal, campos!);
        if (registro && principal !== 'F100') {
          for (const [campo, valor] of Object.entries(campos ?? {})) alterar(e, registro, campo, valor);
        } else if (registro) aplicarPlano(Object.entries(campos ?? {}).map(([campo, valor]) => ({ e, r: registro, campo, valor })));
        else {
          pai.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'F001', 'F010', cnpj), pai);
        }
        for (const dados of processos) {
          const r = novoRegistro(filho, dados);
          r.origemInclusao = 'excel';
          inserir(e, pai, r);
        }
      }
    }),
  };
}
