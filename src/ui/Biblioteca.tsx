import { useEffect, useMemo, useState } from 'react';
import { cnpjLegivel, periodoLegivel, plural } from './formato';
import { Dialogo } from './Dialogo';
import { correspondePeriodo, selecionarVisiveis, type FiltroPeriodo } from './filtroPeriodos';

const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
import type { ArquivoCatalogo, ExclusaoBiblioteca } from './persistencia';

interface Props {
  catalogo: ArquivoCatalogo[];
  carregando: string | null;
  restaurando: boolean;
  erro: string | null;
  errosArquivo: { nomeArquivo: string; mensagem: string }[];
  aoImportar: (arquivos: File[]) => void;
  aoAbrir: (ids: string[]) => void;
  aoExcluir: (alvo: ExclusaoBiblioteca) => Promise<void>;
  aoLimparErro: () => void;
}

interface Empresa {
  cnpj: string;
  nome: string;
  arquivos: ArquivoCatalogo[];
}

export function Biblioteca({ catalogo, carregando, restaurando, erro, errosArquivo, aoImportar, aoAbrir, aoExcluir, aoLimparErro }: Props) {
  const [selecionados, setSelecionados] = useState<Record<string, string[]>>({});
  const [exclusao, setExclusao] = useState<{ empresa: Empresa; arquivos: ArquivoCatalogo[]; todaEmpresa: boolean } | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const ocupado = restaurando || !!carregando || excluindo;
  const [cnpjEscolhido, setCnpjEscolhido] = useState('');
  const [mostrarFiltro, setMostrarFiltro] = useState(false);
  const [modo, setModo] = useState('ano');
  const [mes, setMes] = useState('01');
  const [ano, setAno] = useState('');
  const [filtroAplicado, setFiltroAplicado] = useState<{ cnpj: string; periodo: FiltroPeriodo }>();
  const [sobre, setSobre] = useState(false);
  const empresas = useMemo(() => {
    const grupos = new Map<string, Empresa>();
    for (const arquivo of catalogo) {
      const empresa = grupos.get(arquivo.cnpj) ?? { cnpj: arquivo.cnpj, nome: arquivo.empresa, arquivos: [] };
      empresa.arquivos.push(arquivo);
      grupos.set(arquivo.cnpj, empresa);
    }
    return [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome) || a.cnpj.localeCompare(b.cnpj));
  }, [catalogo]);

  useEffect(() => {
    setSelecionados((atual) => {
      const novo: Record<string, string[]> = {};
      for (const e of empresas) {
        const idsAtuais = new Set(e.arquivos.map((a) => a.id));
        novo[e.cnpj] = (atual[e.cnpj] ?? []).filter((id) => idsAtuais.has(id));
      }
      return novo;
    });
  }, [empresas]);

  const empresa = empresas.find((e) => e.cnpj === cnpjEscolhido) ?? empresas[0];
  const arquivos = empresa ? [...empresa.arquivos].sort((a, b) => b.periodo.localeCompare(a.periodo)) : [];
  const ids = new Set(arquivos.map((a) => a.id));
  const marcados = empresa ? (selecionados[empresa.cnpj] ?? []).filter((id) => ids.has(id)) : [];
  const filtro = filtroAplicado?.cnpj === empresa?.cnpj ? filtroAplicado?.periodo : undefined;
  const visiveis = filtro ? arquivos.filter((a) => correspondePeriodo(a.periodo, filtro)) : arquivos;
  const idsVisiveis = new Set(visiveis.map((a) => a.id));
  const selecionouTodos = visiveis.length > 0 && visiveis.every((a) => marcados.includes(a.id));
  const anos = [...new Set(arquivos.map((a) => a.periodo.slice(0, 4)))];
  const anoEscolhido = anos.includes(ano) ? ano : anos[0] ?? '';

  const alternar = (cnpj: string, id: string) => {
    setSelecionados((atual) => {
      const ids = atual[cnpj] ?? [];
      return { ...atual, [cnpj]: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] };
    });
  };

  const confirmar = async () => {
    if (!exclusao || ocupado) return;
    const { empresa, arquivos, todaEmpresa } = exclusao;
    setExcluindo(true);
    try {
      await aoExcluir({ cnpj: empresa.cnpj, ids: arquivos.map((a) => a.id), todaEmpresa });
    } finally {
      setExclusao(null);
      setExcluindo(false);
    }
  };

  return (
    <main className="biblioteca">
      {exclusao && <Dialogo titulo={exclusao.todaEmpresa ? 'Excluir empresa?' : 'Excluir períodos selecionados?'}
        aoFechar={() => { if (!excluindo) setExclusao(null); }}
        rodape={<>
          <button disabled={excluindo} onClick={() => setExclusao(null)}>Cancelar</button>
          <button className="perigo" disabled={ocupado} onClick={() => void confirmar()}>
            {excluindo ? 'Excluindo…' : 'Confirmar exclusão'}
          </button>
        </>}>
        <p><strong>{exclusao.empresa.nome || 'Empresa sem nome'}</strong> · CNPJ {cnpjLegivel(exclusao.empresa.cnpj)}</p>
        <p>Serão excluídos deste navegador os seguintes períodos e suas edições. Esta ação não pode ser desfeita.</p>
        <ul>{[...exclusao.arquivos].sort((a, b) => a.periodo.localeCompare(b.periodo)).map((a) =>
          <li key={a.id}>{periodoLegivel(a.periodo)}{a.alterada && ' · editado'}</li>)}</ul>
      </Dialogo>}
      <header className="biblioteca-topo">
        <p className="fraco">Escrituração</p>
        <h1>Empresas e períodos</h1>
        <p className="fraco">Escolha a empresa e marque os períodos que deseja abrir.</p>
      </header>

      <label className="biblioteca-seletor">Empresa
        <select value={empresa?.cnpj ?? ''} disabled={!empresas.length || ocupado || !!exclusao}
          onChange={(e) => { setCnpjEscolhido(e.target.value); setFiltroAplicado(undefined); setMostrarFiltro(false); }}>
          {!empresas.length && <option value="">Nenhuma empresa cadastrada</option>}
          {empresas.map((e) => <option key={e.cnpj} value={e.cnpj}>{e.nome || 'Empresa sem nome'} · {cnpjLegivel(e.cnpj)}</option>)}
        </select>
      </label>

      {restaurando && <div className="aviso info">Lendo a lista de empresas salvas neste navegador...</div>}
      {erro && <div className="aviso alerta">{erro}</div>}
      {errosArquivo.length > 0 && (
        <div className="aviso erro">
          <strong>Arquivos que não puderam ser adicionados:</strong>
          <ul className="lista-erros">
            {errosArquivo.map((e, i) => <li key={`${e.nomeArquivo}-${i}`}><strong>{e.nomeArquivo}</strong>: {e.mensagem}</li>)}
          </ul>
          <button className="ligacao" onClick={aoLimparErro}>ok</button>
        </div>
      )}

      <div className="biblioteca-paineis">
        <section className="biblioteca-empresa" aria-labelledby="biblioteca-periodos-titulo">
          <header>
            <div>
              <h2 id="biblioteca-periodos-titulo">Períodos salvos</h2>
              {empresa && <p className="fraco">CNPJ {cnpjLegivel(empresa.cnpj)}</p>}
            </div>
            {empresa && <>
              <button disabled={ocupado} aria-expanded={mostrarFiltro} aria-controls="biblioteca-filtro"
                onClick={() => setMostrarFiltro((aberto) => !aberto)}>Filtrar</button>
              <button disabled={ocupado || !visiveis.length} onClick={() => setSelecionados((atual) => ({
                ...atual, [empresa.cnpj]: selecionarVisiveis(atual[empresa.cnpj] ?? [], idsVisiveis),
              }))}>{filtro ? (selecionouTodos ? 'Desmarcar visíveis' : 'Selecionar visíveis') : (selecionouTodos ? 'Limpar seleção' : 'Selecionar todos')}</button>
            </>}
          </header>
          {empresa ? <>
            <form id="biblioteca-filtro" className="biblioteca-filtro" hidden={!mostrarFiltro} onSubmit={(evento) => {
              evento.preventDefault();
              if (!ocupado) setFiltroAplicado({ cnpj: empresa.cnpj, periodo: {
                ano: modo === 'mes' ? undefined : anoEscolhido,
                mes: modo === 'ano' ? undefined : mes,
              } });
            }}>
              <label>Filtrar por
                <select value={modo} disabled={ocupado} onChange={(e) => setModo(e.target.value)}>
                  <option value="ano">Ano</option>
                  <option value="mes-ano">Mês e ano</option>
                  <option value="mes">Mês</option>
                </select>
              </label>
              {modo !== 'ano' && <label>Mês
                <select value={mes} disabled={ocupado} onChange={(e) => setMes(e.target.value)}>
                  {meses.map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>)}
                </select>
              </label>}
              {modo !== 'mes' && <label>Ano
                <select value={anoEscolhido} disabled={ocupado} onChange={(e) => setAno(e.target.value)}>
                  {anos.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>}
              <button className="primario" type="submit" disabled={ocupado}>Aplicar filtro</button>
              <button type="button" disabled={ocupado} onClick={() => setFiltroAplicado(undefined)}>Limpar</button>
            </form>
            <div className="biblioteca-periodos">
              <table className="tabela">
                <thead><tr><th scope="col">Selecionar</th><th scope="col">Período</th><th scope="col">Situação</th></tr></thead>
                <tbody>{!visiveis.length && <tr><td colSpan={3}>Nenhum período encontrado.</td></tr>}{visiveis.map((a) => (
                  <tr key={a.id}>
                    <td><input type="checkbox" aria-label={'Selecionar ' + periodoLegivel(a.periodo)}
                      checked={marcados.includes(a.id)} onChange={() => alternar(empresa.cnpj, a.id)} disabled={ocupado} /></td>
                    <td>{periodoLegivel(a.periodo)}</td>
                    <td>
                      {a.alterada && <span className="etiqueta alerta">editado</span>}
                      {a.apuracaoDesatualizada && <span className="etiqueta desatualizada">apuração pendente</span>}
                      {!a.alterada && !a.apuracaoDesatualizada && 'Original'}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="biblioteca-acoes">
              <span className="fraco" role="status">{filtro && <>
                {[filtro.mes && meses[Number(filtro.mes) - 1], filtro.ano].filter(Boolean).join(' de ')} · {visiveis.length} de {arquivos.length} visíveis ·{' '}
              </>}{marcados.length} de {arquivos.length} {arquivos.length === 1 ? 'período selecionado' : 'períodos selecionados'}</span>
              <button className="primario" disabled={!marcados.length || ocupado} onClick={() => aoAbrir(marcados)}>
                Abrir {marcados.length ? plural(marcados.length, 'período', 'períodos') : 'períodos'}
              </button>
            </div>
            <div className="biblioteca-exclusao">
              <button className="perigo" disabled={!marcados.length || ocupado} onClick={() => setExclusao({
                empresa, arquivos: arquivos.filter((a) => marcados.includes(a.id)), todaEmpresa: false,
              })}>Excluir períodos selecionados</button>
              <button className="perigo" disabled={ocupado} onClick={() => setExclusao({ empresa, arquivos, todaEmpresa: true })}>
                Excluir empresa
              </button>
            </div>
          </> : <p className="fraco biblioteca-vazia">{restaurando ? 'Carregando períodos salvos…' : 'Nenhum período salvo. Importe um arquivo TXT para começar. POR FAVOR!'}</p>}
        </section>
        <section className="biblioteca-novo" aria-labelledby="biblioteca-importacao-titulo">
          <h2 id="biblioteca-importacao-titulo">Novo arquivo</h2>
          <p className="fraco">Adicione uma escrituração da EFD-Contribuições em TXT.</p>
          <div
            className={`biblioteca-importar-area${sobre ? ' sobre' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
            onDragLeave={() => setSobre(false)}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(false);
              if (!ocupado && !exclusao) {
                const arquivos = [...e.dataTransfer.files].filter((f) => /\.txt$/i.test(f.name));
                if (arquivos.length) aoImportar(arquivos);
              }
            }}
          >
            <p role="status">{carregando ?? 'Arraste os arquivos TXT para cá.'}</p>
            <label className="botao-arquivo biblioteca-importar" data-tour="carregar-arquivos">
              <span>Importar arquivos</span>
              <input
                type="file"
                multiple
                accept=".txt,text/plain"
                disabled={ocupado || !!exclusao}
                onChange={(e) => {
                  const arquivos = [...(e.target.files ?? [])];
                  if (arquivos.length) aoImportar(arquivos);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

        </section>
      </div>
      <p className="fraco biblioteca-privacidade">Os arquivos permanecem neste navegador. Remover os dados do site nas configurações do navegador apaga a biblioteca.</p>
    </main>
  );
}
