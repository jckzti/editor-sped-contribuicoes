import { useMemo, useState } from 'react';
import { valorExibicao } from '../core/linhas';
import { get, type Escrituracao, type Registro } from '../core/modelo';
import { analisarDuplicidadesC175, excluirDuplicidadesC175, prepararExclusaoDuplicidadesC175, selecionarOrigemC175, type GrupoDuplicidadeC175 } from './analiseDuplicidadesC175';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, inteiro, numeroLegivel, periodoLegivel } from './formato';

const POR_PAGINA = 20;
const CAMPOS = [
  ['CFOP', 'CFOP'], ['VL_OPR', 'Valor operação'], ['VL_DESC', 'Desconto'],
  ['CST_PIS', 'CST PIS'], ['VL_BC_PIS', 'Base PIS'], ['ALIQ_PIS', 'Alíq. PIS'], ['QUANT_BC_PIS', 'Qtd. base PIS'], ['ALIQ_PIS_QUANT', 'Alíq. PIS (R$)'], ['VL_PIS', 'Valor PIS'],
  ['CST_COFINS', 'CST Cofins'], ['VL_BC_COFINS', 'Base Cofins'], ['ALIQ_COFINS', 'Alíq. Cofins'], ['QUANT_BC_COFINS', 'Qtd. base Cofins'], ['ALIQ_COFINS_QUANT', 'Alíq. Cofins (R$)'], ['VL_COFINS', 'Valor Cofins'],
  ['COD_CTA', 'Conta contábil'], ['INFO_COMPL', 'Informação complementar'],
] as const;

export function AnaliseDuplicidadesC175({ escrituracoes, vigente, aoFechar, aoExcluir }: {
  escrituracoes: Escrituracao[]; vigente: boolean; aoFechar: () => void; aoExcluir: (quantidade: number) => void;
}) {
  const grupos = useMemo(() => analisarDuplicidadesC175(escrituracoes), [escrituracoes]);
  const [periodo, setPeriodo] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [origem, setOrigem] = useState('');
  const [avisoSelecao, setAvisoSelecao] = useState('');
  const [selecionados, setSelecionados] = useState<Set<Registro>>(() => new Set());
  const [revisando, setRevisando] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [erro, setErro] = useState('');
  const periodos = [...new Set(grupos.map((g) => g.periodo))].sort();
  const estabelecimentos = [...new Set(grupos.map((g) => g.cnpj))].sort();
  const visiveis = revisando
    ? grupos.filter((g) => g.linhas.some((l) => selecionados.has(l.reg)))
    : grupos.filter((g) => (!periodo || g.periodo === periodo) && (!cnpj || g.cnpj === cnpj));
  const origens = [...new Set(visiveis.flatMap((g) => g.linhas.map((l) => valorExibicao(l, 'origemInclusao'))))].sort();
  const paginas = Math.max(1, Math.ceil(visiveis.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);

  const revisar = () => {
    try {
      prepararExclusaoDuplicidadesC175(grupos, selecionados);
      setErro(''); setPagina(0); setRevisando(true);
    } catch (motivo) { setErro((motivo as Error).message); }
  };
  const confirmar = () => {
    try {
      if (!vigente) throw new Error('A escrituração mudou. Abra a análise novamente.');
      aoExcluir(excluirDuplicidadesC175(grupos, selecionados));
    } catch (motivo) { setErro((motivo as Error).message); }
  };

  return <Dialogo titulo={revisando ? 'Revisar exclusão de C175' : 'Análise de duplicidades'} tamanho="largo" aoFechar={aoFechar}
    rodape={<>
      <button onClick={revisando ? () => { setRevisando(false); setPagina(0); setErro(''); } : aoFechar}>{revisando ? 'Voltar' : 'Cancelar'}</button>
      {revisando
        ? <button className="perigo" disabled={!vigente || !selecionados.size} onClick={confirmar}>Confirmar exclusão</button>
        : <button className="primario" disabled={!vigente || !selecionados.size} onClick={revisar}>Revisar exclusão</button>}
    </>}>
    {revisando
      ? <p className="aviso alerta">Confira os registros selecionados abaixo. A confirmação excluirá {inteiro(selecionados.size)} C175. As notas correspondentes serão mantidas.</p>
      : <>
        <p>Confira os C175 com o mesmo valor de operação na mesma NFC-e. Compare as combinações fiscais e marque os registros que deseja excluir.</p>
        <div className="barra-secao envolve">
          <label>Período <select value={periodo} onChange={(ev) => { setPeriodo(ev.target.value); setPagina(0); setAvisoSelecao(''); }}>
            <option value="">Todos</option>{periodos.map((p) => <option key={p} value={p}>{periodoLegivel(p)}</option>)}
          </select></label>
          <label>Estabelecimento <select value={cnpj} onChange={(ev) => { setCnpj(ev.target.value); setPagina(0); setAvisoSelecao(''); }}>
            <option value="">Todos</option>{estabelecimentos.map((c) => <option key={c} value={c}>{cnpjLegivel(c)}</option>)}
          </select></label>
        </div>
        <div className="barra-secao envolve">
          <label>Origem <select value={origem} onChange={(ev) => { setOrigem(ev.target.value); setAvisoSelecao(''); }}>
            <option value="">Selecione</option>{origens.map((o) => <option key={o} value={o}>{o}</option>)}
          </select></label>
          <button disabled={!vigente || !origem || !origens.includes(origem)} onClick={() => {
            const lote = selecionarOrigemC175(visiveis, selecionados, origem);
            setSelecionados(lote.selecionados); setErro('');
            setAvisoSelecao(lote.pulados ? inteiro(lote.pulados) + ' registro(s) não marcado(s) para preservar pelo menos um C175 de cada grupo e nota.' : 'Seleção por origem aplicada a todas as páginas do filtro.');
          }}>Selecionar por origem</button>
          <button disabled={!selecionados.size} onClick={() => { setSelecionados(new Set()); setAvisoSelecao(''); setErro(''); }}>Limpar seleção</button>
        </div>
        {avisoSelecao && <p role="status">{avisoSelecao}</p>}
      </>}
    <p role="status"><strong>{inteiro(visiveis.length)} grupo(s) de possíveis duplicidades · {inteiro(selecionados.size)} registro(s) selecionado(s) para exclusão</strong></p>
    {!vigente && <p className="aviso alerta">Os dados mudaram. Feche e abra a análise novamente.</p>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {!visiveis.length && <p>Nenhuma possível duplicidade encontrada.</p>}
    {visiveis.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA).map((grupo, i) => <ComparacaoC175 key={atual * POR_PAGINA + i}
      grupo={grupo} selecionados={selecionados} revisando={revisando} aoMarcar={(reg, marcado) => {
        setSelecionados((anteriores) => {
          const novos = new Set(anteriores);
          if (marcado) novos.add(reg); else novos.delete(reg);
          return novos;
        });
        setErro('');
      }} />)}
    {paginas > 1 && <div className="barra-secao envolve">
      <button disabled={!atual} onClick={() => setPagina(atual - 1)}>Anterior</button>
      <span>Página {atual + 1} de {paginas}</span>
      <button disabled={atual + 1 === paginas} onClick={() => setPagina(atual + 1)}>Próxima</button>
    </div>}
  </Dialogo>;
}

function ComparacaoC175({ grupo, selecionados, revisando, aoMarcar }: {
  grupo: GrupoDuplicidadeC175; selecionados: ReadonlySet<Registro>; revisando: boolean; aoMarcar: (r: Registro, marcado: boolean) => void;
}) {
  const marcados = grupo.linhas.filter((l) => selecionados.has(l.reg)).length;
  const linhas = revisando ? grupo.linhas.filter((l) => selecionados.has(l.reg)) : grupo.linhas;
  return <section className="rateio-cartao">
    <h3>Nota {get(grupo.linhas[0].doc, 'NUM_DOC')} · Série {get(grupo.linhas[0].doc, 'SER') || '—'} · {periodoLegivel(grupo.periodo)} · {cnpjLegivel(grupo.cnpj)}</h3>
    <p className="fraco">Chave {grupo.chave || 'não informada'} · Valor {numeroLegivel(get(grupo.linhas[0].reg, 'VL_OPR'))} · {grupo.mesmaCombinacao ? 'Combinação fiscal repetida' : 'Combinações fiscais diferentes'} · {marcados} a excluir, {grupo.linhas.length - marcados} a manter</p>
    <div className="tabela-rolagem"><table className="tabela compacta">
      <thead><tr>{!revisando && <th>Excluir</th>}<th>Origem</th>{CAMPOS.map(([campo, rotulo]) => <th key={campo}>{rotulo}</th>)}</tr></thead>
      <tbody>{linhas.map((linha, i) => <tr key={i}>
        {!revisando && <td><input type="checkbox" aria-label={'Excluir registro ' + (i + 1) + ' da nota ' + get(linha.doc, 'NUM_DOC')}
          checked={selecionados.has(linha.reg)} onChange={(ev) => aoMarcar(linha.reg, ev.target.checked)} /></td>}
        <td>{valorExibicao(linha, 'origemInclusao')}</td>
        {CAMPOS.map(([campo]) => <td key={campo}>{campo.startsWith('VL_') || campo.startsWith('ALIQ_') || campo.startsWith('QUANT_')
          ? numeroLegivel(get(linha.reg, campo)) || '—' : get(linha.reg, campo) || '—'}</td>)}
      </tr>)}</tbody>
    </table></div>
  </section>;
}
