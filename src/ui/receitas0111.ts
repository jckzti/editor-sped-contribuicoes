import { aliquotasDiferenciadas, codigoReceitaMista } from '../core/apuracao/misto';
import { COFINS, PIS } from '../core/apuracao/tributos';
import { aliqEsc, SITUACOES_FORA } from '../core/apuracao/util';
import { paraEscala, deEscala } from '../core/dec';
import catalogoCfop from './cfopCatalogo.json';
import { indices } from '../core/cadastros';
import { get, listar, type Escrituracao, type Registro } from '../core/modelo';

const TRIBUTADOS = new Set(['01', '02', '03', '05']);
const NAO_TRIBUTADOS = new Set(['04', '06', '07', '08', '09']);
// CFOPs inequívocos de venda. Demais saídas exigem conferência da natureza da receita.
const VENDAS = /^(?:[56](?:10[1-6]|109|110|40[1-5])|710[12])$/;

// Saídas em transferência, inclusive para depósito, sem venda.
const TRANSFERENCIAS = /^[56](?:15[1-356]|40[89]|55[27]|65[89])$/;

const DEVOLUCOES_COMPRA = new Set([
  ...Object.entries(catalogoCfop.codigos).filter(([, descricao]) => /^Devolução de compras?\b/.test(descricao)).map(([cfop]) => cfop),
  // Ativo imobilizado e uso ou consumo com substituição tributária.
  '5412', '5413', '6412', '6413',
]);

// Circulação física, retornos e lançamentos sem receita própria. Operações
// genéricas ou com possível faturamento permanecem sujeitas à conferência.
const SEM_RECEITA = new Set([
  '5205', '5206', '5207', '5208', '5209', '6205', '6206', '6207', '6208', '6209',
  '7205', '7206', '7207',
  ...['5', '6'].flatMap((prefixo) => [
    '414', '415', '451', '452', '453', '454', '455', '503', '504', '505',
    '554', '555', '657', '663', '664', '665', '666',
    '901', '902', '903', '904', '905', '906', '907', '908', '909', '910',
    '911', '912', '913', '914', '915', '916', '917', '918', '919',
    '920', '921', '924', '925', '931', '934',
  ].map((sufixo) => prefixo + sufixo)),
  '5601', '5602', '5605', '5606', '5926', '5927', '7930',
]);

export type Pendencia0111 = { nota: Registro; motivos: string[] };

export class ErroReceitas0111 extends Error {
  constructor(public pendencias: Pendencia0111[]) {
    super(pendencias.map(({ nota, motivos }) => nota.reg + ' ' + (get(nota, 'NUM_DOC') || 'sem número') + ': ' + motivos.join(' · ')).join('\n'));
  }
}

export function calcularReceitas0111(e: Escrituracao, misto: boolean): string[] {
  const parcelas = [0n, 0n, 0n, 0n];
  const diferenciadasPis = misto ? aliquotasDiferenciadas(e, PIS) : new Map<bigint, string>();
  const diferenciadasCofins = misto ? aliquotasDiferenciadas(e, COFINS) : new Map<bigint, string>();
  let itens = 0;
  const pendencias: Pendencia0111[] = [];
  for (const pai of ['C100', 'A100'] as const) {
    for (const doc of listar(e, pai)) {
      if (get(doc, 'IND_OPER') !== '1' || SITUACOES_FORA.has(get(doc, 'COD_SIT'))) continue;
      const motivos = new Set<string>();
      const falha = (mensagem: string) => motivos.add(mensagem);
      const filho = pai === 'A100' ? 'A170' : get(doc, 'COD_MOD') === '65' ? 'C175' : 'C170';
      const filhos = doc.filhos.filter((r) => r.reg === filho);
      if (!filhos.length) falha('faltam itens ' + filho + ' para compor a receita.');
      const participante = pai === 'A100' && doc.pai && indices(e).estabs.get(get(doc.pai, 'CNPJ'))?.part.get(get(doc, 'COD_PART'));
      if (pai === 'A100' && (!participante || get(participante, 'COD_PAIS').replace(/^0+/, '') !== '1058')) {
        falha('confira se a receita de serviços é de mercado interno ou exportação.');
      }
      for (const item of filhos) {
        const cfop = pai === 'C100' ? get(item, 'CFOP') : '';
        // Desconsidera operações sem receita antes de conferir CST e valores.
        if (SEM_RECEITA.has(cfop) || DEVOLUCOES_COMPRA.has(cfop) || TRANSFERENCIAS.test(cfop)) {
          itens++;
          continue;
        }
        if (pai === 'C100' && !VENDAS.test(cfop)) {
          falha('confira a natureza da receita do CFOP ' + (cfop || 'em branco') + '.');
          continue;
        }
        const grupo = grupoReceita(item, cfop, misto, diferenciadasPis, diferenciadasCofins);
        if (grupo === undefined) {
          falha('CST ou regime de PIS/Pasep e Cofins sem enquadramento seguro.');
          continue;
        }
        const valor = get(item, filho === 'C175' ? 'VL_OPR' : 'VL_ITEM');
        if (!valor || !/^\d+(?:[,.]\d{1,2})?$/.test(valor)) {
          falha('valor do item inválido para o cálculo.');
          continue;
        }
        parcelas[grupo] += paraEscala(valor, 2);
        itens++;
      }
      if (motivos.size) pendencias.push({ nota: doc, motivos: [...motivos] });
    }
  }
  if (pendencias.length) throw new ErroReceitas0111(pendencias);
  if (!itens) throw new Error('Não há itens de saídas C170, C175 ou A170 para propor a receita do período.');
  return parcelas.map((valor) => deEscala(valor, 2));
}

function grupoReceita(item: Registro, cfop: string, misto: boolean, pis: Map<bigint, string>, cofins: Map<bigint, string>) {
  const cstPis = get(item, 'CST_PIS');
  const cstCofins = get(item, 'CST_COFINS');
  const trib = TRIBUTADOS.has(cstPis) && TRIBUTADOS.has(cstCofins);
  const nt = NAO_TRIBUTADOS.has(cstPis) && NAO_TRIBUTADOS.has(cstCofins);
  if (!trib && !nt) return undefined;
  if (misto) {
    const codigoPis = codigoReceitaMista({ cst: cstPis, aliq: aliqEsc(get(item, 'ALIQ_PIS')) }, PIS, pis);
    const codigoCofins = codigoReceitaMista({ cst: cstCofins, aliq: aliqEsc(get(item, 'ALIQ_COFINS')) }, COFINS, cofins);
    if (!codigoPis || !codigoCofins || codigoPis[0] !== codigoCofins[0]) return undefined;
    if (codigoPis.startsWith('5')) return 3;
  }
  if (cfop.startsWith('7')) return 2;
  return trib ? 0 : 1;
}
