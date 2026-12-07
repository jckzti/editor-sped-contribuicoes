import { useMemo, useState } from 'react';
import type { Escrituracao } from '../core/modelo';
import { Dialogo } from './Dialogo';
import { ACOES_PLANILHA, abrirPlanilhaPropria, CAMPOS_PLANILHA, lerFolhaPropria, prepararPlanilhaPropria, sugerirMapa } from './planilhaPropria';

type Acao = keyof typeof ACOES_PLANILHA;
const TAMANHO_PAGINA = 100;
const chaveMapa = (titulos: string[]) => 'sped:mapa-c100-c170:' + JSON.stringify(titulos);

function mapaInicial(titulos: string[]) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveMapa(titulos)) ?? 'null');
    if (Array.isArray(salvo) && salvo.length === titulos.length &&
      salvo.every((v) => v === '' || CAMPOS_PLANILHA.some(({ id }) => id === v))) return salvo as string[];
  } catch { /* O formulário também funciona sem armazenamento local. */ }
  return sugerirMapa(titulos);
}

export function ImportarPlanilhaPropria({ escrituracoes, versao, aoImportar, aoFechar }: {
  escrituracoes: Escrituracao[]; versao: number; aoImportar: () => void; aoFechar: () => void;
}) {
  const [arquivo, setArquivo] = useState<{ nome: string; pasta: ReturnType<typeof abrirPlanilhaPropria> }>();
  const [folha, setFolha] = useState<ReturnType<typeof lerFolhaPropria>>();
  const [nomeFolha, setNomeFolha] = useState('');
  const [mapa, setMapa] = useState<string[]>([]);
  const [acoes, setAcoes] = useState<Partial<Record<number, Acao>>>({});
  const [versaoPrevia, setVersaoPrevia] = useState<number>();
  const [lembrar, setLembrar] = useState(true);
  const [filtro, setFiltro] = useState('');
  const [pagina, setPagina] = useState(0);
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const previaAtiva = versaoPrevia !== undefined;
  const analise = useMemo(() => {
    if (!folha || versaoPrevia !== versao) return null;
    try { return { previa: prepararPlanilhaPropria(folha, mapa, escrituracoes, acoes) }; }
    catch (e) { return { erro: (e as Error).message }; }
  }, [folha, mapa, escrituracoes, acoes, versao, versaoPrevia]);
  const previa = analise?.previa;
  const linhas = previa?.linhas.filter((l) => !filtro || l.resultado === filtro) ?? [];
  const resultados = previa ? [...new Set(previa.linhas.map((l) => l.resultado))] : [];
  const aplicar = () => {
    if (!previa || versaoPrevia !== versao) return;
    try {
      previa.aplicar();
      if (lembrar && folha) {
        try { localStorage.setItem(chaveMapa(folha.titulos), JSON.stringify(mapa)); }
        catch { /* A importação já foi aplicada. */ }
      }
      aoImportar();
    } catch (e) { setErro((e as Error).message); }
  };

  const selecionarFolha = (pasta: ReturnType<typeof abrirPlanilhaPropria>, nome: string) => {
    setNomeFolha(nome);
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

  return <Dialogo titulo="Importar planilha própria" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button onClick={aoFechar}>Cancelar</button>
    {previaAtiva ? <>
      <button onClick={() => { setVersaoPrevia(undefined); setErro(''); }}>Voltar ao mapeamento</button>
      <button className="primario" onClick={aplicar} disabled={!previa || previa.pendencias > 0 || !previa.linhas.some((l) => l.resultado !== 'Sem alterações')}>Aplicar importação</button>
    </> : <button className="primario" disabled={lendo || !folha?.linhas.length} onClick={() => {
      setVersaoPrevia(versao); setFiltro(''); setPagina(0); setErro('');
    }}>Conferir prévia</button>}
  </>}>
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {analise?.erro && <p className="aviso erro" role="alert">{analise.erro}</p>}
    {previaAtiva && versao !== versaoPrevia && <p className="aviso erro" role="alert">Os dados mudaram. Volte ao mapeamento e gere uma nova prévia.</p>}
    {!previaAtiva && <>
      <p>Selecione um Excel com uma linha por item. Mapeie as colunas pelos títulos. Mantenha a chave de acesso como texto.</p>
      <div className="inclusao-campos">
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
      </div>
      {folha && <>
        <p>{arquivo?.nome} · {folha.linhas.length} linha(s)</p>
        <div className="participantes-lista"><table>
          <thead><tr><th>Coluna do Excel</th><th>Exemplo</th><th>Campo no editor</th></tr></thead>
          <tbody>{folha.titulos.map((titulo, i) => <tr key={i}>
            <td>{titulo || 'Coluna ' + (i + 1)}</td><td>{folha.linhas[0]?.campos[i]}</td>
            <td><select aria-label={'Campo para ' + (titulo || 'coluna ' + (i + 1))} value={mapa[i]} onChange={(ev) => {
              const valor = ev.currentTarget.value;
              setMapa((anterior) => anterior.map((campo, j) => i === j ? valor : campo));
            }}>
              <option value="">Ignorar coluna</option>
              {CAMPOS_PLANILHA.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
            </select></td>
          </tr>)}</tbody>
        </table></div>
        <label><input type="checkbox" checked={lembrar} onChange={(ev) => setLembrar(ev.currentTarget.checked)} /> Lembrar o mapeamento para este formato de planilha</label>
      </>}
    </>}
    {previa && <>
      <p role="status">
        {previa.linhas.filter((l) => l.resultado === 'Alterar item').length} alteração(ões) · {previa.linhas.filter((l) => l.resultado === 'Incluir item').length} novo(s) item(ns) em notas existentes · {previa.notasNovas} nova(s) nota(s) · {previa.pendencias} pendência(s)
      </p>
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
          <td>{l.resultado}</td><td>{l.detalhe}</td>
        </tr>)}</tbody>
      </table></div>
      {linhas.length > TAMANHO_PAGINA && <div className="barra-secao envolve">
        <button disabled={!pagina} onClick={() => setPagina(pagina - 1)}>Anterior</button>
        <span>Página {pagina + 1} de {Math.ceil(linhas.length / TAMANHO_PAGINA)}</span>
        <button disabled={(pagina + 1) * TAMANHO_PAGINA >= linhas.length} onClick={() => setPagina(pagina + 1)}>Próxima</button>
      </div>}
      <p className="fraco">Campos vazios preservam os dados existentes. Resolva as pendências antes de aplicar.</p>
    </>}
  </Dialogo>;
}
