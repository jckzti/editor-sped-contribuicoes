import { expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { abrirPlanilhaPropria, lerFolhaPropria } from './planilhaPropria';
import { prepararPlanilhaSaldo } from './ImportarPlanilhaSaldo';

it('importa um Excel com inclusão, alteração parcial e pendências por linha', () => {
  const raiz = novoRegistro('0000');
  const bloco = novoRegistro('1001');
  inserirFilho(raiz, bloco);
  const r = novoRegistro('1500', {
    PER_APU_CRED: '092026', ORIG_CRED: '01', COD_CRED: '101',
    VL_CRED_APU: '100', VL_CRED_DESC_PA_ANT: '20', VL_CRED_PER_EFD: '10',
  });
  inserirFilho(bloco, r);
  const e = { raiz, periodo: '202610' } as Escrituracao;
  const titulos = ['PER_APU_CRED', 'ORIG_CRED', 'COD_CRED', 'VL_CRED_APU', 'VL_CRED_DESC_PA_ANT', 'VL_CRED_DESC_EFD'];
  const pasta = utils.book_new();
  utils.book_append_sheet(pasta, utils.aoa_to_sheet([
    titulos,
    ['09/2026', 1, 101, '', '', 15],
    ['10/2026', 1, 201, 200, 0, 50],
    ['10/2026', 1, 201, 200, 0, 70],
    ['11/2026', 1, 201, 200, 0, 50],
  ]), 'Créditos');
  const folha = lerFolhaPropria(abrirPlanilhaPropria(write(pasta, { type: 'array', bookType: 'xlsx' })), 'Créditos');
  const mapa = Object.fromEntries(titulos.map((c, i) => [c, i]));
  const previa = prepararPlanilhaSaldo(e, '1500', folha, mapa);
  expect(previa[0]).toMatchObject({ existente: r, campos: { VL_CRED_PER_EFD: '10', SLD_CRED_FIM: '55' } });
  expect(previa[1]).toMatchObject({ campos: { PER_APU_CRED: '102026', SLD_CRED_FIM: '150' } });
  expect(previa[2].erro).toMatch(/repetido/);
  expect(previa[3].erro).toMatch(/período/);
  expect(bloco.filhos).toEqual([r]);
});
