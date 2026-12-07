import { useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { ItemServicoImport, ServicoImport, TributoImport } from '../core/importacao.tipos';
import { get, leiaute, type Escrituracao } from '../core/modelo';
import tabelas from '../core/tabelas.json';
import { periodoIso } from '../core/util';
import { Dialogo } from './Dialogo';
import { BotaoCadastro, Campos, CST_PIS_COFINS, SeletorCampo, SubtelaCadastro, SubtelaCadastroItem } from './IncluirRegistro';
import { CALCULO_TRIBUTO, opcoesCadastro, participanteDoCadastro, prepararInclusao, resolverCadastro, type NovoCadastro, type Referencia, type Valores } from './inclusaoManual';

const VAZIA: Referencia = { codigo: '' };
const valoresDo = (reg: string, campo: string) => leiaute.registros[reg].campos.find((c) => c.nome === campo)!.valores!;
const OPCOES_NOTA = {
  operacao: { rotulo: 'Tipo de operação', valores: valoresDo('A100', 'IND_OPER') },
  emitente: { rotulo: 'Indicador de emitente', valores: valoresDo('A100', 'IND_EMIT') },
  situacao: { rotulo: 'Situação do documento', valores: valoresDo('A100', 'COD_SIT') },
  pagamento: { rotulo: 'Tipo de pagamento', valores: valoresDo('A100', 'IND_PGTO') },
};
const OPCOES_ITEM = {
  natureza: { rotulo: 'Natureza da base de cálculo', valores: tabelas.natBcCred as Record<string, string> },
  origem: { rotulo: 'Origem do crédito', valores: valoresDo('A170', 'IND_ORIG_CRED') },
};
const IDENTIFICACAO = [['numero', 'Número *'], ['serie', 'Série'], ['subserie', 'Subsérie'], ['dataDocumento', 'Data do documento *', 'date']];
const DADOS_NOTA = [
  ['chave', 'Chave ou código da NFS-e'], ['dataExecucao', 'Data de execução', 'date'],
  ['valorDocumento', 'Valor da nota'], ['valorDesconto', 'Desconto da nota'],
  ['pisRetido', 'PIS retido'], ['cofinsRetida', 'Cofins retida'], ['valorIss', 'ISS'],
];
const DADOS_ITEM = [['descricaoComplementar', 'Descrição complementar'], ['valorItem', 'Valor do item *'],
  ['valorDesconto', 'Desconto'], ['centroCusto', 'Centro de custo']];
const TRIBUTO = [['cst', 'CST *', CST_PIS_COFINS], ['base', 'Base de cálculo'], ['aliquota', 'Alíquota (%)'], ['valor', 'Valor']];
const inicial = () => ({ produto: VAZIA, conta: VAZIA, dados: {} as Valores, pis: {} as Valores, cofins: {} as Valores });
type Item = ReturnType<typeof inicial>;
type Seletor = { tipo: 'participante' } | { tipo: 'produto' | 'conta'; indice: number };

function texto(v: Valores, campo: string) {
  return v[campo]?.trim() || undefined;
}
function tributo(v: Valores): TributoImport {
  return { cst: texto(v, 'cst') ?? '', base: texto(v, 'base'), aliquota: texto(v, 'aliquota'), valor: texto(v, 'valor') };
}

export function IncluirServico({ escrituracoes, versao, aoFechar, aoIncluir }: {
  escrituracoes: Escrituracao[]; versao: number; aoFechar: () => void; aoIncluir: () => void;
}) {
  const destinos = useMemo(() => escrituracoes.flatMap((e) =>
    [...indices(e).estabs.keys()].map((cnpj) => ({ e, cnpj }))), [escrituracoes]);
  const [indice, setIndice] = useState(0);
  const [seletor, setSeletor] = useState<Seletor | null>(null);
  const [nota, setNota] = useState<Valores>({ operacao: '0', emitente: '1', situacao: '00', pagamento: '1' });
  const [participante, setParticipante] = useState<Referencia>(VAZIA);
  const [itens, setItens] = useState<Item[]>([inicial()]);
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararInclusao> & { versao: number }) | null>(null);
  const destino = destinos[indice];
  const cancelada = nota.situacao === '02';
  const contratado = nota.operacao === '0';
  const voltar = () => setSeletor(null);
  const mudarItem = (i: number, mudanca: Partial<Item>) => setItens((lista) => lista.map((item, j) => i === j ? { ...item, ...mudanca } : item));
  const revisar = () => {
    setErro('');
    try {
      if (!destino) throw new Error('Selecione uma escrituração.');
      const valoresNota = cancelada ? IDENTIFICACAO.map(([campo]) => nota[campo] ?? '') : Object.values(nota);
      const valoresItens = cancelada ? [] : itens.flatMap((item) => [item.dados, item.pis, item.cofins].flatMap(Object.values));
      if ([...valoresNota, ...valoresItens].some((s) => /[|\r\n]/.test(s))) throw new Error('Os campos não podem conter barras verticais nem quebras de linha.');
      const { e, cnpj } = destino;
      const novos: NovoCadastro[] = [];
      const codigoParticipante = resolverCadastro(novos, '0150', participante);
      const pessoa = participante.novo ?? opcoesCadastro(e, cnpj, '0150')?.get(codigoParticipante);
      const comum = {
        tipo: 'servico' as const, periodo: periodoIso(e.periodo), operacao: contratado ? 'contratado' as const : 'prestado' as const,
        emissao: nota.emitente === '0' ? 'propria' as const : 'terceiros' as const,
        numero: texto(nota, 'numero') ?? '', serie: texto(nota, 'serie'), subserie: texto(nota, 'subserie'),
        dataDocumento: nota.dataDocumento ?? '', participante: pessoa ? participanteDoCadastro(pessoa) : undefined,
      };
      const linhas = (): ItemServicoImport[] => itens.map(({ dados, produto, conta, pis, cofins }) => {
        const codigo = resolverCadastro(novos, '0200', produto);
        const existente = opcoesCadastro(e, cnpj, '0200')?.get(codigo);
        const campoProduto = (campo: string) => produto.novo?.[campo] ?? (existente ? get(existente, campo) : '');
        return {
          codigo, descricao: campoProduto('DESCR_ITEM'), codigoServico: campoProduto('COD_LST'),
          descricaoComplementar: texto(dados, 'descricaoComplementar'), valorItem: texto(dados, 'valorItem') ?? '',
          valorDesconto: texto(dados, 'valorDesconto'), centroCusto: texto(dados, 'centroCusto'),
          contaContabil: resolverCadastro(novos, '0500', conta),
          natBcCred: contratado ? texto(dados, 'natureza') : undefined,
          indOrigCred: contratado ? texto(dados, 'origem') as ItemServicoImport['indOrigCred'] : undefined,
          pis: tributo(pis), cofins: tributo(cofins),
        };
      });
      const documento: ServicoImport = cancelada ? { ...comum, situacao: '02' } : {
        ...comum, situacao: '00', chave: texto(nota, 'chave'), dataExecucao: texto(nota, 'dataExecucao'),
        indPagamento: nota.pagamento as ServicoImport['indPagamento'],
        valorDocumento: texto(nota, 'valorDocumento'), valorDesconto: texto(nota, 'valorDesconto'),
        pisRetido: texto(nota, 'pisRetido'), cofinsRetido: texto(nota, 'cofinsRetida'), valorIss: texto(nota, 'valorIss'),
        itens: linhas(),
      };
      setPrevia({ ...prepararInclusao(e, cnpj, novos, documento, { codigoParticipante: codigoParticipante || undefined }), versao });
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  if (destino && seletor?.tipo === 'participante') return <SubtelaCadastro tipo="0150" contexto="serviço"
    escrituracoes={escrituracoes} destino={destino} atual={participante} aoVoltar={voltar}
    aoEscolher={(v) => { setParticipante(v); voltar(); }} />;
  if (destino && seletor?.tipo === 'produto') return <SubtelaCadastro tipo="0200" contexto="serviço"
    escrituracoes={escrituracoes} destino={destino} atual={itens[seletor.indice].produto} aoVoltar={voltar}
    aoEscolher={(produto) => { mudarItem(seletor.indice, { produto }); voltar(); }} />;
  if (destino && seletor?.tipo === 'conta') return <SubtelaCadastroItem tipo="0500" escrituracoes={escrituracoes}
    destino={destino} atual={itens[seletor.indice].conta} aoVoltar={voltar}
    aoEscolher={(conta) => { mudarItem(seletor.indice, { conta }); voltar(); }} />;

  return <Dialogo titulo="Incluir nota fiscal de serviço (A100/A170)" tamanho="largo" aoFechar={aoFechar} rodape={<>
    <button onClick={previa ? () => { setPrevia(null); setErro(''); } : aoFechar}>{previa ? 'Voltar ao formulário' : 'Cancelar'}</button>
    <button className="primario" disabled={!destino} onClick={() => {
      if (!previa) return revisar();
      try {
        if (previa.versao !== versao) throw new Error('Os dados mudaram. Volte e revise a nota novamente.');
        previa.confirmar();
        aoIncluir();
      } catch (e) { setErro((e as Error).message); }
    }}>{previa ? 'Confirmar inclusão' : 'Revisar inclusão'}</button>
  </>}>
    {erro && <p role="alert" className="aviso erro">{erro}</p>}
    {previa ? <>
      <p>{cancelada ? 'Será incluída uma nota de serviço cancelada, sem itens.' : `Será incluída uma nota de serviço com ${itens.length} item(ns).`}</p>
      {previa.avisos.length > 0 && <ul>{previa.avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>}
    </> : <>
      <label>Estabelecimento e período
        <select value={indice} onChange={(ev) => {
          setIndice(Number(ev.target.value)); setParticipante(VAZIA);
          setItens((lista) => lista.map((item) => ({ ...item, produto: VAZIA, conta: VAZIA })));
        }}>
          {destinos.map(({ e, cnpj }, i) => <option key={i} value={i}>{periodoIso(e.periodo)} · {cnpj} · {e.nomeArquivo}</option>)}
        </select>
      </label>
      {!destino ? <p>Nenhum estabelecimento disponível nas escriturações carregadas.</p> : <>
        <fieldset><legend>Nota fiscal de serviço (A100)</legend>
          <div className="inclusao-botoes-item">
            <BotaoCadastro tipo="0150" rotulo="Participante" valor={participante} abrir={() => setSeletor({ tipo: 'participante' })} />
          </div>
          <div className="inclusao-campos">
            {Object.entries(OPCOES_NOTA).filter(([campo]) => !cancelada || campo !== 'pagamento').map(([campo, { rotulo, valores }]) =>
              <SeletorCampo key={campo} rotulo={rotulo} opcoes={Object.entries(valores)} opcional={false}
                valor={nota[campo]} aoAlterar={(codigo) => setNota({ ...nota, [campo]: codigo })} />)}
          </div>
          <Campos campos={IDENTIFICACAO} valores={nota} mudar={setNota} />
          {!cancelada && <>
            <Campos campos={DADOS_NOTA} valores={nota} mudar={setNota} />
            <p className="fraco">As bases e os valores de PIS e Cofins da nota são somados a partir dos itens.</p>
          </>}
        </fieldset>
        {!cancelada && <>
          {itens.map((item, i) => <fieldset key={i}><legend>Item {i + 1} (A170)</legend>
            <div className="inclusao-botoes-item">
              <BotaoCadastro tipo="0200" rotulo="Código do item" valor={item.produto} abrir={() => setSeletor({ tipo: 'produto', indice: i })} />
              <BotaoCadastro tipo="0500" rotulo="Conta contábil" valor={item.conta} abrir={() => setSeletor({ tipo: 'conta', indice: i })} />
            </div>
            {contratado && <div className="inclusao-campos">
              {Object.entries(OPCOES_ITEM).map(([campo, { rotulo, valores }]) =>
                <SeletorCampo key={campo} rotulo={rotulo} opcoes={Object.entries(valores)}
                  valor={item.dados[campo] ?? (campo === 'origem' ? '0' : '')}
                  aoAlterar={(codigo) => mudarItem(i, { dados: { ...item.dados, [campo]: codigo } })} />)}
            </div>}
            <Campos campos={DADOS_ITEM} valores={item.dados} mudar={(dados) => mudarItem(i, { dados })} />
            <div className="inclusao-campos">
              <fieldset><legend>PIS/Pasep</legend><Campos campos={TRIBUTO} calculos={CALCULO_TRIBUTO} valores={item.pis} mudar={(pis) => mudarItem(i, { pis })} /></fieldset>
              <fieldset><legend>Cofins</legend><Campos campos={TRIBUTO} calculos={CALCULO_TRIBUTO} valores={item.cofins} mudar={(cofins) => mudarItem(i, { cofins })} /></fieldset>
            </div>
            {itens.length > 1 && <button onClick={() => setItens((lista) => lista.filter((_, j) => j !== i))}>Remover item</button>}
          </fieldset>)}
          <button onClick={() => setItens((lista) => [...lista, inicial()])}>Acrescentar item de serviço</button>
        </>}
      </>}
    </>}
  </Dialogo>;
}
