import { expect, it, vi } from 'vitest';
import { aplicarMapeamentoNomeado, excluirMapeamentoNomeado, lerMapeamentosNomeados, salvarMapeamentoNomeado } from './mapeamentosPlanilha';

it('salva, recupera, renomeia e edita mapeamentos pelo mesmo identificador', () => {
  const dados = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => dados.set(chave, valor),
  });
  try {
    const titulos = ['Chave', 'Item', 'Valor'];
    const mapa = ['C100.CHV_NFE', 'C170.NUM_ITEM', 'C170.VL_ITEM'];
    const { salvo } = salvarMapeamentoNomeado('', '  ERP A  ', titulos, mapa);
    expect(lerMapeamentosNomeados()).toEqual([{ ...salvo, nome: 'ERP A' }]);
    expect(() => salvarMapeamentoNomeado('', 'erp a', titulos, mapa)).toThrow(/esse nome/);
    const editado = salvarMapeamentoNomeado(salvo.id, 'ERP A revisado', titulos, ['C100.CHV_NFE', 'C170.NUM_ITEM', '']);
    expect(lerMapeamentosNomeados()).toEqual(editado.lista);
    expect(editado.lista).toHaveLength(1);
    expect(editado.salvo).toMatchObject({ id: salvo.id, nome: 'ERP A revisado', mapa: ['C100.CHV_NFE', 'C170.NUM_ITEM', ''] });
    const outro = salvarMapeamentoNomeado('', 'ERP B', titulos, mapa).salvo;
    dados.set('sped:mapa-c100-c170:' + JSON.stringify(titulos), JSON.stringify(mapa));
    expect(excluirMapeamentoNomeado(salvo.id)).toEqual([outro]);
    expect(lerMapeamentosNomeados()).toEqual([outro]);
    expect(dados.get('sped:mapa-c100-c170:' + JSON.stringify(titulos))).toBe(JSON.stringify(mapa));
  } finally {
    vi.unstubAllGlobals();
  }
});

it('recupera colunas reordenadas pelo título e deixa títulos ambíguos sem vínculo', () => {
  const modelo = { id: 'teste', nome: 'ERP', titulos: ['Chave', 'Item', 'Valor'], mapa: ['C100.CHV_NFE', 'C170.NUM_ITEM', 'C170.VL_ITEM'] };
  expect(aplicarMapeamentoNomeado(modelo, ['Valor', 'Item', 'Outra', 'Chave'])).toEqual([
    'C170.VL_ITEM', 'C170.NUM_ITEM', '', 'C100.CHV_NFE',
  ]);
  expect(aplicarMapeamentoNomeado(modelo, ['Item', 'Valor', 'Valor'])).toEqual(['C170.NUM_ITEM', '', '']);
});
