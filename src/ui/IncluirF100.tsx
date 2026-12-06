import { useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { OutraOperacaoImport } from '../core/importacao.tipos';
import { leiaute, type Escrituracao } from '../core/modelo';
import tabelas from '../core/tabelas.json';
import { periodoIso } from '../core/util';
import { Dialogo } from './Dialogo';
import { Campos, CST_PIS_COFINS, SubtelaCadastro, SubtelaCadastroItem } from './IncluirRegistro';
import { CALCULO_TRIBUTO, opcoesCadastro, participanteDoCadastro, prepararInclusao, resolverCadastro, type NovoCadastro, type Referencia, type Valores } from './inclusaoManual';

const VAZIA: Referencia = { codigo: '' };
const OPERACOES = {
  '0': 'Aquisição, custo ou despesa com crédito',
  '1': 'Receita tributada',
  '2': 'Receita não tributada',
} as const;
const campos = [['data', 'Data da operação *', 'date'], ['valor', 'Valor da operação *'], ['centroCusto', 'Centro de custo']];
const camposTributo = [['cst', 'CST *', CST_PIS_COFINS], ['base', 'Base de cálculo'], ['aliquota', 'Alíquota (%)'], ['valor', 'Valor']];
const naturezas = Object.entries(tabelas.natBcCred).sort(([a], [b]) => a.localeCompare(b));
const origens = leiaute.registros.F100.campos.find((c) => c.nome === 'IND_ORIG_CRED')!.valores!;
type Seletor = 'operacao' | '0150' | '0200' | '0500';

export function IncluirF100({ escrituracoes, versao, aoFechar, aoIncluir }: {
  escrituracoes: Escrituracao[]; versao: number; aoFechar: () => void; aoIncluir: () => void;
}) {
  const destinos = useMemo(() => escrituracoes.flatMap((e) =>
    [...indices(e).estabs.keys()].map((cnpj) => ({ e, cnpj }))), [escrituracoes]);
  const [indice, setIndice] = useState(0);
  const [seletor, setSeletor] = useState<Seletor | null>(null);
  const [operacao, setOperacao] = useState<OutraOperacaoImport['indOper'] | ''>('');
  const [dados, setDados] = useState<Valores>({});
  const [pis, setPis] = useState<Valores>({});
  const [cofins, setCofins] = useState<Valores>({});
  const [cadastros, setCadastros] = useState({ '0150': VAZIA, '0200': VAZIA, '0500': VAZIA });
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararInclusao> & { versao: number }) | null>(null);
  const destino = destinos[indice];
  const voltar = () => setSeletor(null);
  const escolher = (tipo: Exclude<Seletor, 'operacao'>, valor: Referencia) => {
    setCadastros((atuais) => ({ ...atuais, [tipo]: valor }));
    voltar();
  };
  const codigoVisivel = (tipo: Exclude<Seletor, 'operacao'>, campo: string) => {
    const ref = cadastros[tipo];
    return ref.novo?.[campo] || ref.codigo || 'Selecionar';
  };
  const revisar = () => {
    setErro('');
    try {
      if (!destino) throw new Error('Selecione a escrituração.');
      if (!operacao) throw new Error('Selecione o tipo de operação.');
      if ([...Object.values(dados), ...Object.values(pis), ...Object.values(cofins)].some((v) => /[|\r\n]/.test(v))) {
        throw new Error('Os campos não podem conter barras verticais nem quebras de linha.');
      }
      const { e, cnpj } = destino;
      const novos: NovoCadastro[] = [];
      const codigoParticipante = resolverCadastro(novos, '0150', cadastros['0150']);
      const pessoa = cadastros['0150'].novo ?? opcoesCadastro(e, cnpj, '0150')?.get(codigoParticipante);
      const codItem = resolverCadastro(novos, '0200', cadastros['0200']);
      const contaContabil = resolverCadastro(novos, '0500', cadastros['0500']);
      const valor = (v: Valores, campo: string) => v[campo]?.trim() || undefined;
      const tributo = (v: Valores) => ({
        cst: valor(v, 'cst') ?? '', base: valor(v, 'base'), aliquota: valor(v, 'aliquota'), valor: valor(v, 'valor'),
      });
      const documento: OutraOperacaoImport = {
        tipo: 'f100', periodo: periodoIso(e.periodo), indOper: operacao,
        participante: pessoa ? participanteDoCadastro(pessoa) : undefined, codItem, contaContabil,
        data: dados.data ?? '', valor: valor(dados, 'valor') ?? '',
        pis: tributo(pis), cofins: tributo(cofins),
        centroCusto: valor(dados, 'centroCusto'), descricao: valor(dados, 'descricao'),
        natBcCred: operacao === '0' ? valor(dados, 'natBcCred') : undefined,
        indOrigCred: operacao === '0' ? valor(dados, 'indOrigCred') : undefined,
      };
      setPrevia({ ...prepararInclusao(e, cnpj, novos, documento, { codigoParticipante: codigoParticipante || undefined }), versao });
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  if (seletor === 'operacao') return <Dialogo titulo="Selecionar tipo de operação (F100)" aoFechar={voltar}
    rodape={<button onClick={voltar}>Voltar à inclusão</button>}>
    <div className="inclusao-botoes-item">
      {Object.entries(OPERACOES).map(([codigo, nome]) => <button key={codigo} onClick={() => {
        setOperacao(codigo as OutraOperacaoImport['indOper']);
        voltar();
      }}>{codigo} · {nome}</button>)}
    </div>
  </Dialogo>;
  if (destino && (seletor === '0150' || seletor === '0200')) return <SubtelaCadastro tipo={seletor}
    escrituracoes={escrituracoes} destino={destino} atual={cadastros[seletor]}
    aoEscolher={(v) => escolher(seletor, v)} aoVoltar={voltar} contexto="operação" />;
  if (destino && seletor === '0500') return <SubtelaCadastroItem tipo={seletor} escrituracoes={escrituracoes}
    destino={destino} atual={cadastros[seletor]} aoEscolher={(v) => escolher(seletor, v)} aoVoltar={voltar} />;

  return <Dialogo titulo="Incluir outras operações (F100)" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button onClick={previa ? () => { setPrevia(null); setErro(''); } : aoFechar}>{previa ? 'Voltar ao formulário' : 'Cancelar'}</button>
    <button className="primario" disabled={!destino} onClick={() => {
      if (!previa) return revisar();
      try {
        if (previa.versao !== versao) throw new Error('Os dados mudaram. Volte e revise a operação novamente.');
        previa.confirmar();
        aoIncluir();
      } catch (e) { setErro((e as Error).message); }
    }}>{previa ? 'Confirmar inclusão' : 'Revisar inclusão'}</button>
  </>}>
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {previa ? <>
      <p>Será incluída uma operação F100 no período {periodoIso(destino.e.periodo)}.</p>
      {previa.avisos.length > 0 && <ul>{previa.avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>}
    </> : <>
      <label>Estabelecimento e período
        <select value={indice} onChange={(ev) => {
          setIndice(Number(ev.target.value)); setCadastros({ '0150': VAZIA, '0200': VAZIA, '0500': VAZIA });
        }}>
          {destinos.map(({ e, cnpj }, i) => <option key={i} value={i}>{periodoIso(e.periodo)} · {cnpj} · {e.nomeArquivo}</option>)}
        </select>
      </label>
      {!destino && <p>Nenhum estabelecimento disponível nas escriturações carregadas.</p>}
      {destino && <>
        <fieldset><legend>Dados da operação</legend>
          <div className="inclusao-campos">
            {([
              ['operacao', 'Tipo de operação', operacao ? OPERACOES[operacao] : 'Selecionar'],
              ['0150', 'Participante', codigoVisivel('0150', 'NOME')],
              ['0200', 'Código do item', codigoVisivel('0200', 'COD_ITEM')],
              ['0500', 'Conta contábil', codigoVisivel('0500', 'COD_CTA')],
            ] as const).map(([id, rotulo, valor]) => (
              <div className="inclusao-campo-seletor" key={id}>
                <span id={'f100-rotulo-' + id}>{rotulo}</span>
                <button type="button" aria-haspopup="dialog" aria-labelledby={'f100-rotulo-' + id + ' f100-valor-' + id} onClick={() => setSeletor(id)}>
                  <span id={'f100-valor-' + id} title={valor}>{valor}</span>
                </button>
              </div>
            ))}
          </div>
          <Campos campos={campos} valores={dados} mudar={setDados} />
          <label className="participantes-busca">Descrição da operação
            <input value={dados.descricao ?? ''} onChange={(ev) => setDados({ ...dados, descricao: ev.target.value })} />
          </label>
        </fieldset>
        <div className="inclusao-campos">
          <fieldset><legend>PIS/Pasep</legend><Campos campos={camposTributo} calculos={CALCULO_TRIBUTO} valores={pis} mudar={setPis} /></fieldset>
          <fieldset><legend>Cofins</legend><Campos campos={camposTributo} calculos={CALCULO_TRIBUTO} valores={cofins} mudar={setCofins} /></fieldset>
        </div>
        {operacao === '0' && <fieldset><legend>Crédito</legend>
          <label>Natureza da base de crédito *
            <select required value={dados.natBcCred ?? ''} onChange={(ev) => setDados({ ...dados, natBcCred: ev.target.value })}>
              <option value="">Selecione</option>
              {naturezas.map(([codigo, descricao]) => <option key={codigo} value={codigo}>{codigo} — {descricao}</option>)}
            </select>
          </label>
          <label>Origem do crédito
            <select value={dados.indOrigCred ?? '0'} onChange={(ev) => setDados({ ...dados, indOrigCred: ev.target.value })}>
              {Object.entries(origens).map(([codigo, nome]) => <option key={codigo} value={codigo}>{codigo} · {nome}</option>)}
            </select>
          </label>
        </fieldset>}
      </>}
    </>}
  </Dialogo>;
}
