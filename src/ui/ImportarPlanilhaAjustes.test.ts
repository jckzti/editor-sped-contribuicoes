import { expect, it } from 'vitest';
import { get, inserirFilho, listar, novoRegistro, type Escrituracao } from '../core/modelo';
import { gravarAjuste } from './ajustesBlocoM';
import { prepararPlanilhaAjustes } from './ImportarPlanilhaAjustes';

it.each([
  ['M110', 'M100', 'COD_CRED', 'PIS', '101'],
  ['M510', 'M500', 'COD_CRED', 'COFINS', '101'],
  ['M220', 'M210', 'COD_CONT', 'PIS', '01'],
  ['M620', 'M610', 'COD_CONT', 'COFINS', '01'],
] as const)('vincula os ajustes %s, revisa pendências e evita duplicidade ao repetir a importação', (reg, tipoPai, campoTipo, tributo, tipo) => {
  const raiz = novoRegistro('0000');
  const bloco = novoRegistro('M001', { IND_MOV: '0' });
  inserirFilho(raiz, bloco);
  const pai = novoRegistro(tipoPai, { [campoTipo]: tipo, ['ALIQ_' + tributo]: '1,65', [campoTipo === 'COD_CRED' ? 'VL_CRED' : 'VL_CONT_APUR']: '100' });
  inserirFilho(bloco, pai);
  inserirFilho(bloco, novoRegistro(tipoPai, { [campoTipo]: tipo, ['ALIQ_' + tributo]: '2,2' }));
  const e: Escrituracao = { id: reg, cnpj: '11111111000111', periodo: '202601', raiz, avisos: [], alterada: false,
    nomeArquivo: 'teste.txt', nome: 'Empresa teste', dtIni: '01012026', dtFim: '31012026', assinaturaRemovida: false, quebraLinha: '\n' };
  const titulos = [campoTipo, 'ALIQUOTA', 'IND_AJ', 'VL_AJ', 'COD_AJ', 'DT_REF', 'NUM_DOC'];
  const linhas = ['1.65%', '1.65%', '2.9'].map((aliquota, i) => ({
    linha: i + 2, campos: [tipo, aliquota, '0', '10,25', '03', '', 'PROC-123'],
    datas: new Map([[5, '2026-01-31']]), numeros: new Set<number>(),
  }));
  const mapa = Object.fromEntries(titulos.map((c, i) => [c, i]));
  const preparar = () => prepararPlanilhaAjustes(e, reg, { titulos, linhas }, mapa);
  const fevereiro = { ...e, id: 'fev', periodo: '202602' };
  const outraEmpresa = { ...fevereiro, id: 'outra', cnpj: '22222222000122' };
  const porPeriodo = prepararPlanilhaAjustes(e, reg, {
    titulos: [...titulos, 'Período'],
    linhas: linhas.map((l, i) => ({ ...l, campos: [...l.campos, ['01/02/2026', '202603', '2026-04'][i]] })),
  }, { ...mapa, periodo: titulos.length }, [e, fevereiro, outraEmpresa]);
  expect(porPeriodo[0].destino).toBe(fevereiro);
  expect(porPeriodo[1].erro).toMatch(/período válido/);
  expect(porPeriodo[2].erro).toMatch(/período não está aberto/);
  const [apto, duplicado, semPai] = preparar();
  expect(apto.pai).toBe(pai);
  expect(apto.proposta?.dados).toMatchObject({ DT_REF: '31012026', NUM_DOC: 'PROC-123' });
  expect(duplicado.erro).toMatch(/repetido/);
  expect(semPai.erro).toMatch(/não encontrado/);
  gravarAjuste(e, pai, apto.proposta!.dados);
  expect(listar(e, reg)).toHaveLength(1);
  expect(get(pai, 'VL_AJUS_REDUC')).toBe('10,25');
  expect(preparar()[0].erro).toMatch(/já escriturado/);
  inserirFilho(bloco, novoRegistro(tipoPai, { [campoTipo]: tipo, ['ALIQ_' + tributo]: '1,6500' }));
  expect(preparar()[0].erro).toMatch(/Mais de um registro pai/);
});
