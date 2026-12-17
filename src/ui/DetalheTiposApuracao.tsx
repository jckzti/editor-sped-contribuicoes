import { useState } from 'react';
import { createPortal } from 'react-dom';
import { centavos } from '../core/dec';
import { COD_CONT_CUM, COD_CONT_NC } from '../core/apuracao/apurar';
import { COFINS, PIS } from '../core/apuracao/tributos';
import { filhosDe, get, listar, type Escrituracao, type Registro } from '../core/modelo';
import { detalharAjustes, gravarAjuste, prepararAjuste, registroDoAjuste } from './ajustesBlocoM';
import { Dialogo } from './Dialogo';
import { ImportarPlanilhaAjustes } from './ImportarPlanilhaAjustes';
import { codigosAjusteBlocoM } from './codigosAjusteBlocoM';
import { spedParaIso } from '../core/util';
import { periodoLegivel } from './formato';
import { brl } from './variacaoApuracao';

const rotulos = [
  ['IND_AJ', 'Tipo de ajuste'], ['VL_AJ', 'Valor do ajuste (R$)'], ['COD_AJ', 'Código do ajuste (Tabela 4.3.8)'],
  ['NUM_DOC', 'Nº do documento ou processo'], ['DESCR_AJ', 'Descrição'], ['DT_REF', 'Data de referência'],
] as const;

function LancarAjuste({ e, pai, contexto, existente, excluir, fechar, confirmar }: {
  e: Escrituracao; pai: Registro; contexto: string; existente?: Registro; excluir?: boolean; fechar: () => void; confirmar: () => void;
}) {
  const [campos, setCampos] = useState<Record<string, string>>(() => existente
    ? Object.fromEntries(rotulos.map(([campo]) => [campo, campo === 'DT_REF' ? spedParaIso(get(existente, campo)) : get(existente, campo)]))
    : { IND_AJ: '0' });
  const [previa, setPrevia] = useState<ReturnType<typeof prepararAjuste>>();
  const [erro, setErro] = useState('');
  const { credito } = detalharAjustes(pai);
  const processar = () => {
    try {
      setErro('');
      if (previa) {
        gravarAjuste(e, pai, excluir ? null : campos, existente);
        confirmar();
      } else setPrevia(prepararAjuste(e, pai, excluir ? null : campos, existente));
    } catch (motivo) { setErro((motivo as Error).message); }
  };
  return <Dialogo titulo={(excluir ? 'Excluir ajuste de ' : existente ? 'Editar ajuste de ' : 'Incluir ajuste de ') + (credito ? 'crédito' : 'débito') + ' · ' + registroDoAjuste(pai)}
    subtitulo={contexto} aoFechar={fechar} rodape={<>
      <button onClick={previa ? () => { setPrevia(undefined); setErro(''); } : fechar}>{previa ? 'Voltar' : 'Cancelar'}</button>
      <button className="primario" onClick={processar}>{previa ? (excluir ? 'Confirmar exclusão' : 'Confirmar ajuste') : (excluir ? 'Revisar exclusão' : 'Revisar ajuste')}</button>
    </>}>
    {previa ? <>
      <h3>Revisão do ajuste</h3>
      <table className="tabela compacta">
        <thead><tr><th>Campo</th><th className="num">Anterior</th><th className="num">Novo</th></tr></thead>
        <tbody>
          <tr><th scope="row">Ajustes de Redução</th><td className="num">{brl(previa.anterior.reducao)}</td><td className="num">{brl(previa.reducao)}</td></tr>
          <tr><th scope="row">Ajustes de Acréscimo</th><td className="num">{brl(previa.anterior.acrescimo)}</td><td className="num">{brl(previa.acrescimo)}</td></tr>
          <tr><th scope="row">{credito ? 'Disponível' : 'Valor Ajustado'}</th><td className="num">{brl(previa.anterior.ajustado)}</td><td className="num">{brl(previa.ajustado)}</td></tr>
        </tbody>
      </table>
      <p className="fraco">Depois de confirmar, recalcule a apuração para atualizar descontos, saldos e valores a recolher.</p>
    </> : excluir && existente ? <p>Excluir o ajuste {get(existente, 'COD_AJ')} no valor de R$ {brl(centavos(get(existente, 'VL_AJ')))}?</p> : <div className="ajuste-m-campos">
      {rotulos.map(([campo, rotulo]) => <label key={campo}>{rotulo}
        {campo === 'IND_AJ' ? <select value={campos[campo]} onChange={(ev) => setCampos({ ...campos, [campo]: ev.currentTarget.value })}>
          <option value="0">Redução</option><option value="1">Acréscimo</option>
        </select> : campo === 'COD_AJ' ? <select value={campos[campo] ?? ''} onChange={(ev) => setCampos({ ...campos, [campo]: ev.currentTarget.value })}>
          <option value="">Selecione o código</option>
          {codigosAjusteBlocoM(e.periodo).map(({ codigo, descricao }) => <option key={codigo} value={codigo}>{codigo} · {descricao}</option>)}
        </select> : <input type={campo === 'DT_REF' ? 'date' : 'text'} inputMode={campo === 'VL_AJ' ? 'decimal' : undefined}
          value={campos[campo] ?? ''} onChange={(ev) => setCampos({ ...campos, [campo]: ev.currentTarget.value })} />}
      </label>)}
    </div>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
  </Dialogo>;
}

export function DetalheTiposApuracao({ e, abertas = [e], tributo, mudou }: {
  e: Escrituracao; abertas?: Escrituracao[]; tributo: 'pis' | 'cofins'; mudou: () => void;
}) {
  const t = tributo === 'pis' ? PIS : COFINS;
  const [importando, setImportando] = useState(false);
  const [alvo, setAlvo] = useState<Registro>();
  const [edicao, setEdicao] = useState<{ registro?: Registro; excluir?: boolean }>();
  const valor = (r: Registro, campo: string) => centavos(get(r, campo));
  const codigo = (r: Registro) => get(r, r.reg === t.M100 ? 'COD_CRED' : 'COD_CONT');
  const aliquota = (r: Registro) => get(r, `ALIQ_${t.sfx}`) || get(r, `ALIQ_${t.sfx}_QUANT`);
  const contexto = (r: Registro) => [t.nome, periodoLegivel(e.periodo), 'Tipo ' + codigo(r), 'Alíquota ' + aliquota(r)].join(' · ');
  const debitos = listar(e, t.M210);
  const consolidado = listar(e, t.M200)[0];
  const total = (campo: string) => consolidado && get(consolidado, campo) !== '' ? valor(consolidado, campo) : null;
  const descontos = [total('VL_TOT_CRED_DESC'), total('VL_TOT_CRED_DESC_ANT')] as const;
  const naoCumulativos = debitos.filter((r) => COD_CONT_NC.has(codigo(r))).length;
  const cumulativos = debitos.filter((r) => COD_CONT_CUM.has(codigo(r))).length;
  const formatar = (n: number | null) => n === null ? '—' : brl(n);
  const valoresDoDebito = (r: Registro) => {
    if (COD_CONT_NC.has(codigo(r))) {
      return [
        ...descontos.map((n) => naoCumulativos === 1 || n === 0 ? n : null),
        naoCumulativos === 1 ? total('VL_CONT_NC_REC') : null,
      ];
    }
    if (COD_CONT_CUM.has(codigo(r))) return [0, 0, cumulativos === 1 ? total('VL_CONT_CUM_REC') : null];
    return [null, null, null];
  };
  const quadro = (credito: boolean) => {
    const titulos = credito
      ? ['Base', 'Crédito', 'Ajustes de Redução', 'Ajustes de Acréscimo', 'Disponível', 'Descontado', 'Saldo']
      : ['Receita', 'Base', 'Débito', 'Ajustes de|redução', 'Ajustes de|acréscimo', 'Valor|ajustado', 'Crédito descontado|no próprio mês', 'Crédito descontado|de meses anteriores', 'Saldo a|recolher'];
    const totais = titulos.map(() => 0);
    const linhas = (credito ? listar(e, t.M100) : debitos).map((r) => {
      const { bruto, reducao, acrescimo, ajustado } = detalharAjustes(r);
      const numeros = credito ? [valor(r, `VL_BC_${t.sfx}`), bruto, reducao, acrescimo, ajustado, valor(r, 'VL_CRED_DESC'), valor(r, 'SLD_CRED')]
        : [valor(r, 'VL_REC_BRT'), valor(r, 'VL_BC_CONT_AJUS'), bruto, reducao, acrescimo, ajustado];
      numeros.forEach((n, i) => { totais[i] += n; });
      return { r, numeros: credito ? numeros : [...numeros, ...valoresDoDebito(r)] };
    });
    const totaisExibidos = credito ? totais : [...totais.slice(0, -3), ...descontos, total('VL_TOT_CONT_REC')];
    return <section>
      <h4>{credito ? 'Créditos por tipo' : 'Débito por tipo'}</h4>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Tipo</th><th className="num">Alíq.</th>{titulos.map((titulo) => <th className="num" key={titulo}>{titulo.split('|').map((parte, i) => <span className="cabecalho-valor" key={i}>{parte}</span>)}</th>)}<th>Ação</th></tr></thead>
        <tbody>{linhas.map(({ r, numeros }, i) => <tr key={i}>
          <th scope="row">{codigo(r)}</th><td className="num">{aliquota(r)}</td>
          {numeros.map((n, j) => <td className="num" key={j}>{formatar(n)}</td>)}
          <td><button onClick={() => setAlvo(r)} aria-label={`Ajustes de ${credito ? 'crédito' : 'débito'} do tipo ${codigo(r)}, alíquota ${aliquota(r)}`}>Ajustes</button></td>
        </tr>)}
        {!linhas.length && <tr><td colSpan={titulos.length + 3} className="fraco">Sem {credito ? 'crédito' : 'débito'} apurado.</td></tr>}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>Total</th>{totaisExibidos.map((n, i) => <td className="num" key={i}>{formatar(n)}</td>)}<td /></tr></tfoot>
      </table></div>
      {!credito && <p className="fraco">Os totais vêm do Bloco M. O traço indica valor indisponível ou consolidado para mais de uma linha.</p>}
    </section>;
  };
  return <div className="detalhe-grade" data-tour="ajustes-bloco-m">
    {quadro(true)}
    {quadro(false)}
    <div className="barra-secao"><span className="espaco" /><button type="button" onClick={() => setImportando(true)}>Importar Ajustes</button></div>
    {importando && createPortal(<ImportarPlanilhaAjustes e={e} abertas={abertas} tributo={tributo} mudou={mudou} fechar={() => setImportando(false)} />, document.body)}
    {alvo && createPortal(edicao ? <LancarAjuste e={e} pai={alvo} contexto={contexto(alvo)}
      existente={edicao.registro} excluir={edicao.excluir} fechar={() => setEdicao(undefined)}
      confirmar={() => { setEdicao(undefined); mudou(); }} />
      : <Dialogo titulo={'Ajustes · ' + registroDoAjuste(alvo)} subtitulo={contexto(alvo)}
        tamanho="largo" aoFechar={() => setAlvo(undefined)} rodape={<>
          <button onClick={() => setAlvo(undefined)}>Fechar</button>
          <button className="primario" onClick={() => setEdicao({})}>Incluir ajuste</button>
        </>}>
        <div className="tabela-rolagem"><table className="tabela compacta">
          <thead><tr><th>Tipo</th><th>Código</th><th className="num">Valor</th><th>Documento ou processo</th><th>Descrição</th><th>Ações</th></tr></thead>
          <tbody>{filhosDe(alvo, registroDoAjuste(alvo)).map((r, i) => <tr key={i}>
            <td>{get(r, 'IND_AJ') === '1' ? 'Acréscimo' : 'Redução'}</td>
            <td>{get(r, 'COD_AJ')}</td><td className="num">{brl(valor(r, 'VL_AJ'))}</td>
            <td>{get(r, 'NUM_DOC') || '—'}</td><td>{get(r, 'DESCR_AJ') || '—'}</td>
            <td>{r.origemInclusao === 'manual' && !r.filhos.length ? <>
              <button onClick={() => setEdicao({ registro: r })}>Editar</button>{' '}
              <button onClick={() => setEdicao({ registro: r, excluir: true })}>Excluir</button>
            </> : 'Somente consulta'}</td>
          </tr>)}</tbody>
        </table></div>
        {!filhosDe(alvo, registroDoAjuste(alvo)).length && <p className="fraco">Nenhum ajuste nesta linha.</p>}
      </Dialogo>, document.body)}
  </div>;
}
