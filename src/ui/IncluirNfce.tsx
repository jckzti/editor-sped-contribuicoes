import { useMemo, useState } from 'react';
import { get, type Escrituracao } from '../core/modelo';
import { executar } from '../core/operacao';
import { Dialogo } from './Dialogo';
import { Campos, CST_PIS_COFINS } from './IncluirRegistro';
import type { Valores } from './inclusaoManual';
import { inserirC175, montarC175, notasNfce } from './nfce';

const CALCULOS = ['PIS', 'COFINS'].map((t) => ({ base: 'VL_BC_' + t, aliquota: 'ALIQ_' + t, valor: 'VL_' + t }));

const camposTributo = (t: string) => [
  ['CST_' + t, t === 'COFINS' ? 'CST *' : 'CST', CST_PIS_COFINS],
  ['VL_BC_' + t, 'Base de cálculo'], ['ALIQ_' + t, 'Alíquota (%)'],
  ['QUANT_BC_' + t, 'Base em quantidade'], ['ALIQ_' + t + '_QUANT', 'Alíquota por unidade (R$)'],
  ['VL_' + t, 'Valor'],
];

export function IncluirNfce({ escrituracoes, aoFechar, aoIncluir }: {
  escrituracoes: Escrituracao[]; aoFechar: () => void; aoIncluir: () => void;
}) {
  const notas = useMemo(() => notasNfce(escrituracoes), [escrituracoes]);
  const [indice, setIndice] = useState('');
  const [campos, setCampos] = useState<Valores>({});
  const [erro, setErro] = useState('');
  const incluir = () => {
    try {
      const { e, nota } = notas[Number(indice)];
      const registro = montarC175(campos);
      registro.origemInclusao = 'manual';
      executar('Incluir NFC-e (C175)', () => inserirC175(e, nota, registro));
      aoIncluir();
    } catch (e) { setErro((e as Error).message); }
  };
  return <Dialogo titulo="Incluir NFC-e (C175)" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button onClick={aoFechar}>Cancelar</button>
    <button className="primario" disabled={!indice} onClick={incluir}>Confirmar inclusão</button>
  </>}>
    {!!notas.length ? <>
      <div className="inclusao-campos"><label>NFC-e já escriturada (C100, modelo 65)
        <select value={indice} onChange={(ev) => setIndice(ev.currentTarget.value)}>
          <option value="">Selecione</option>
          {notas.map(({ nota, periodo, cnpj, chave }, i) => <option key={i} value={i}>
            {periodo} · {cnpj} · Nº {get(nota, 'NUM_DOC')} · Série {get(nota, 'SER')} {chave && '· ' + chave}
          </option>)}
        </select>
      </label></div>
      <Campos campos={[[ 'CFOP', 'CFOP *'], ['VL_OPR', 'Valor da operação *'], ['VL_DESC', 'Desconto']]} valores={campos} mudar={setCampos} />
      <fieldset><legend>PIS/Pasep</legend><Campos campos={camposTributo('PIS')} valores={campos} mudar={setCampos} calculos={CALCULOS} /></fieldset>
      <fieldset><legend>Cofins</legend><Campos campos={camposTributo('COFINS')} valores={campos} mudar={setCampos} calculos={CALCULOS} /></fieldset>
      <Campos campos={[[ 'COD_CTA', 'Conta contábil'], ['INFO_COMPL', 'Informação complementar']]} valores={campos} mudar={setCampos} />
    </> : <p>Não há NFC-e (C100, modelo 65) nos períodos abertos para vincular o C175.</p>}
    {erro && <p role="alert" className="aviso erro">{erro}</p>}
  </Dialogo>;
}
