import { describe, expect, it } from 'vitest';
import { colunas, linhasDe, somar, totaisVazios, TIPOS_LINHA_CADASTRO, TIPOS_LINHA_DOCUMENTO } from '../core/linhas';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { formTributacaoVazio, formTributacaoVazia, montarAcaoTributacao, paraFormTributacao, resumirAcao } from './acoes';
import { COLUNAS_CALCULADAS, colunasPadrao, mesAnoLegivel } from './celulas';
import { ROTULO_TIPO, totalDaColuna } from './formato';

describe('tipos de linha novos (serviço, imobilizado, cadastros)', () => {
  it('cada tipo novo tem rótulo e colunas padrão que existem no catálogo do motor', () => {
    for (const t of [...TIPOS_LINHA_DOCUMENTO, ...TIPOS_LINHA_CADASTRO]) {
      expect(ROTULO_TIPO[t]).toBeTruthy();
      const ids = new Set(colunas(t).map((c) => c.id));
      const padrao = colunasPadrao(t);
      if (t === 'unidade') expect(padrao).toEqual(['periodo', 'origemInclusao', 'cnpjEstab', '0190.UNID', '0190.DESCR']);
      else expect(padrao.length).toBeGreaterThan(5);
      expect(padrao.every((id) => ids.has(id))).toBe(true);
    }
  });

  it('as colunas calculadas do imobilizado existem e não incluem dado de entrada', () => {
    for (const t of ['imobDepreciacao', 'imobAquisicao'] as const) {
      const ids = new Set(colunas(t).map((c) => c.id));
      for (const id of Object.keys(COLUNAS_CALCULADAS[t]!)) expect(ids.has(id)).toBe(true);
    }
    expect(COLUNAS_CALCULADAS.imobDepreciacao!['F120.VL_OPER_DEP']).toBeUndefined();
    expect(COLUNAS_CALCULADAS.imobAquisicao!['F130.VL_BC_CRED']).toMatch(/aquisição − parcela/);
  });

  it('mês de aquisição MMAAAA aparece como MM/AAAA', () => {
    expect(mesAnoLegivel('032025')).toBe('03/2025');
    expect(mesAnoLegivel('')).toBe('');
  });

  it('o rodapé soma o encargo (F120) e a aquisição (F130) como valor do item', () => {
    const t = { ...totaisVazios(), valorItem: 4800000 };
    expect(totalDaColuna('F120.VL_OPER_DEP', t, 'periodo')).toBe('48.000,00');
    expect(totalDaColuna('F130.VL_OPER_AQUIS', t, 'periodo')).toBe('48.000,00');
  });
});

describe('origem do crédito (IND_ORIG_CRED) no formulário de tributação', () => {
  it('vai para a ação só quando escolhida, e volta no editor de regras', () => {
    expect(montarAcaoTributacao(formTributacaoVazio()).indOrigCred).toBeUndefined();
    const f = { ...formTributacaoVazio(), indOrigCred: '1' as const };
    expect(formTributacaoVazia(f)).toBe(false);
    const a = montarAcaoTributacao(f);
    expect(a.indOrigCred).toBe('1');
    expect(paraFormTributacao(a).indOrigCred).toBe('1');
    expect(resumirAcao('servico', a)).toContain('origem do crédito importação');
  });
});

it('soma valor, desconto e os quatro campos do PIS e Cofins das linhas filtradas do C175', () => {
  const raiz = novoRegistro('0000');
  const bloco = novoRegistro('C001');
  const estab = novoRegistro('C010', { CNPJ: '11111111000111' });
  const nota = novoRegistro('C100', { COD_MOD: '65' });
  inserirFilho(raiz, bloco);
  inserirFilho(bloco, estab);
  inserirFilho(estab, nota);
  inserirFilho(nota, novoRegistro('C175', { VL_OPR: '100', VL_DESC: '10', VL_BC_PIS: '89,43', VL_PIS: '1,48', VL_BC_COFINS: '89,43', VL_COFINS: '6,80' }));
  inserirFilho(nota, novoRegistro('C175', { VL_OPR: '12', VL_BC_PIS: '12', VL_PIS: '0,20', VL_BC_COFINS: '12', VL_COFINS: '0,91' }));
  inserirFilho(nota, novoRegistro('C175', { VL_OPR: '99', VL_BC_PIS: '99', VL_PIS: '1,63', VL_BC_COFINS: '99', VL_COFINS: '7,52' }));
  const e = { raiz } as Escrituracao;
  const linhas = linhasDe(e, 'nfce');
  expect(linhas).toHaveLength(3);
  const t = somar(linhas.slice(0, 2));
  expect(t).toMatchObject({ linhas: 2, valorItem: 11200, desconto: 1000, basePis: 10143, valorPis: 168, baseCofins: 10143, valorCofins: 771 });
  for (const [campo, valor] of Object.entries({ VL_OPR: '112,00', VL_DESC: '10,00', VL_BC_PIS: '101,43', VL_PIS: '1,68', VL_BC_COFINS: '101,43', VL_COFINS: '7,71' })) {
    expect(totalDaColuna('C175.' + campo, t, 'periodo')).toBe(valor);
  }
});