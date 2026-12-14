import { expect, it } from 'vitest';
import { get, inserirFilho, listar, novoRegistro, type Escrituracao } from '../core/modelo';
import { desfazer, limparHistorico } from '../core/operacao';
import { analisarContas, fontesContas } from './analiseContas';

const matriz = '12345678000100';
const filial = '12345678000200';

function arquivo(periodo: string, cnpj = matriz): Escrituracao {
  const raiz = novoRegistro('0000');
  inserirFilho(raiz, novoRegistro('0001'));
  return { id: cnpj + periodo, periodo, cnpj, raiz, dtFim: '28' + periodo.slice(4) + periodo.slice(0, 4),
    dtIni: '', nome: 'Teste', nomeArquivo: 'teste.txt', assinaturaRemovida: false, quebraLinha: '\n', avisos: [], alterada: false };
}

function conta(e: Escrituracao, codigo: string, cnpj: string, data = '01012026') {
  inserirFilho(listar(e, '0001')[0], novoRegistro('0500', {
    COD_CTA: codigo, CNPJ_EST: cnpj, DT_ALT: data, COD_NAT_CC: '04', IND_CTA: 'A', NIVEL: '3', NOME_CTA: 'Despesas',
  }));
}

it('preenche contas por estabelecimento, consulta fontes fechadas e agrupa códigos pendentes', () => {
  limparHistorico();
  const atual = arquivo('202602');
  const anterior = arquivo('202601');
  const alheio = arquivo('876543', '87654321000100');
  const estab = novoRegistro('F010', { CNPJ: filial });
  inserirFilho(atual.raiz, estab);
  for (const [reg, codigo] of [['F100', '0007'], ['F120', '0007'], ['F130', '0099'], ['F100', '0099'], ['F120', '0123']]) {
    inserirFilho(estab, novoRegistro(reg, { COD_CTA: codigo }));
  }
  conta(anterior, '0007', matriz);
  conta(alheio, '0099', '');
  conta(atual, '0123', '');
  const fontes = [...fontesContas(anterior), ...fontesContas(alheio)];
  const resultado = analisarContas([atual], fontes);
  expect(resultado.incluidas).toBe(1);
  expect(resultado.pendencias).toEqual([expect.objectContaining({ codigo: '0099', cnpj: filial, ocorrencias: 2 })]);
  expect(listar(atual, '0500').map((r) => [get(r, 'COD_CTA'), get(r, 'CNPJ_EST')])).toEqual([['0123', ''], ['0007', filial]]);
  expect(analisarContas([atual], fontes).incluidas).toBe(0);
  expect(listar(anterior, '0500')).toHaveLength(1);
  desfazer();
  expect(listar(atual, '0500')).toHaveLength(1);
});
