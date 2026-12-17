import { expect, it } from 'vitest';
import { indices } from '../core/cadastros';
import { get, inserirFilho, listar, novoRegistro, type Escrituracao } from '../core/modelo';
import { analisarItens, copiarItensConfirmados, fontesItens } from './analiseItens';

function montar(periodo: string, estabelecimento: string, descricao?: string) {
  const raiz = novoRegistro('0000');
  const bloco0 = novoRegistro('0001');
  const cadastro = novoRegistro('0140', { CNPJ: estabelecimento });
  inserirFilho(raiz, bloco0);
  inserirFilho(bloco0, cadastro);
  const blocoC = novoRegistro('C001');
  const c010 = novoRegistro('C010', { CNPJ: estabelecimento });
  const nota = novoRegistro('C100');
  inserirFilho(raiz, blocoC);
  inserirFilho(blocoC, c010);
  inserirFilho(c010, nota);
  inserirFilho(nota, novoRegistro('C170', { COD_ITEM: '0000045' }));
  inserirFilho(nota, novoRegistro('C170', { COD_ITEM: '0000045' }));
  if (descricao) {
    inserirFilho(cadastro, novoRegistro('0190', { UNID: 'KG', DESCR: 'Quilograma' }));
    inserirFilho(cadastro, novoRegistro('0200', { COD_ITEM: '0000045', DESCR_ITEM: descricao, UNID_INV: 'KG', TIPO_ITEM: '00' }));
  }
  return { id: periodo + estabelecimento, periodo, cnpj: estabelecimento, raiz, avisos: [], alterada: false,
    nomeArquivo: 'teste.txt', nome: 'Empresa teste', dtIni: '01012026', dtFim: '31012026', assinaturaRemovida: false, quebraLinha: '\n' } satisfies Escrituracao;
}

it('agrupa a falta por código e estabelecimento e só copia a origem autorizada', () => {
  const e = montar('202601', '11111111000111');
  const filial = montar('202601', '11111111000211', 'Produto da filial');
  const anterior = montar('202512', e.cnpj, 'Produto do mês anterior');
  const outra = montar('202512', '22222222000111', 'Produto de outra empresa');
  const [pendencia] = analisarItens([e, filial], [...fontesItens(anterior), ...fontesItens(outra)]);
  expect(pendencia.origens.map((f) => f.item.DESCR_ITEM)).toEqual(['Produto da filial', 'Produto do mês anterior']);
  expect(indices(e).estabs.get(e.cnpj)?.item.size).toBe(0);
  expect(copiarItensConfirmados([{ pendencia, origem: pendencia.origens[1] }])).toBe(1);
  const destino = indices(e).estabs.get(e.cnpj)!;
  expect(get(destino.item.get('0000045')!, 'DESCR_ITEM')).toBe('Produto do mês anterior');
  expect(destino.unid.has('KG')).toBe(true);
  expect(copiarItensConfirmados([{ pendencia, origem: pendencia.origens[1] }])).toBe(0);
  expect(analisarItens([e, filial], fontesItens(anterior))).toEqual([]);
});

it('analisa o 0150 por estabelecimento e copia somente o participante escolhido', () => {
  const e = montar('202601', '11111111000111');
  const filial = montar('202601', '11111111000211');
  const anterior = montar('202512', e.cnpj);
  for (const [origem, nome] of [[filial, 'Fornecedor da filial'], [anterior, 'Fornecedor anterior']] as const) {
    const pai = listar(origem, '0140')[0];
    inserirFilho(pai, novoRegistro('0150', { COD_PART: 'P0045', NOME: nome, COD_PAIS: '1058' }));
  }
  const c010 = novoRegistro('C010', { CNPJ: e.cnpj });
  inserirFilho(e.raiz.filhos.find((r) => r.reg === 'C001')!, c010);
  inserirFilho(c010, novoRegistro('C100', { COD_PART: 'P0045' }));
  inserirFilho(c010, novoRegistro('C100', { COD_PART: 'P0045' }));
  const pendencias = analisarItens([e, filial], fontesItens(anterior, '0150'), '0150');
  expect(pendencias).toHaveLength(1);
  const [pendencia] = pendencias;
  expect(pendencia.origens.map((f) => f.item.NOME)).toEqual(['Fornecedor da filial', 'Fornecedor anterior']);
  expect(indices(e).estabs.get(e.cnpj)?.part.size).toBe(0);
  expect(copiarItensConfirmados([{ pendencia, origem: pendencia.origens[1] }])).toBe(1);
  expect(get(indices(e).estabs.get(e.cnpj)!.part.get('P0045')!, 'NOME')).toBe('Fornecedor anterior');
  expect(analisarItens([e, filial], fontesItens(anterior, '0150'), '0150')).toEqual([]);
});

it('encontra unidades usadas nos documentos e no 0200 e copia apenas a origem confirmada', () => {
  const e = montar('202601', '11111111000111');
  const filial = montar('202601', '11111111000211');
  const anterior = montar('202512', e.cnpj);
  inserirFilho(listar(e, 'C100')[0], novoRegistro('C170', { UNID: 'CX' }));
  const produto = novoRegistro('0200', { COD_ITEM: 'P1', UNID_INV: 'KG' });
  delete produto.estado;
  inserirFilho(listar(e, '0140')[0], produto);
  inserirFilho(listar(filial, '0140')[0], novoRegistro('0190', { UNID: 'CX', DESCR: 'Caixa de 12 unidades' }));
  inserirFilho(listar(anterior, '0140')[0], novoRegistro('0190', { UNID: 'CX', DESCR: 'Caixa de 24 unidades' }));
  const fontes = fontesItens(anterior, '0190');
  const pendencias = analisarItens([e, filial], fontes, '0190');
  expect(pendencias.map((p) => p.codigo)).toEqual(['KG', 'CX']);
  expect(pendencias[0].origens).toEqual([]);
  const pendencia = pendencias[1];
  expect(pendencia.origens).toHaveLength(2);
  expect(listar(e, '0190')).toHaveLength(0);
  expect(copiarItensConfirmados([{ pendencia, origem: pendencia.origens[1] }])).toBe(1);
  expect(listar(e, '0190').map((r) => [get(r, 'UNID'), get(r, 'DESCR')])).toEqual([['CX', 'Caixa de 24 unidades']]);
  expect(analisarItens([e, filial], fontes, '0190').map((p) => p.codigo)).toEqual(['KG']);
});
