import { useState } from 'react';
import { get, leiaute, type Escrituracao } from '../core/modelo';
import { spedParaBr } from '../core/util';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, periodoLegivel } from './formato';
import { GRUPOS_0000, gravarRegistro0000, prepararRegistro0000, type Campo0000 } from './registro0000';

const apresentar = (campo: Campo0000, valor: string) =>
  campo === 'DT_INI' || campo === 'DT_FIN' ? spedParaBr(valor) : valor;

function Formulario0000({ e, mudou }: { e: Escrituracao; mudou: () => void }) {
  const [dados, setDados] = useState<Partial<Record<Campo0000, string>>>({});
  const [previa, setPrevia] = useState<ReturnType<typeof prepararRegistro0000>>();
  const [erro, setErro] = useState('');
  const [status, setStatus] = useState('');
  const limpar = () => { setDados({}); setPrevia(undefined); setErro(''); setStatus(''); };
  return <>
    <form onSubmit={(ev) => {
      ev.preventDefault();
      setErro('');
      setStatus('');
      try {
        const mudancas = prepararRegistro0000(e, dados);
        if (mudancas.length) setPrevia(mudancas);
        else setStatus('Nenhuma alteração para revisar.');
      } catch (ex) { setErro((ex as Error).message); }
    }}>
      {GRUPOS_0000.map(({ titulo, campos }) => <section className="receita-nt-painel" key={titulo}>
        <h3>{titulo}</h3>
        <div className="registro-0000-campos">
          {campos.map(([campo, rotulo]) => {
            const def = leiaute.registros['0000'].campos.find((c) => c.nome === campo)!;
            const valor = dados[campo] ?? apresentar(campo, get(e.raiz, campo));
            const mudar = (valorNovo: string) => { setDados((v) => ({ ...v, [campo]: valorNovo })); setErro(''); setStatus(''); };
            return <label key={campo}>{rotulo}
              {def.valores ? <select value={valor} onChange={(ev) => mudar(ev.currentTarget.value)}>
                {def.obrig !== 'S' || !valor ? <option value="">{def.obrig === 'S' ? 'Selecione' : 'Não informado'}</option> : null}
                {valor && !Object.hasOwn(def.valores, valor) && <option value={valor}>{valor}</option>}
                {Object.entries(def.valores).map(([codigo, descricao]) =>
                  <option value={codigo} key={codigo}>{codigo} · {descricao}</option>)}
              </select> : <input value={valor} onChange={(ev) => mudar(ev.currentTarget.value)}
                placeholder={campo.startsWith('DT_') ? 'DD/MM/AAAA' : undefined} />}
            </label>;
          })}
        </div>
      </section>)}
      {erro && !previa && <p className="aviso erro" role="alert">{erro}</p>}
      <div className="receita-nt-acoes">
        <button type="button" disabled={!Object.keys(dados).length} onClick={limpar}>Descartar alterações</button>
        <button type="submit" className="primario">Revisar alterações</button>
      </div>
    </form>
    <p role="status">{status}</p>
    {previa && <Dialogo titulo="Revisão do Registro 0000" aoFechar={() => setPrevia(undefined)}
      rodape={<>
        <button type="button" onClick={() => setPrevia(undefined)}>Voltar</button>
        <button type="button" className="primario" onClick={() => {
          try {
            if (gravarRegistro0000(e, previa)) mudou();
            limpar();
            setStatus('Registro 0000 atualizado.');
          } catch (ex) { setErro((ex as Error).message); }
        }}>Confirmar gravação</button>
      </>}>
      <p>{periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th scope="col">Campo</th><th scope="col">Anterior</th><th scope="col">Novo</th></tr></thead>
        <tbody>{previa.map(({ campo, rotulo, anterior, valor }) => <tr key={campo}>
          <th scope="row">{rotulo}</th><td>{apresentar(campo, anterior) || '—'}</td><td>{apresentar(campo, valor) || '—'}</td>
        </tr>)}</tbody>
      </table></div>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
    </Dialogo>}
  </>;
}

export function TelaRegistro0000({ escrituracoes, mudou }: { escrituracoes: Escrituracao[]; mudou: () => void }) {
  const [id, setId] = useState('');
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  const e = ordenadas.find((x) => x.id === id) ?? ordenadas.at(-1);
  if (!e) return <p>Nenhuma escrituração aberta.</p>;
  return <div className="receita-nt">
    <div className="barra-secao envolve">
      <label>Escrituração <select value={e.id} onChange={(ev) => setId(ev.currentTarget.value)}>
        {ordenadas.map((x) => <option key={x.id} value={x.id}>{periodoLegivel(x.periodo)} · {x.nome} · {cnpjLegivel(x.cnpj)}
          {ordenadas.some((outra) => outra !== x && outra.periodo === x.periodo && outra.cnpj === x.cnpj) ? ' · ' + x.nomeArquivo : ''}
        </option>)}
      </select></label>
    </div>
    <Formulario0000 key={e.id} e={e} mudou={mudou} />
  </div>;
}
