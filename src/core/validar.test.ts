import { expect, it } from 'vitest';
import { idx, inserirFilho, novoRegistro, type Escrituracao, type OrigemInclusao } from './modelo';
import { validar } from './validar';

function nota(modelo: string, comC175: boolean, origem?: OrigemInclusao) {
  const raiz = novoRegistro('0000');
  const doc = novoRegistro('C100', { IND_OPER: '1', IND_EMIT: '0', COD_MOD: modelo, COD_SIT: '00', NUM_DOC: '1', DT_DOC: '01012025' });
  doc.origemInclusao = origem;
  inserirFilho(raiz, doc);
  if (comC175) inserirFilho(doc, novoRegistro('C175'));
  const e = { raiz, cnpj: '11111111000111', dtIni: '01012025', dtFim: '31012025' } as Escrituracao;
  return { e, doc };
}

it.each([undefined, 'sped-fiscal', 'manual', 'excel'] as const)('dispensa COD_PART da NFC-e com C175, origem %s', (origem) => {
  const { e, doc } = nota('65', true, origem);
  for (const estado of ['original', 'novo', 'editado'] as const) {
    doc.estado = estado;
    expect(validar(e).filter((a) => a.registro === doc && a.codigo === 'OBRIGATORIO' && a.mensagem.includes('COD_PART'))).toEqual([]);
  }
});

it.each([['55', true], ['65', false]] as const)('mantém a exigência nos demais documentos: modelo %s, C175 %s', (modelo, comC175) => {
  const { e, doc } = nota(modelo, comC175);
  expect(validar(e).some((a) => a.registro === doc && a.codigo === 'OBRIGATORIO' && a.mensagem.includes('COD_PART'))).toBe(true);
});

it('continua validando os outros campos obrigatórios da NFC-e', () => {
  const { e, doc } = nota('65', true);
  doc.campos[idx('C100', 'NUM_DOC')] = '';
  expect(validar(e).some((a) => a.registro === doc && a.codigo === 'OBRIGATORIO' && a.mensagem.includes('NUM_DOC'))).toBe(true);
});