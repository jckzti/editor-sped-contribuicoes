import { indices } from '../core/cadastros';
import { cstCredito, cstReceita } from '../core/construir';
import { centavos, paraEscala } from '../core/dec';
import { aplicarPlano } from '../core/edicao';
import { estabNoBloco } from '../core/importar';
import { coluna } from '../core/linhas';
import { filhosDe, get, leiaute, listar, novoRegistro, type Escrituracao, type Registro } from '../core/modelo';
import { inserir, remover } from '../core/mutacao';
import { executar } from '../core/operacao';
import { atualizarTotaisDocumento } from '../core/totais';
import { chaveValida, periodoIso } from '../core/util';
import { ACOES_PLANILHA, camposProcessosNumerados, mapasProcessosNaLinha, exigirCampos, formatoPlanilha, lerCampos, mudouCampo, semPrefixo,
  type Acao, type Folha, type LinhaPrevia, type PendenciaCadastroPlanilha, type TratamentoPendencia } from './planilhaPropria';
import { sugerirMapaPorCampos } from './planilhaServicos';

export const FOLHAS_ENERGIA = ['Principal', 'C501', 'C505', 'C509'] as const;
export type TipoFolhaEnergia = typeof FOLHAS_ENERGIA[number];
export type FolhaEnergia = { tipo: TipoFolhaEnergia; nome: string; folha: Folha; mapa: string[] };
type Codigo = 'C500' | Exclude<TipoFolhaEnergia, 'Principal'>;
type Campos = Record<string, string>;
type Edicao = { posicao?: number; reg: Codigo; campos: Campos; existente?: Registro; linha: LinhaPrevia };
type Grupo = { e: Escrituracao; cnpj: string; documento?: Registro; edicoes: Edicao[]; rejeitado?: boolean; removerPendentes?: Registro[] };

const COMPLEMENTOS = ['C501', 'C505'] as const;
const REGISTROS_FILHOS = [...COMPLEMENTOS, 'C509'] as const;
const IDENTIDADE = ['COD_PART', 'COD_MOD', 'SER', 'SUB', 'NUM_DOC'];
const dataOrdenavel = (v: string) => v.slice(4) + v.slice(2, 4) + v.slice(0, 2);
const compararId = (campo: string, valor: string) => ['SER', 'SUB', 'NUM_DOC'].includes(campo) ? semZeros(valor) : valor;
const TOTAIS = ['VL_PIS', 'VL_COFINS'];
const tributoDe = (reg: 'C501' | 'C505') => reg === 'C501' ? 'PIS' : 'COFINS';
const semZeros = (v: string) => v.replace(/^0+(?=\d+$)/, '');
const natural = (ler: (campo: string) => string) => JSON.stringify(IDENTIDADE.map((c) =>
  compararId(c, ler(c))));
const chaveFilho = (reg: Exclude<Codigo, 'C500'>, ler: (campo: string) => string) =>
  reg === 'C509' ? JSON.stringify([ler('NUM_PROC'), ler('IND_PROC')]) : ler('CST_' + tributoDe(reg));
const pendencia = (linha: LinhaPrevia, detalhe: string) => Object.assign(linha, { erro: true, resultado: 'Pendência', detalhe });

export function camposPlanilhaEnergia(tipo: TipoFolhaEnergia, colunas = 0) {
  const registros = tipo === 'Principal' ? ['C500', ...REGISTROS_FILHOS] : ['C500', tipo];
  return [
    { id: 'cnpj', nome: 'CNPJ do estabelecimento' }, { id: 'periodo', nome: 'Período da escrituração' }, { id: 'acao', nome: 'Ação' },
    ...(tipo === 'Principal' ? COMPLEMENTOS.map((reg) => ({ id: reg + '.POSICAO', nome: reg + ' · Posição do complemento no documento' })) : []),
    ...(tipo === 'C501' || tipo === 'C505' ? [{ id: 'posicao', nome: 'Posição do complemento no documento' }] : []),
    ...registros.flatMap((reg) => leiaute.registros[reg].campos.slice(1)
      .filter(({ nome }) => tipo === 'Principal' || reg !== 'C500' || nome === 'CHV_DOCe' || IDENTIDADE.includes(nome))
      .map(({ nome }) => ({ id: reg + '.' + nome, nome: reg + ' · ' + (coluna('energia', reg + '.' + nome)?.rotulo ?? nome) + ' [' + nome + ']' }))),
    ...(tipo === 'Principal' ? camposProcessosNumerados('C509', colunas, 1) : []),
  ];
}

export function sugerirMapaEnergia(titulos: string[], atual: string[], tipo: TipoFolhaEnergia) {
  return sugerirMapaPorCampos(titulos, atual, camposPlanilhaEnergia(tipo, titulos.length), {
    ...Object.fromEntries(camposProcessosNumerados('C509', titulos.length).map(({ id, apelidos }) => [id, apelidos])),
    cnpj: ['CNPJ', 'Estabelecimento', 'CNPJ Estab'], periodo: ['Competência', 'Período', 'Data Ini'],
    posicao: ['Posição do complemento', 'Ordem do complemento'],
    'C500.CHV_DOCe': ['Chave de acesso', 'Chave NF3e', 'CHV_NFE'], 'C500.NUM_DOC': ['Número da nota', 'Número da fatura'],
  }, { C500: 'c', C501: 'p', C505: 'f' });
}

function indexar<T>(mapa: Map<string, T[]>, chave: string, valor: T) {
  const anteriores = mapa.get(chave);
  if (anteriores) anteriores.push(valor);
  else mapa.set(chave, [valor]);
}

function validarComplemento(reg: Exclude<Codigo, 'C500'>, ler: (campo: string) => string, referencias: Map<string, Set<string>>) {
  if (reg === 'C509') {
    const tabelas = ler('IND_PROC') === '1' ? ['1010'] : ler('IND_PROC') === '3' ? ['1020'] : ['1010', '1020'];
    if (!tabelas.some((t) => referencias.get(t)?.has(ler('NUM_PROC')))) throw new Error('Informe o processo correspondente no registro 1010 ou 1020.');
    return;
  }
  const tributo = tributoDe(reg);
  const cst = ler('CST_' + tributo);
  const base = ler('VL_BC_' + tributo);
  const aliquota = ler('ALIQ_' + tributo);
  const valor = ler('VL_' + tributo);
  if (cstReceita(cst)) throw new Error('CST de receita não se aplica à aquisição de energia.');
  if (cstCredito(cst) && (!ler('NAT_BC_CRED') || !base || !valor || paraEscala(aliquota, 4) <= 0n)) {
    throw new Error('Para CST de crédito, informe natureza da base, base de cálculo, alíquota positiva e valor.');
  }
  if (cst === '98' && (!base || !aliquota || !valor || centavos(base) || paraEscala(aliquota, 4) !== 0n || centavos(valor))) {
    throw new Error('Para CST 98, informe base, alíquota e valor iguais a zero.');
  }
}

// O SPED Fiscal cria C501 e C505 vazios para que os tributos sejam preenchidos depois.
const complementoFiscalVazio = (r: Registro) => r.origemInclusao === 'sped-fiscal' &&
  r.campos.slice(1).every((valor) => !valor.trim());

function identificarPendentesRedundantes(grupo: Grupo) {
  if (!grupo.documento || !grupo.edicoes.some((ed) => ed.reg === 'C501' || ed.reg === 'C505')) return;
  const lados = COMPLEMENTOS.map((reg) => filhosDe(grupo.documento!, reg));
  const alteracoes = new Map(grupo.edicoes.filter((ed) => ed.existente).map((ed) => [ed.existente!, ed.campos]));
  const removerPendentes = new Set<Registro>();
  lados[0].forEach((pis, i) => {
    const cofins = lados[1][i];
    if (cofins && [pis, cofins].every((r) => complementoFiscalVazio(r) && !alteracoes.has(r))) {
      removerPendentes.add(pis);
      removerPendentes.add(cofins);
    }
  });
  if (!removerPendentes.size) return;
  // A limpeza só ocorre quando os demais complementos formam pares preenchidos.
  const restantes = COMPLEMENTOS.map((reg, i) => [
    ...lados[i].filter((r) => !removerPendentes.has(r)).map((r) => (c: string) => alteracoes.get(r)?.[c] ?? get(r, c)),
    ...grupo.edicoes.filter((ed) => ed.reg === reg && !ed.existente).map((ed) => (c: string) => ed.campos[c] ?? ''),
  ]);
  if (!restantes[0].length || restantes[0].length !== restantes[1].length ||
      restantes.some((lado, i) => lado.some((ler) => !ler('CST_' + tributoDe(COMPLEMENTOS[i])) || !ler('VL_ITEM')))) return;
  grupo.removerPendentes = [...removerPendentes];
  const linha = grupo.edicoes.find((ed) => ed.reg === 'C501' || ed.reg === 'C505')!.linha;
  if (linha.resultado === 'Sem alterações') linha.resultado = 'Alterar complemento';
  linha.detalhe += ' Remover ' + removerPendentes.size + ' complemento(s) vazio(s) redundante(s) do SPED Fiscal.';
}

export function prepararPlanilhaEnergia(folhas: FolhaEnergia[], abertas: Escrituracao[],
  acoes: Partial<Record<number, Acao>> = {}, tratamentos: Partial<Record<number, TratamentoPendencia>> = {}) {
  const linhas: LinhaPrevia[] = [];
  const pendenciasDoPrincipal = new Map<Folha['linhas'][number], string>();
  const documentosNaLinha = new Map<Folha['linhas'][number], Grupo>();
  const destinos = new Map<string, Escrituracao[]>();
  const porChave = new Map<string, Grupo[]>();
  const porNumero = new Map<string, Grupo[]>();
  const grupos = new Set<Grupo>();
  const raizes = new Set(abertas.map((e) => e.cnpj.slice(0, 8)));
  const referencias = new Map<Escrituracao, Map<string, Set<string>>>();
  for (const e of abertas) {
    referencias.set(e, new Map([['0450', 'COD_INF'], ['1010', 'NUM_PROC'], ['1020', 'NUM_PROC']].map(([reg, campo]) =>
      [reg, new Set(listar(e, reg).map((r) => get(r, campo)))])));
    for (const cnpj of indices(e).estabs.keys()) indexar(destinos, cnpj + '|' + periodoIso(e.periodo), e);
    for (const estab of listar(e, 'C010')) {
      const cnpj = get(estab, 'CNPJ');
      const prefixo = JSON.stringify([e.id, cnpj]);
      for (const documento of filhosDe(estab, 'C500')) {
        const grupo: Grupo = { e, cnpj, documento, edicoes: [] };
        const chave = get(documento, 'CHV_DOCe');
        if (chave) indexar(porChave, prefixo + chave, grupo);
        indexar(porNumero, prefixo + natural((c) => get(documento, c)), grupo);
      }
    }
  }

  // Mantém a linha de origem para o relatório e passa cada complemento pelas validações existentes.
  const registros = folhas.flatMap((fonte) => {
    const principal = { ...fonte, complementoNaLinha: false };
    if (fonte.tipo !== 'Principal') return [principal];
    return [principal, ...REGISTROS_FILHOS.flatMap((tipo) => (tipo === 'C509'
      ? mapasProcessosNaLinha(fonte.mapa, tipo) : [fonte.mapa]).flatMap((mapaPar) => {
      const colunas = mapaPar.flatMap((campo, i) => campo.startsWith(tipo + '.') ? [i] : []);
      if (!colunas.length) return [];
      const linhas = fonte.folha.linhas.filter((linha) => colunas.some((i) => semPrefixo(linha.campos[i] ?? '')));
      const permitidos = new Set(camposPlanilhaEnergia(tipo).map((c) => c.id));
      const mapa = mapaPar.map((campo) => campo === tipo + '.POSICAO' ? 'posicao' :
        campo !== 'acao' && permitidos.has(campo) ? campo : '');
      return [{ ...fonte, tipo, complementoNaLinha: true, folha: { ...fonte.folha, linhas }, mapa }];
    }))];
  });

  let id = 1;
  for (const { tipo, nome, folha, mapa, complementoNaLinha } of registros.sort((a, b) => FOLHAS_ENERGIA.indexOf(a.tipo) - FOLHAS_ENERGIA.indexOf(b.tipo))) {
    const selecionados = mapa.filter(Boolean);
    const permitidos = new Set(camposPlanilhaEnergia(tipo, folha.titulos.length).map((c) => c.id));
    const pos = new Map(mapa.map((campo, i) => [campo, i]));
    if (selecionados.length !== new Set(selecionados).size || selecionados.some((c) => !permitidos.has(c))) throw new Error('Mapeamento inválido na folha ' + nome + '.');
    if (!pos.has('cnpj') || !pos.has('periodo')) throw new Error('Mapeie o estabelecimento e o período na folha ' + nome + '.');
    for (const origem of folha.linhas) {
      const ler = (campo: string) => origem.campos[pos.get(campo) ?? -1] ?? '';
      const cnpj = formatoPlanilha('cnpj', ler('cnpj'));
      const periodo = formatoPlanilha('periodo', origem.datas.get(pos.get('periodo') ?? -1) ?? ler('periodo'));
      if (/^\d{14}$/.test(cnpj) && !raizes.has(cnpj.slice(0, 8))) throw new Error('CNPJ-raiz de outra empresa na folha ' + nome + ', linha ' + origem.linha + '.');
      const reg = tipo === 'Principal' ? 'C500' : tipo;
      const acao = acoes[++id] ?? (semPrefixo(ler('acao')).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') || 'automatico') as Acao;
      const linha: LinhaPrevia = { cnpj, periodo, acao, linha: id, folha: nome, linhaExcel: origem.linha, registro: reg,
        nota: ler('C500.NUM_DOC'), chaveAcesso: formatoPlanilha('C500.CHV_DOCe', ler('C500.CHV_DOCe')), item: '', resultado: 'Sem alterações', detalhe: '' };
      linhas.push(linha);
      const documentoDaLinha = complementoNaLinha ? documentosNaLinha.get(origem) : undefined;
      let grupo = documentoDaLinha;
      try {
        if (complementoNaLinha && !documentoDaLinha) throw new Error('Corrija o C500 desta linha antes de importar o complemento. ' + (pendenciasDoPrincipal.get(origem) ?? ''));
        if (!Object.hasOwn(ACOES_PLANILHA, acao)) throw new Error('Escolha Automático, Alterar ou Incluir.');
        const escrituracoes = destinos.get(cnpj + '|' + periodo) ?? [];
        if (escrituracoes.length !== 1) throw new Error(escrituracoes.length ? 'Há mais de uma escrituração para este destino.' : 'Estabelecimento e período não estão em aberto.');
        const [e] = escrituracoes;
        const cad = indices(e);
        const participantes = cad.estabs.get(cnpj)!.part;
        const tratamento = tratamentos[id];
        const chave = linha.chaveAcesso;
        if (chave && origem.numeros.has(pos.get('C500.CHV_DOCe') ?? -1)) throw new Error('Informe a chave de acesso como texto no Excel.');
        if (chave && !chaveValida(chave)) throw new Error('Chave de acesso inválida. Confira os 44 dígitos e o dígito verificador.');
        const cabecalho = lerCampos(origem, mapa, 'C500');
        if (reg === 'C500' && tratamento?.codigos?.['0150']) cabecalho.COD_PART = tratamento.codigos['0150'];
        const parte = cabecalho.COD_PART;
        if (parte && !participantes.has(parte)) {
          const limpar = (v: string) => v.replace(/[.\/:\s_-]/g, '');
          const candidatos = [...participantes.keys()].filter((c) => limpar(c) === limpar(parte));
          if (candidatos.length > 1) throw new Error('Código de participante ambíguo. Informe o código exato.');
          cabecalho.COD_PART = candidatos[0] ?? parte;
        }
        const temIdentidade = !!(cabecalho.COD_PART && cabecalho.COD_MOD && cabecalho.NUM_DOC);
        if (!documentoDaLinha && !chave && !temIdentidade) {
          if (!parte && cabecalho.COD_MOD && cabecalho.NUM_DOC && reg === 'C500') {
            linha.cadastros = [{ registro: '0150', codigo: '' }];
            linha.naoIgnoravel = true;
          }
          throw new Error('Informe a chave de acesso ou o participante, modelo, série, subsérie e número do C500.');
        }
        const prefixo = JSON.stringify([e.id, cnpj]);
        const numero = prefixo + natural((c) => cabecalho[c] ?? '');
        const peloNumero = temIdentidade ? porNumero.get(numero) ?? [] : [];
        const achados = documentoDaLinha ? [documentoDaLinha] : chave ? porChave.get(prefixo + chave) ?? [] : peloNumero;
        if (achados.length > 1) throw new Error('Mais de um C500 corresponde à identificação informada.');
        if (!documentoDaLinha && chave && peloNumero.some((g) => g !== achados[0])) throw new Error('A chave diverge da identificação de um C500 existente.');
        grupo = achados[0];
        if (!grupo && reg !== 'C500') throw new Error('Documento C500 não localizado na escrituração ou na folha principal.');
        grupo ??= { e, cnpj, edicoes: [] };
        const principal = grupo.edicoes.find((ed) => ed.reg === 'C500');
        const documento = grupo.documento;
        const campoPai = (c: string) => principal?.campos[c] ?? (documento ? get(documento, c) : '');
        if (reg === 'C500' && principal) throw new Error('O mesmo C500 aparece mais de uma vez na folha principal.');
        if (!documentoDaLinha && (documento || principal)) for (const c of IDENTIDADE) {
          if (cabecalho[c] && compararId(c, cabecalho[c]) !== compararId(c, campoPai(c))) throw new Error('O campo ' + c + ' diverge do C500 localizado.');
          if (reg === 'C500') delete cabecalho[c];
        }

        const dados = reg === 'C500' ? cabecalho : lerCampos(origem, mapa, reg);
        let existente = documento;
        let preencherPendente = false;
        let posicao: number | undefined;
        if (reg !== 'C500') {
          if (reg !== 'C509' && tratamento?.codigos?.['0500']) dados.COD_CTA = tratamento.codigos['0500'];
          const identidade = chaveFilho(reg, (c) => dados[c] ?? '');
          if (reg === 'C509') exigirCampos(reg, dados);
          else if (!identidade) throw new Error('Informe o CST para identificar o complemento.');
          const filhos = documento ? filhosDe(documento, reg) : [];
          const anteriores = grupo.edicoes.filter((ed) => ed.reg === reg);
          const ordem = reg === 'C509' ? '' : semPrefixo(ler('posicao'));
          if (ordem) {
            posicao = Number(ordem);
            const proxima = filhos.length + anteriores.filter((ed) => !ed.existente).length + 1;
            if (!/^\d+$/.test(ordem) || posicao < 1 || posicao > proxima) throw new Error('Informe uma posição de complemento válida e mantenha a sequência nas inclusões.');
            existente = filhos[posicao - 1];
          } else {
            const iguais = filhos.filter((f) => chaveFilho(reg, (c) => get(f, c)) === identidade);
            if (iguais.length > 1) throw new Error('Mais de um complemento tem este CST. Informe a posição do complemento.');
            existente = iguais[0];
            if (!existente && reg !== 'C509' && acao !== 'incluir') {
              const reservados = new Set(anteriores.map((ed) => ed.existente));
              existente = filhos.find((r) => complementoFiscalVazio(r) && !reservados.has(r));
            }
            if (reg !== 'C509') posicao = existente ? filhos.indexOf(existente) + 1 : filhos.length + anteriores.filter((ed) => !ed.existente).length + 1;
          }
          preencherPendente = reg !== 'C509' && !!existente && complementoFiscalVazio(existente);
          if (anteriores.some((ed) => reg === 'C509'
            ? chaveFilho(reg, (c) => ed.campos[c] ?? '') === identidade
            : ed.posicao === posicao || (!ordem && chaveFilho(reg, (c) => ed.campos[c] ?? (ed.existente ? get(ed.existente, c) : '')) === identidade))) {
            throw new Error('Complemento repetido na planilha.');
          }
          linha.item = reg === 'C509' ? dados.NUM_PROC : identidade;
          validarComplemento(reg, (c) => dados[c] ?? (existente ? get(existente, c) : ''), referencias.get(e)!);
        }
        if (acao === 'alterar' && !existente) throw new Error('Registro não localizado para alteração.');
        if (acao === 'incluir' && existente) throw new Error('O registro já existe.');
        if (!existente || preencherPendente) exigirCampos(reg, dados);
        if (reg === 'C500') {
          const efetivo = (c: string) => dados[c] ?? campoPai(c);
          if (!documento && !e.raiz.filhos.some((r) => r.reg === 'C001')) throw new Error('A escrituração não tem o Bloco C.');
          if (!documento && !chave && periodo >= '2020-01' && ['55', '66'].includes(dados.COD_MOD)) {
            throw new Error('Informe a chave de acesso para o modelo eletrônico.');
          }
          if (!documento && chave) {
            if (chave.slice(20, 22) !== dados.COD_MOD || semZeros(chave.slice(22, 25)) !== semZeros(dados.SER || '0') ||
                semZeros(chave.slice(25, 34)) !== semZeros(dados.NUM_DOC)) throw new Error('Modelo, série ou número diverge da chave de acesso.');
            const fornecedor = participantes.get(dados.COD_PART);
            if (fornecedor) {
              const cnpjFornecedor = get(fornecedor, 'CNPJ');
              const municipio = get(fornecedor, 'COD_MUN');
              if (cnpjFornecedor && chave.slice(6, 14) !== cnpjFornecedor.slice(0, 8)) throw new Error('O CNPJ do participante diverge da chave de acesso.');
              if (/^[0-9]{7}$/.test(municipio) && municipio.slice(0, 2) !== chave.slice(0, 2)) throw new Error('A UF do participante diverge da chave de acesso.');
            }
          }
          if (!documento || dados.DT_DOC || dados.DT_ENT) {
            const emissao = dataOrdenavel(efetivo('DT_DOC'));
            const entrada = dataOrdenavel(efetivo('DT_ENT'));
            const inicio = dataOrdenavel(get(e.raiz, 'DT_INI'));
            const fim = dataOrdenavel(get(e.raiz, 'DT_FIN'));
            if ((entrada && entrada < emissao) || ![emissao, entrada].some((d) => d && d >= inicio && d <= fim)) {
              throw new Error('Confira as datas: emissão ou entrada deve estar no período, e a entrada deve ser igual ou posterior à emissão.');
            }
          }
          if ((!documento || dados.VL_DOC) && centavos(efetivo('VL_DOC')) <= 0) throw new Error('Informe um valor de documento maior que zero.');
        }
        if (dados.COD_INF && !referencias.get(e)?.get('0450')?.has(dados.COD_INF)) throw new Error('Cadastre a informação complementar no registro 0450.');
        const cadastros: PendenciaCadastroPlanilha[] = [];
        const participante = dados.COD_PART ?? campoPai('COD_PART');
        if (participante && !participantes.has(participante)) cadastros.push({ registro: '0150', codigo: participante });
        if (dados.COD_CTA && !cad.contas.has(dados.COD_CTA)) cadastros.push({ registro: '0500', codigo: dados.COD_CTA });
        linha.cadastros = cadastros;
        if (cadastros.length && tratamento?.acao !== 'ignorar') throw new Error('Confira os cadastros indicados para esta linha.');

        const mudou = !existente || Object.entries(dados).some(([c, v]) => mudouCampo(existente!, c, v));
        linha.nota = dados.NUM_DOC ?? (campoPai('NUM_DOC') || linha.nota);
        linha.chaveAcesso = chave || campoPai('CHV_DOCe');
        linha.resultado = !mudou ? 'Sem alterações' : (existente ? 'Alterar ' : 'Incluir ') + (reg === 'C500' ? 'documento' : 'complemento');
        linha.detalhe = preencherPendente ? 'Preencher ' + reg + ' pendente do SPED Fiscal.' : mudou ? reg + ' apto.' : 'Campos informados já conferem.';
        linha.dados = Object.entries(dados).map(([c, v]) => reg + '.' + c + '=' + v).join(' · ');
        grupo.edicoes.push({ reg, campos: dados, existente, linha, posicao });
        grupos.add(grupo);
        if (reg === 'C500') documentosNaLinha.set(origem, grupo);
        if (!achados.length) {
          indexar(porNumero, numero, grupo);
          if (chave) indexar(porChave, prefixo + chave, grupo);
        }
      } catch (erro) {
        pendencia(linha, (erro as Error).message);
        if (reg === 'C500') pendenciasDoPrincipal.set(origem, linha.detalhe);
        if (grupo && (complementoNaLinha || !grupo.documento)) grupo.rejeitado = true;
      }
    }
  }

  const aptos = [...grupos].filter((grupo) => {
    const contar = (reg: Codigo) => grupo.edicoes.filter((ed) => ed.reg === reg && !ed.existente).length;
    const pis = contar('C501');
    const cofins = contar('C505');
    const existente = grupo.documento;
    const quantidadesIguais = !existente || filhosDe(existente, 'C501').length === filhosDe(existente, 'C505').length;
    if (!grupo.rejeitado && (existente && !pis && !cofins || pis > 0 && pis === cofins && quantidadesIguais)) {
      identificarPendentesRedundantes(grupo);
      return true;
    }
    for (const ed of grupo.edicoes) if (ed.linha.resultado !== 'Sem alterações') pendencia(ed.linha,
      grupo.rejeitado ? 'Corrija as pendências do documento antes de importar o C500.' : 'Informe complementos correspondentes de PIS (C501) e Cofins (C505) na mesma ordem.');
    return false;
  });
  const pendencias = linhas.filter((l) => l.erro).length;
  return { linhas, pendencias, notasNovas: aptos.filter((g) => !g.documento).length,
    aplicar: (somenteAptas = false) => executar('Importar planilha própria de energia', () => {
      if (pendencias && !somenteAptas) throw new Error('Resolva as pendências antes de importar.');
      for (const { e, cnpj, documento, edicoes, removerPendentes } of aptos) {
        const principal = edicoes.find((ed) => ed.reg === 'C500');
        const pai = documento ?? novoRegistro('C500', principal!.campos);
        if (!documento) {
          pai.origemInclusao = 'excel';
          inserir(e, estabNoBloco(e, 'C001', 'C010', cnpj), pai);
        }
        for (const r of removerPendentes ?? []) remover(e, r);
        let mudouTotal = !documento;
        for (const ed of edicoes) {
          if (ed.reg === 'C500') continue;
          if (ed.existente) {
            const r = ed.existente;
            const campos = Object.entries(ed.campos).filter(([campo, valor]) => mudouCampo(r, campo, valor));
            mudouTotal ||= campos.some(([campo]) => TOTAIS.includes(campo));
            aplicarPlano(campos.map(([campo, valor]) => ({ e, r, campo, valor })));
          } else {
            const r = novoRegistro(ed.reg, ed.campos);
            r.origemInclusao = 'excel';
            inserir(e, pai, r);
            mudouTotal ||= ed.reg !== 'C509';
          }
        }
        if (mudouTotal) atualizarTotaisDocumento(e, pai);
        aplicarPlano(Object.entries(principal?.campos ?? {}).filter(([campo, valor]) => mudouCampo(pai, campo, valor))
          .map(([campo, valor]) => ({ e, r: pai, campo, valor })));
      }
    }),
  };
}
