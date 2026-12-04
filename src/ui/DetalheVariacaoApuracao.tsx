import type { ResumoTributo } from '../core/apuracao/contrato';
import { Dialogo } from './Dialogo';
import { brl, compararTipos, comporVariacao, INDICADORES_VARIACAO, valorIndicador, type IndicadorVariacao } from './variacaoApuracao';

const diferenca = (antes: number, depois: number) =>
  depois === antes ? '0,00' : (depois > antes ? '+' : '−') + brl(Math.abs(depois - antes));

export function DetalheVariacaoApuracao({ original, atual, indicador, mes, empresa, tributo, desatualizada, aoFechar }: {
  original: ResumoTributo; atual: ResumoTributo; indicador: IndicadorVariacao; mes: string; empresa: string;
  tributo: 'pis' | 'cofins'; desatualizada: boolean; aoFechar: () => void;
}) {
  const credito = indicador === 'credito';
  const registros = tributo === 'pis' ? ['M100', 'M210', 'M200'] : ['M500', 'M610', 'M600'];
  const [regCredito, regContribuicao, regTotal] = registros;
  const antes = valorIndicador(original, indicador);
  const depois = valorIndicador(atual, indicador);
  const componentes = comporVariacao(original, atual, indicador);
  const tipos = compararTipos(original, atual, credito);
  return <Dialogo titulo={`Variação de ${INDICADORES_VARIACAO[indicador].toLowerCase()}`} tamanho="largo" aoFechar={aoFechar}
    subtitulo={`${mes} · ${tributo === 'pis' ? 'PIS/Pasep' : 'Cofins'} · ${empresa}`}
    rodape={<button onClick={aoFechar}>Voltar à apuração</button>}>
    {desatualizada && <p className="aviso alerta">A comparação usa os valores gravados no Bloco M. Recalcule a apuração para incluir as edições pendentes.</p>}
    <p><strong>{brl(depois)}</strong> atual − <strong>{brl(antes)}</strong> original = <strong>{diferenca(antes, depois)}</strong> de variação.</p>
    <h4>Composição do total</h4>
    <p className="fraco">Origem: {credito ? `crédito disponível (VL_CRED_DISP) dos registros ${regCredito}` : `totais do registro ${regTotal}`} no Bloco M.</p>
    <div className="tabela-rolagem">
      <table className="tabela compacta">
        <thead><tr><th>Componente</th><th className="num">Original</th><th className="num">Atual</th><th className="num">Variação</th></tr></thead>
        <tbody>{componentes.map(({ rotulo, antes, depois }) => <tr key={rotulo}>
          <td>{rotulo}</td><td className="num">{brl(antes)}</td><td className="num">{brl(depois)}</td><td className="num">{diferenca(antes, depois)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th>Total escriturado</th><th className="num">{brl(antes)}</th><th className="num">{brl(depois)}</th><th className="num">{diferenca(antes, depois)}</th></tr></tfoot>
      </table>
    </div>
    {(credito || indicador === 'contribuicao') && tipos.length > 0 && <>
      <h4>{credito ? 'Créditos' : 'Contribuições'} por tipo e alíquota</h4>
      <p className="fraco">Registros {credito ? regCredito : regContribuicao} do Bloco M.</p>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Tipo</th><th>Alíquota</th><th className="num">Base original</th><th className="num">Base atual</th>
          <th className="num">Valor original</th><th className="num">Valor atual</th><th className="num">Variação</th></tr></thead>
        <tbody>{tipos.map(({ chave, antes: o, depois: a }) => <tr key={chave}>
          <td>{(a ?? o)?.codigo}</td><td>{(a ?? o)?.aliquota || '—'}</td>
          <td className="num">{brl(o?.base ?? 0)}</td><td className="num">{brl(a?.base ?? 0)}</td>
          <td className="num">{brl(o?.valor ?? 0)}</td><td className="num">{brl(a?.valor ?? 0)}</td>
          <td className="num">{diferenca(o?.valor ?? 0, a?.valor ?? 0)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </Dialogo>;
}
