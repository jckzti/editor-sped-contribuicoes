import { get, leiaute, listar, novoRegistro, percorrer, type Escrituracao, type Registro } from '../core/modelo';
import { inserir } from '../core/mutacao';
import { executar } from '../core/operacao';
import { spedParaIso } from '../core/util';
import { chaveConta0500 } from './inclusaoManual';

const documentos = new Set(['A100', 'A170', 'C170', 'F100', 'F120', 'F130', 'D100', 'D101', 'D105', 'C500']);
const estabelecimentos = new Set(['A010', 'C010', 'D010', 'F010']);
const raizCnpj = (cnpj: string) => cnpj.slice(0, 8);
const mes = (periodo: string) => Number(periodo.slice(0, 4)) * 12 + Number(periodo.slice(4));
const camposConta = leiaute.registros['0500'].campos.slice(1).map((campo) => campo.nome);
const camposComparados = camposConta.filter((campo) => campo !== 'CNPJ_EST' && campo !== 'DT_ALT');

export function fontesContas(e: Escrituracao) {
  return listar(e, '0500').map((r) => ({
    raiz: raizCnpj(e.cnpj), cnpj: get(r, 'CNPJ_EST').trim(), periodo: e.periodo,
    campos: Object.fromEntries(camposConta.map((campo) => [campo, get(r, campo)])),
  }));
}

type Fonte = ReturnType<typeof fontesContas>[number];
interface Pendencia {
  periodo: string;
  cnpj: string;
  arquivo: string;
  codigo: string;
  registros: string;
  ocorrencias: number;
  motivo: string;
}

function estabelecimento(r: Registro): string {
  for (let pai = r.pai; pai; pai = pai.pai) {
    if (estabelecimentos.has(pai.reg)) return get(pai, 'CNPJ').trim();
  }
  return '';
}

export function analisarContas(abertas: Escrituracao[], fontesSalvas: Fonte[]) {
  const fontes = new Map<string, Fonte[]>();
  for (const fonte of [...abertas.flatMap(fontesContas), ...fontesSalvas]) {
    const chave = fonte.raiz + '|' + fonte.campos.COD_CTA.trim();
    const grupo = fontes.get(chave);
    if (grupo) grupo.push(fonte);
    else fontes.set(chave, [fonte]);
  }
  const pendencias: Pendencia[] = [];
  const inclusoes: { e: Escrituracao; pai: Registro; conta: Registro }[] = [];

  for (const e of abertas) {
    const pai = e.raiz.filhos.find((r) => r.reg === '0001');
    const contas = fontesContas(e);
    const existentes = new Set(contas.map((f) => f.cnpj + '|' + f.campos.COD_CTA.trim()));
    const chaves = new Set(contas.map((f) => chaveConta0500(f.campos.COD_CTA, f.campos.DT_ALT, f.campos.COD_CTA_REF)));
    const usos = new Map<string, { cnpj: string; codigo: string; registros: Set<string>; ocorrencias: number }>();
    for (const r of percorrer(e.raiz)) {
      if (!documentos.has(r.reg) && r.pai?.reg !== 'C500') continue;
      if (!leiaute.registros[r.reg]?.campos.some((campo) => campo.nome === 'COD_CTA')) continue;
      const codigo = get(r, 'COD_CTA').trim();
      if (!codigo) continue;
      const cnpj = estabelecimento(r);
      const chave = cnpj + '|' + codigo;
      if (existentes.has('|' + codigo) || existentes.has(chave)) continue;
      const uso = usos.get(chave) ?? { cnpj, codigo, registros: new Set(), ocorrencias: 0 };
      uso.registros.add(r.reg);
      uso.ocorrencias++;
      usos.set(chave, uso);
    }

    for (const { cnpj, codigo, registros, ocorrencias } of usos.values()) {
      if (existentes.has('|' + codigo)) continue;
      const candidatos = fontes.get(raizCnpj(e.cnpj) + '|' + codigo) ?? [];
      const validos = candidatos.filter((f) => {
        const data = spedParaIso(f.campos.DT_ALT);
        return /^\d{4}-\d{2}-\d{2}$/.test(data) && data <= spedParaIso(e.dtFim) &&
          camposComparados.filter((campo) => campo !== 'COD_CTA_REF').every((campo) => f.campos[campo].trim());
      });
      const prioridade = (f: Fonte) => f.cnpj === cnpj ? 0 : f.cnpj === '' ? 1 : 2;
      const comparar = (a: Fonte, b: Fonte) => prioridade(a) - prioridade(b) ||
        Math.abs(mes(a.periodo) - mes(e.periodo)) - Math.abs(mes(b.periodo) - mes(e.periodo)) ||
        a.periodo.localeCompare(b.periodo) || spedParaIso(b.campos.DT_ALT).localeCompare(spedParaIso(a.campos.DT_ALT));
      validos.sort(comparar);
      const origem = validos[0];
      const chaveNova = origem && chaveConta0500(codigo, origem.campos.DT_ALT, origem.campos.COD_CTA_REF);
      const conflito = origem && validos.some((f) => comparar(origem, f) === 0 &&
        camposComparados.some((campo) => f.campos[campo] !== origem.campos[campo]));
      if (!pai || !cnpj || !origem || conflito || chaves.has(chaveNova!)) {
        const motivo = !cnpj ? 'Estabelecimento do documento não identificado.' : !pai ? 'Bloco 0 indisponível.' :
          conflito ? 'Cadastros de origem divergentes para o mesmo código.' :
          origem ? 'A cópia repetiria a chave 0500 de outro estabelecimento no mesmo arquivo.' :
          candidatos.length ? 'Cadastro de origem incompleto ou com data posterior ao período.' : 'Código não encontrado no plano de contas da empresa.';
        pendencias.push({ periodo: e.periodo, cnpj, arquivo: e.nomeArquivo, codigo, registros: [...registros].join(', '), ocorrencias, motivo });
        continue;
      }
      const conta = novoRegistro('0500', { ...origem.campos, COD_CTA: codigo, CNPJ_EST: origem.cnpj ? cnpj : '' });
      conta.cadastroAvulso = true;
      chaves.add(chaveNova!);
      existentes.add(get(conta, 'CNPJ_EST') + '|' + codigo);
      inclusoes.push({ e, pai, conta });
    }
  }

  if (inclusoes.length) executar('Análise Contas', () => {
    for (const { e, pai, conta } of inclusoes) inserir(e, pai, conta);
  });
  return { incluidas: inclusoes.length, pendencias };
}
