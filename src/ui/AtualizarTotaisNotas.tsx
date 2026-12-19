import { useState } from 'react';
import { aplicarTotaisNotas, type prepararTotaisNotas } from '../core/atualizarTotaisNotas';
import { get } from '../core/modelo';
import { Dialogo } from './Dialogo';
import { brl, cnpjLegivel, periodoLegivel } from './formato';

const POR_PAGINA = 50;

export function AtualizarTotaisNotas({ previa, vigente, aoFechar, aoAplicar }: {
  previa: ReturnType<typeof prepararTotaisNotas>;
  vigente: boolean;
  aoFechar: () => void;
  aoAplicar: (quantidade: number) => void;
}) {
  const [pagina, setPagina] = useState(0);
  const [erro, setErro] = useState('');
  const paginas = Math.ceil(previa.notas.length / POR_PAGINA);
  const aplicar = () => {
    try {
      if (vigente && aplicarTotaisNotas(previa)) aoAplicar(previa.notas.length);
    } catch (ex) { setErro((ex as Error).message); }
  };
  const valor = (v: number) => Number.isFinite(v) ? brl(v) : 'Inválido';
  return <Dialogo titulo="Atualizar PIS e Cofins das notas" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button type="button" onClick={aoFechar}>{previa.notas.length ? 'Cancelar' : 'Fechar'}</button>
    <button type="button" className="primario" disabled={!vigente || !previa.notas.length} onClick={aplicar}>Confirmar atualização</button>
  </>}>
    <p><strong>{previa.total} nota(s) no filtro · {previa.notas.length} com alteração</strong></p>
    <p>Os valores novos são a soma do PIS e da Cofins dos itens C170 ou dos registros C175 para NFC-e (modelo 65).</p>
    {!!previa.semItens && <p>{previa.semItens} nota(s) sem o detalhamento C170 ou C175 correspondente ficaram fora da atualização.</p>}
    {!!previa.invalidas && <p role="status">{previa.invalidas} nota(s) com valores inválidos nos itens ficaram fora da atualização.</p>}
    {!vigente && <p role="alert">Os dados ou filtros mudaram. Feche e abra a revisão novamente.</p>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {!!previa.notas.length && <div className="tabela-rolagem"><table className="tabela compacta">
      <thead><tr>{['Período', 'Estabelecimento', 'Nota', 'Série', 'Registros', 'PIS atual', 'PIS novo', 'Cofins atual', 'Cofins nova']
        .map((titulo, i) => <th scope="col" className={i >= 4 ? 'num' : undefined} key={titulo}>{titulo}</th>)}</tr></thead>
      <tbody>{previa.notas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map(({ e, reg, itens, tributos }, i) => <tr key={i}>
        <td>{periodoLegivel(e.periodo)}</td><td>{cnpjLegivel(reg.pai?.reg === 'C010' ? get(reg.pai, 'CNPJ') : e.cnpj)}</td>
        <th scope="row">{get(reg, 'NUM_DOC')}</th><td>{get(reg, 'SER')}</td><td className="num">{itens}</td>
        {tributos.flatMap(({ campo, antes, depois }) => [
          <td key={campo} className="num">{valor(antes)}</td>,
          <td key={campo + '-novo'} className="num">{valor(depois)}</td>,
        ])}
      </tr>)}</tbody>
    </table></div>}
    {paginas > 1 && <div className="barra-secao envolve">
      <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button>
      <span>Página {pagina + 1} de {paginas}</span>
      <button type="button" disabled={pagina + 1 === paginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
    </div>}
  </Dialogo>;
}
