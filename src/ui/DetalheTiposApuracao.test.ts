import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { inserirFilho, novoRegistro, type Escrituracao } from '../core/modelo';
import { DetalheTiposApuracao } from './DetalheTiposApuracao';

it.each([['pis', 'M200', 'M210'], ['cofins', 'M600', 'M610']] as const)(
  'mostra os descontos e o saldo do %s sem duplicar valores consolidados',
  (tributo, resumo, detalhe) => {
    const raiz = novoRegistro('0000');
    const e = { raiz, periodo: '202301' } as Escrituracao;
    const consolidado = novoRegistro(resumo, {
      VL_TOT_CRED_DESC: '10091,54', VL_TOT_CRED_DESC_ANT: '102,45',
      VL_CONT_NC_REC: '0', VL_TOT_CONT_REC: '0',
    });
    inserirFilho(raiz, consolidado);
    inserirFilho(consolidado, novoRegistro(detalhe, { COD_CONT: '01', VL_CONT_APUR: '10193,99' }));
    const render = () => renderToStaticMarkup(createElement(DetalheTiposApuracao, { e, tributo, mudou: () => {} }))
      .split('Débito por tipo')[1];
    const unico = render();
    expect(unico).toContain('no próprio mês</span>');
    expect(unico).toContain('de meses anteriores</span>');
    expect(unico.split('<tbody>')[1].split('</tbody>')[0]).toContain('10.091,54</td><td class="num">102,45</td><td class="num">0,00');
    inserirFilho(consolidado, novoRegistro(detalhe, { COD_CONT: '02' }));
    const varios = render();
    expect(varios.split('<tbody>')[1].split('</tbody>')[0]).not.toContain('102,45');
    expect(varios.split('<tfoot>')[1]).toContain('10.091,54</td><td class="num">102,45</td><td class="num">0,00');
  },
);
