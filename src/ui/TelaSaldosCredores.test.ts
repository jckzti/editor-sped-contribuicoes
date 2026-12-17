import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { novoRegistro, type Escrituracao } from '../core/modelo';
import { FormularioSaldo } from './TelaSaldosCredores';

it.each(['1100', '1500'] as const)('mostra o desconto do próprio mês na linha correta do %s', (tributo) => {
  const e = { periodo: '202301', cnpj: '11111111000111' } as Escrituracao;
  const render = (periodo: string) => renderToStaticMarkup(createElement(FormularioSaldo, {
    e, tributo, registro: novoRegistro(tributo, {
      PER_APU_CRED: periodo, VL_CRED_APU: '5000,00',
      VL_CRED_DESC_PA_ANT: '2312,45', VL_CRED_DESC_EFD: '100,00',
    }), aoFechar: () => {}, mudou: () => {},
  }));
  const proprio = render('012023');
  expect(proprio).toContain('<output id="saldo-VL_CRED_DESC_PA_ANT">—</output>');
  expect(proprio).toMatch(/id="saldo-VL_CRED_DESC_EFD"[^>]*value="2412,45"/);
  const anterior = render('122022');
  expect(anterior).toMatch(/id="saldo-VL_CRED_DESC_PA_ANT"[^>]*value="2312,45"/);
  expect(anterior).toMatch(/id="saldo-VL_CRED_DESC_EFD"[^>]*value="100,00"/);
});
