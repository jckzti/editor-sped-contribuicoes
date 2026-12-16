import { useState } from 'react';
import { get, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import { spedParaBr } from '../core/util';
import { Dialogo } from './Dialogo';
import { cnpjLegivel, periodoLegivel } from './formato';
import { GRUPOS_0000, gravarRegistro0000, prepararRegistro0000 } from './registro0000';

import { GRUPOS_0100, gravarRegistro0100, prepararRegistro0100 } from './registro0100';

type Edicao<C extends string> = { campo: C; rotulo: string; anterior: string; valor: string };
const apresentar = (campo: string, valor: string) =>
  campo === 'DT_INI' || campo === 'DT_FIN' ? spedParaBr(valor) : valor;

function FormularioRegistro<C extends string>({ e, registro, grupos, preparar, gravar, mudou }: {
  e: Escrituracao;
  registro: Registro;
  grupos: readonly { titulo: string; campos: readonly (readonly [C, string])[] }[];
  preparar: (dados: Partial<Record<C, string>>) => Edicao<C>[];
  gravar: (mudancas: Edicao<C>[]) => boolean;
  mudou: () => void;
}) {
  const [dados, setDados] = useState<Partial<Record<C, string>>>({});
  const [previa, setPrevia] = useState<Edicao<C>[]>();
  const [erro, setErro] = useState('');
  const [status, setStatus] = useState('');
  const limpar = () => { setDados({}); setPrevia(undefined); setErro(''); setStatus(''); };
  return <>
    <form onSubmit={(ev) => {
      ev.preventDefault();
      setErro('');
      setStatus('');
      try {
        const mudancas = preparar(dados);
        if (mudancas.length) setPrevia(mudancas);
        else setStatus('Nenhuma alteração para revisar.');
      } catch (ex) { setErro((ex as Error).message); }
    }}>
      {grupos.map(({ titulo, campos }) => <section className="receita-nt-painel" key={titulo}>
        <h3>{titulo}</h3>
        <div className="registro-0000-campos">
          {campos.map(([campo, rotulo]) => {
            const def = leiaute.registros[registro.reg].campos.find((c) => c.nome === campo)!;
            const valor = dados[campo] ?? apresentar(campo, get(registro, campo));
            const mudar = (valorNovo: string) => { setDados((v) => ({ ...v, [campo]: valorNovo })); setErro(''); setStatus(''); };
            return <label key={campo}>{rotulo}{registro.reg === '0100' && def.obrig === 'S' ? ' *' : ''}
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
    {previa && <Dialogo titulo={'Revisão do Registro ' + registro.reg} aoFechar={() => setPrevia(undefined)}
      rodape={<>
        <button type="button" onClick={() => setPrevia(undefined)}>Voltar</button>
        <button type="button" className="primario" onClick={() => {
          try {
            if (gravar(previa)) mudou();
            limpar();
            setStatus('Registro ' + registro.reg + ' atualizado.');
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

export function TelaRegistroCadastro({ escrituracoes, mudou, tipo }: { escrituracoes: Escrituracao[]; mudou: () => void; tipo: '0000' | '0100' }) {
  const [id, setId] = useState('');
  const ordenadas = [...escrituracoes].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj));
  const e = ordenadas.find((x) => x.id === id) ?? ordenadas.at(-1);
  if (!e) return <p>Nenhuma escrituração aberta.</p>;
  const contabilistas = tipo === '0100' ? listar(e, '0100') : [];
  const contabilista = contabilistas[0];
  return <div className="receita-nt">
    <div className="barra-secao envolve">
      <label>Escrituração <select value={e.id} onChange={(ev) => setId(ev.currentTarget.value)}>
        {ordenadas.map((x) => <option key={x.id} value={x.id}>{periodoLegivel(x.periodo)} · {x.nome} · {cnpjLegivel(x.cnpj)}
          {ordenadas.some((outra) => outra !== x && outra.periodo === x.periodo && outra.cnpj === x.cnpj) ? ' · ' + x.nomeArquivo : ''}
        </option>)}
      </select></label>
    </div>
    {tipo === '0000'
      ? <FormularioRegistro key={e.id + tipo} e={e} registro={e.raiz} grupos={GRUPOS_0000}
        preparar={(dados) => prepararRegistro0000(e, dados)} gravar={(mudancas) => gravarRegistro0000(e, mudancas)} mudou={mudou} />
      : contabilistas.length > 1
        ? <p className="aviso erro">Há mais de um Registro 0100 nesta escrituração. Confira o arquivo antes de editar.</p>
        : contabilista
          ? <FormularioRegistro key={e.id + tipo} e={e} registro={contabilista} grupos={GRUPOS_0100}
            preparar={(dados) => prepararRegistro0100(contabilista, dados)}
            gravar={(mudancas) => gravarRegistro0100(e, contabilista, mudancas)} mudou={mudou} />
          : <p className="fraco">Nenhum Registro 0100 na escrituração selecionada.</p>}
  </div>;
}
