import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { normalizarCampo } from '../core/edicao';
import type { Escrituracao } from '../core/modelo';
import { exportarExcel } from './exportarExcel';
import { spedParaBr } from '../core/util';
import { aplicarMapeamentoNomeado, excluirMapeamentoNomeado, lerMapeamentosNomeados, salvarMapeamentoNomeado } from './mapeamentosPlanilha';
import { Dialogo } from './Dialogo';
import { ACOES_PLANILHA, abrirPlanilhaPropria, CAMPOS_PLANILHA, formatoPlanilha, lerFolhaPropria, prepararPlanilhaPropria, sugerirMapa } from './planilhaPropria';

type Acao = keyof typeof ACOES_PLANILHA;
type Previa = ReturnType<typeof prepararPlanilhaPropria>;
const TAMANHO_PAGINA = 100;

function resumoImportacao(previa: Previa) {
  const alteracoes = previa.linhas.filter((l) => l.resultado === 'Alterar item');
  const inclusoes = previa.linhas.filter((l) => l.resultado === 'Incluir item' || l.resultado === 'Incluir nota e item');
  const semItens = previa.linhas.filter((l) => l.resultado === 'Incluir nota sem itens');
  const importadas = [...alteracoes, ...inclusoes, ...semItens];
  const cadastros = importadas.flatMap((l) => (l.cadastros ?? []).map((cadastro) => ({ linha: l, cadastro })));
  return { alteracoes, inclusoes, semItens, importadas, cadastros, recusadas: previa.linhas.filter((l) => l.erro) };
}

function baixarRelatorio(nome: string, folha: string, previa: Previa) {
  const resumo = resumoImportacao(previa);
  const titulos = ['Linha no Excel', 'Estabelecimento', 'Período', 'Nota', 'Chave de acesso', 'Item', 'Resultado', 'Detalhe', 'Campos da planilha'];
  const registrar = (l: Previa['linhas'][number]) =>
    [l.linha, l.cnpj, l.periodo, l.nota, l.chaveAcesso, l.item, l.resultado, l.detalhe, l.dados ?? ''];
  const aba = (linhas: Previa['linhas']) => ({ titulos, linhas: linhas.map(registrar) });
  exportarExcel('relatorio-importacao-' + nome.replace(/\.xlsx?$/i, ''), 'Resumo', ['Informação', 'Valor'], [
    ['Arquivo', nome], ['Folha', folha], ['Itens alterados', resumo.alteracoes.length],
    ['Itens incluídos', resumo.inclusoes.length], ['Notas incluídas', previa.notasNovas],
    ['Vínculos de cadastro pendentes', resumo.cadastros.length], ['Linhas não importadas', resumo.recusadas.length],
  ], {
    'Alterações': aba(resumo.alteracoes),
    'Inclusões': aba([...resumo.inclusoes, ...resumo.semItens]),
    'Cadastros pendentes': {
      titulos: ['Linha no Excel', 'Estabelecimento', 'Período', 'Nota', 'Chave de acesso', 'Item', 'Cadastro', 'Código'],
      linhas: resumo.cadastros.map(({ linha: l, cadastro }) => [l.linha, l.cnpj, l.periodo, l.nota, l.chaveAcesso, l.item, cadastro.registro, cadastro.codigo]),
    },
    'Não importados': aba(resumo.recusadas),
    'Sem alterações': aba(previa.linhas.filter((l) => l.resultado === 'Sem alterações')),
  });
}
const chaveMapa = (titulos: string[]) => 'sped:mapa-c100-c170:' + JSON.stringify(titulos);

function mapaInicial(titulos: string[]) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveMapa(titulos)) ?? 'null');
    if (Array.isArray(salvo) && salvo.length === titulos.length &&
      salvo.every((v) => v === '' || CAMPOS_PLANILHA.some(({ id }) => id === v))) return salvo as string[];
  } catch { /* O formulário também funciona sem armazenamento local. */ }
  return titulos.map(() => '');
}

export function ImportarPlanilhaPropria({ escrituracoes, versao, aoImportar, aoFechar }: {
  escrituracoes: Escrituracao[]; versao: number; aoImportar: () => void; aoFechar: () => void;
}) {
  const [arquivo, setArquivo] = useState<{ nome: string; pasta: ReturnType<typeof abrirPlanilhaPropria> }>();
  const [folha, setFolha] = useState<ReturnType<typeof lerFolhaPropria>>();
  const [nomeFolha, setNomeFolha] = useState('');
  const [mapa, setMapa] = useState<string[]>([]);
  const [mapeamentos, setMapeamentos] = useState(lerMapeamentosNomeados);
  const [idMapeamento, setIdMapeamento] = useState('');
  const [nomeMapeamento, setNomeMapeamento] = useState('');
  const [acaoMapa, setAcaoMapa] = useState<'salvar' | 'excluir'>();
  const [erroMapa, setErroMapa] = useState('');
  const caixaMapa = useRef<HTMLDialogElement>(null);
  const tabelaMapa = useRef<HTMLTableSectionElement>(null);
  const tituloCaixaMapa = useId();
  const modeloSelecionado = mapeamentos.find((m) => m.id === idMapeamento);
  useEffect(() => {
    if (acaoMapa && !caixaMapa.current?.open) caixaMapa.current?.showModal();
  }, [acaoMapa]);
  const [avisoMapa, setAvisoMapa] = useState('');
  const [acoes, setAcoes] = useState<Partial<Record<number, Acao>>>({});
  const [versaoPrevia, setVersaoPrevia] = useState<number>();
  const [lembrar, setLembrar] = useState(true);
  const [filtro, setFiltro] = useState('');
  const [pagina, setPagina] = useState(0);
  const [conclusao, setConclusao] = useState<Previa>();
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const previaAtiva = versaoPrevia !== undefined;
  const analise = useMemo(() => {
    if (conclusao || !folha || versaoPrevia !== versao) return null;
    try { return { previa: prepararPlanilhaPropria(folha, mapa, escrituracoes, acoes) }; }
    catch (e) { return { erro: (e as Error).message }; }
  }, [conclusao, folha, mapa, escrituracoes, acoes, versao, versaoPrevia]);
  const previa = analise?.previa;
  const resumo = previa ? resumoImportacao(previa) : null;
  const resumoFinal = conclusao ? resumoImportacao(conclusao) : null;
  const linhas = previa?.linhas.filter((l) => !filtro || l.resultado === filtro) ?? [];
  const resultados = previa ? [...new Set(previa.linhas.map((l) => l.resultado))] : [];
  const aplicar = () => {
    if (!previa || !resumo?.importadas.length || conclusao || versaoPrevia !== versao) return;
    try {
      previa.aplicar(true);
      setConclusao(previa);
      if (lembrar && folha) {
        try { localStorage.setItem(chaveMapa(folha.titulos), JSON.stringify(mapa)); }
        catch { /* A importação já foi aplicada. */ }
      }
      aoImportar();
    } catch (e) { setErro((e as Error).message); }
  };

  const abrirCaixaMapa = (acao: 'salvar' | 'excluir') => {
    setNomeMapeamento(modeloSelecionado?.nome ?? '');
    setErroMapa('');
    setAcaoMapa(acao);
  };
  const fecharCaixaMapa = () => {
    caixaMapa.current?.close();
    setAcaoMapa(undefined);
  };
  const confirmarMapa = () => {
    if (!folha) return;
    try {
      if (acaoMapa === 'excluir') {
        if (!modeloSelecionado) return;
        setMapeamentos(excluirMapeamentoNomeado(modeloSelecionado.id));
        setIdMapeamento('');
        setAvisoMapa('Mapeamento “' + modeloSelecionado.nome + '” excluído.');
      } else {
        const { salvo, lista } = salvarMapeamentoNomeado(idMapeamento, nomeMapeamento, folha.titulos, mapa);
        setMapeamentos(lista);
        setIdMapeamento(salvo.id);
        setAvisoMapa('Mapeamento salvo como “' + salvo.nome + '”.');
      }
      fecharCaixaMapa();
    } catch (e) { setErroMapa((e as Error).message); }
  };

  const selecionarFolha = (pasta: ReturnType<typeof abrirPlanilhaPropria>, nome: string) => {
    setNomeFolha(nome);
    setIdMapeamento('');
    setNomeMapeamento('');
    setAvisoMapa('');
    setVersaoPrevia(undefined);
    setAcoes({});
    setFolha(undefined);
    setErro('');
    try {
      const dados = lerFolhaPropria(pasta, nome);
      setFolha(dados);
      setMapa(mapaInicial(dados.titulos));
    } catch (e) { setErro((e as Error).message); }
  };

  return <Dialogo titulo="Importar planilha própria" tamanho="largo" aoFechar={acaoMapa ? fecharCaixaMapa : aoFechar} rodape={<>
    <button onClick={aoFechar}>{conclusao ? 'Fechar' : 'Cancelar'}</button>
    {conclusao ? <button className="primario" onClick={() => {
      try { baixarRelatorio(arquivo?.nome ?? 'planilha', nomeFolha, conclusao); }
      catch (e) { setErro((e as Error).message); }
    }}>Baixar relatório Excel</button> : previaAtiva ? <>
      <button onClick={() => { setVersaoPrevia(undefined); setErro(''); }}>Voltar ao mapeamento</button>
      <button className="primario" onClick={aplicar} disabled={!resumo?.importadas.length}>{previa?.pendencias ? 'Aplicar linhas aptas' : 'Aplicar importação'}</button>
    </> : <>
      <span className="espaco" />
      <button type="button" disabled={lendo || !folha || !mapa.some(Boolean)} onClick={() => abrirCaixaMapa('salvar')}>Salvar</button>
      <button className="primario" disabled={lendo || !folha?.linhas.length} onClick={() => {
      setVersaoPrevia(versao); setFiltro(''); setPagina(0); setErro('');
    }}>Conferir prévia</button></>}
  </>}>
    {acaoMapa && <dialog ref={caixaMapa} className="planilha-caixa-mapa" aria-labelledby={tituloCaixaMapa}
      onCancel={(ev) => { ev.preventDefault(); fecharCaixaMapa(); }}>
      <form onSubmit={(ev) => { ev.preventDefault(); confirmarMapa(); }}>
        <h3 id={tituloCaixaMapa}>{acaoMapa === 'salvar' ? 'Salvar mapeamento' : 'Excluir mapeamento?'}</h3>
        {acaoMapa === 'salvar' ? <label>Nome do mapeamento
          <input autoFocus required type="text" maxLength={80} value={nomeMapeamento}
            onChange={(ev) => { setNomeMapeamento(ev.currentTarget.value); setErroMapa(''); }} />
        </label> : <p>Excluir “{modeloSelecionado?.nome}” dos mapeamentos salvos?</p>}
        {erroMapa && <p className="aviso erro" role="alert">{erroMapa}</p>}
        <div className="planilha-acoes-mapa">
          <button type="button" autoFocus={acaoMapa === 'excluir'} onClick={fecharCaixaMapa}>Cancelar</button>
          <button type="submit" className="primario">{acaoMapa === 'salvar' ? 'Confirmar' : 'Excluir'}</button>
        </div>
      </form>
    </dialog>}
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {analise?.erro && <p className="aviso erro" role="alert">{analise.erro}</p>}
    {!conclusao && previaAtiva && versao !== versaoPrevia && <p className="aviso erro" role="alert">Os dados mudaram. Volte ao mapeamento e gere uma nova prévia.</p>}
    {conclusao && resumoFinal && <>
      <h3>Importação concluída</h3>
      <p role="status"><strong>{resumoFinal.alteracoes.length}</strong> item(ns) alterado(s) · <strong>{resumoFinal.inclusoes.length}</strong> item(ns) incluído(s) · <strong>{conclusao.notasNovas}</strong> nota(s) incluída(s).</p>
      {!!resumoFinal.cadastros.length && <p className="aviso alerta">{resumoFinal.cadastros.length} vínculo(s) de cadastro pendente(s) em linhas importadas. Confira a folha Cadastros pendentes do relatório.</p>}
      {!!resumoFinal.recusadas.length && <p>{resumoFinal.recusadas.length} linha(s) não importada(s). Os motivos estão no relatório.</p>}
    </>}
    {!conclusao && !previaAtiva && <section className="planilha-etapa-mapeamento" aria-label="Mapeamento de colunas">
      <p>Selecione um Excel com uma linha por item ou por documento sem itens. Para cada campo do editor, selecione a coluna correspondente. Mantenha a chave de acesso como texto.</p>
      <div className="planilha-arquivo-folha">
        <label>Arquivo Excel <input type="file" accept=".xlsx,.xls" disabled={lendo} onChange={async (ev) => {
          const selecionado = ev.currentTarget.files?.[0];
          if (!selecionado) return;
          setLendo(true);
          setErro('');
          setArquivo(undefined);
          setFolha(undefined);
          try {
            const pasta = abrirPlanilhaPropria(await selecionado.arrayBuffer());
            setArquivo({ nome: selecionado.name, pasta });
            selecionarFolha(pasta, pasta.SheetNames[0]);
          } catch (e) { setErro((e as Error).message); }
          finally { setLendo(false); }
        }} /></label>
        {arquivo && <label>Folha
          <select value={nomeFolha} onChange={(ev) => selecionarFolha(arquivo.pasta, ev.currentTarget.value)}>
            {arquivo.pasta.SheetNames.map((nome) => <option key={nome}>{nome}</option>)}
          </select>
        </label>}
        {folha && <span className="fraco">{folha.linhas.length} linha(s)</span>}
      </div>
      {folha && <>
        <div className="planilha-barra-mapeamentos">
          <label>Escolher mapeamentos salvos
            <select value={idMapeamento} onChange={(ev) => {
              const id = ev.currentTarget.value;
              const modelo = mapeamentos.find((m) => m.id === id);
              setIdMapeamento(id);
              setErro('');
              setAvisoMapa('');
              if (!modelo) return;
              const recuperado = aplicarMapeamentoNomeado(modelo, folha.titulos);
              setMapa(recuperado);
              const faltam = modelo.mapa.filter(Boolean).length - recuperado.filter(Boolean).length;
              setAvisoMapa(faltam ? `Mapeamento carregado. ${faltam} vínculo(s) ficaram sem coluna correspondente nesta folha.`
                : 'Mapeamento carregado. Confira os vínculos antes de continuar.');
            }}>
              <option value="">Novo mapeamento</option>
              {mapeamentos.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </label>
          <button type="button" disabled={!modeloSelecionado} onClick={() => {
            setAvisoMapa('Ajuste os vínculos na tabela. Clique em Salvar para confirmar os ajustes ou mudar o nome.');
            tabelaMapa.current?.querySelector('select')?.focus();
          }}>Editar</button>
          <button type="button" disabled={!modeloSelecionado} onClick={() => abrirCaixaMapa('excluir')}>Excluir</button>
          <button type="button" onClick={() => {
            const sugerido = sugerirMapa(folha.titulos, mapa);
            const novos = sugerido.filter((id, i) => id && !mapa[i]).length;
            setMapa(sugerido);
            setAvisoMapa(novos ? `${novos} campo(s) vinculado(s). Confira o mapeamento antes de avançar.`
              : 'Nenhuma nova correspondência. Confira os campos e vincule manualmente o que faltar.');
          }}>Mapear automaticamente</button>
        </div>
        {avisoMapa && <p role="status">{avisoMapa}</p>}
        <div className="participantes-lista planilha-grade-mapeamento"><table>
          <thead><tr><th>Campo no editor</th><th>Coluna do Excel</th><th>Valor no Excel → valor no editor</th></tr></thead>
          <tbody ref={tabelaMapa}>{CAMPOS_PLANILHA.map(({ id, nome }) => {
            const i = mapa.indexOf(id);
            const exemplo = i < 0 ? undefined : folha.linhas.find((l) => l.campos[i]);
            const valor = exemplo?.campos[i] ?? '';
            const [registro, campo] = id.split('.');
            const origem = id === 'periodo' || campo?.startsWith('DT_') ? exemplo?.datas.get(i) ?? valor : valor;
            const adaptado = formatoPlanilha(id, origem);
            const data = valor && campo?.startsWith('DT_') ? normalizarCampo(registro, campo, adaptado) : null;
            const convertido = data && 'valor' in data ? spedParaBr(data.valor) : adaptado;
            return <tr key={id}>
              <td>{nome}</td>
              <td><select aria-label={'Coluna de ' + nome} value={i < 0 ? '' : String(i)} onChange={(ev) => {
                const coluna = ev.currentTarget.value === '' ? -1 : Number(ev.currentTarget.value);
                setAvisoMapa('');
                setMapa((anterior) => anterior.map((campo, j) => j === coluna ? id : campo === id ? '' : campo));
              }}>
                <option value="">Não mapear</option>
                {folha.titulos.map((titulo, j) => <option key={j} value={j} disabled={!!mapa[j] && mapa[j] !== id}>
                  {titulo || 'Coluna ' + (j + 1)}
                </option>)}
              </select></td>
              <td>{valor && convertido !== valor ? valor + ' → ' + convertido : valor || '—'}</td>
            </tr>;
          })}</tbody>
        </table></div>
        <label><input type="checkbox" checked={lembrar} onChange={(ev) => setLembrar(ev.currentTarget.checked)} /> Lembrar o mapeamento para este formato de planilha</label>
      </>}
    </section>}
    {previa && resumo && <>
      <p role="status">
        {previa.linhas.filter((l) => l.resultado === 'Alterar item').length} alteração(ões) · {previa.linhas.filter((l) => l.resultado === 'Incluir item').length} novo(s) item(ns) em notas existentes · {previa.notasNovas} nova(s) nota(s) · {previa.pendencias} linha(s) não apta(s)
      </p>
      {!!resumo.cadastros.length && <p className="aviso alerta">{resumo.cadastros.length} vínculo(s) de cadastro pendente(s). As linhas aptas serão importadas com os códigos informados.</p>}
      <label>Exibir <select value={filtro} onChange={(ev) => { setFiltro(ev.currentTarget.value); setPagina(0); }}>
        <option value="">Todas as linhas</option>
        {resultados.map((r) => <option key={r}>{r}</option>)}
      </select></label>
      {!linhas.length && <p>Nenhuma linha nesta categoria.</p>}
      <div className="participantes-lista"><table>
        <thead><tr><th>Linha</th><th>Nota / item</th><th>Ação solicitada</th><th>Resultado</th><th>Detalhe</th></tr></thead>
        <tbody>{linhas.slice(pagina * TAMANHO_PAGINA, (pagina + 1) * TAMANHO_PAGINA).map((l, i) => <tr key={i}>
          <td>{l.linha || '—'}</td><td>{l.nota} / {l.item || '—'}</td>
          <td>{!!l.linha && <select aria-label={'Ação da linha ' + l.linha} value={l.acao} onChange={(ev) => {
            const acao = ev.currentTarget.value as Acao;
            setAcoes((anterior) => ({ ...anterior, [l.linha]: acao }));
            setPagina(0);
          }}>
            {!Object.hasOwn(ACOES_PLANILHA, l.acao) && <option value={l.acao}>Ação inválida</option>}
            {Object.entries(ACOES_PLANILHA).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>}</td>
          <td>{l.resultado}</td><td>{l.detalhe}{!l.erro && l.cadastros?.map(({ registro, codigo }) => <div key={registro}>{registro} sem cadastro: {codigo}</div>)}</td>
        </tr>)}</tbody>
      </table></div>
      {linhas.length > TAMANHO_PAGINA && <div className="barra-secao envolve">
        <button disabled={!pagina} onClick={() => setPagina(pagina - 1)}>Anterior</button>
        <span>Página {pagina + 1} de {Math.ceil(linhas.length / TAMANHO_PAGINA)}</span>
        <button disabled={(pagina + 1) * TAMANHO_PAGINA >= linhas.length} onClick={() => setPagina(pagina + 1)}>Próxima</button>
      </div>}
      <p className="fraco">Campos vazios preservam os dados existentes. Linhas não aptas ficam de fora do lote e aparecem no relatório.</p>
    </>}
  </Dialogo>;
}
