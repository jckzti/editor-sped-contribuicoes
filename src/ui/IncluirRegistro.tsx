import { useId, useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { DocumentoImport, ItemImport, NotaImport } from '../core/importacao.tipos';
import { get, leiaute, listar, type Escrituracao } from '../core/modelo';
import { periodoIso } from '../core/util';
import { camposCredito, camposForma, camposServico, formaEspecial, FORMAS_INCLUSAO, montarForma, type CampoInclusao } from './formasInclusao';
import { Dialogo } from './Dialogo';
import { codigoCadastro, nomeCadastro, opcoesCadastro, participanteDoCadastro, prepararInclusao, type NovoCadastro, type TipoCadastro, type Valores } from './inclusaoManual';

type Referencia = { codigo: string; novo?: Valores; unidade?: Referencia };
const VAZIA: Referencia = { codigo: '' };
const CAMPOS_NOTA: CampoInclusao[] = [
  ['modelo', 'Modelo'], ['situacao', 'Situação'], ['serie', 'Série'], ['numero', 'Número'],
  ['chave', 'Chave de acesso'], ['dataDocumento', 'Data do documento', 'date'], ['dataEntradaSaida', 'Data de entrada ou saída', 'date'],
  ['indPagamento', 'Indicador de pagamento'], ['indFrete', 'Indicador de frete'], ['valorDocumento', 'Valor do documento'],
  ['mercadorias', 'Valor das mercadorias'], ['desconto', 'Desconto'], ['frete', 'Frete'], ['seguro', 'Seguro'], ['outrasDespesas', 'Outras despesas'],
];
const CAMPOS_ITEM: CampoInclusao[] = [
  ['quantidade', 'Quantidade'], ['valorItem', 'Valor total do item'], ['valorDesconto', 'Desconto'], ['cfop', 'CFOP'],
  ...['PIS', 'COFINS', 'ICMS', 'IPI'].flatMap((t): CampoInclusao[] => [
    [t + 'Cst', 'CST ' + t], [t + 'Base', 'Base ' + t], [t + 'Aliquota', 'Alíquota ' + t], [t + 'Valor', 'Valor ' + t],
  ]),
  ['ICMSBaseSt', 'Base ICMS ST'], ['ICMSValorSt', 'Valor ICMS ST'],
];
interface ItemForm { valores: Valores; produto: Referencia; unidade: Referencia; natureza: Referencia; conta: Referencia }
const itemInicial = (): ItemForm => ({ valores: {}, produto: VAZIA, unidade: VAZIA, natureza: VAZIA, conta: VAZIA });

function Campos({ campos, valores, mudar }: {
  campos: CampoInclusao[]; valores: Valores; mudar: (v: Valores) => void;
}) {
  return <div className="inclusao-campos">{campos.map(([id, rotulo, tipo]) => <label key={id}>
    {rotulo}
    {typeof tipo === 'string' || tipo === undefined
      ? <input type={tipo || 'text'} value={valores[id] ?? ''} onChange={(ev) => mudar({ ...valores, [id]: ev.target.value })} />
      : <select value={valores[id] ?? ''} onChange={(ev) => mudar({ ...valores, [id]: ev.target.value })}>
        <option value="">Selecione</option>{tipo.map(([codigo, nome]) => <option key={codigo} value={codigo}>{codigo} · {nome}</option>)}
      </select>}
  </label>)}</div>;
}

function SeletorCadastro({ e, cnpj, tipo, valor, mudar, rotulo = nomeCadastro[tipo] }: {
  e: Escrituracao; cnpj: string; tipo: TipoCadastro; valor: Referencia;
  mudar: (v: Referencia) => void; rotulo?: string;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const existentes = opcoesCadastro(e, cnpj, tipo);
  const desc = { '0150': 'NOME', '0190': 'DESCR', '0200': 'DESCR_ITEM', '0400': 'DESCR_NAT', '0500': 'NOME_CTA' }[tipo];
  const atual = existentes?.get(valor.codigo);
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const encontrados = aberto ? [...existentes ?? []].filter(([codigo, reg]) => {
    const descricao = get(reg, desc);
    const documento = tipo === '0150' ? get(reg, 'CNPJ') || get(reg, 'CPF') : '';
    return `${codigo} ${descricao} ${documento}`.toLocaleLowerCase('pt-BR').includes(termo);
  }) : [];
  const escolher = (novo: Referencia) => {
    mudar(novo);
    setAberto(false);
    setBusca('');
  };
  return <>
    <div className="inclusao-seletor">
      <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(!aberto)}>
        {rotulo}: {valor.novo ? 'Novo cadastro' : atual ? `${valor.codigo} · ${get(atual, desc)}` : 'Selecionar'}
      </button>
      {aberto && <div id={id} className="inclusao-opcoes">
        <label>Buscar por código ou nome{tipo === '0150' ? ', CPF ou CNPJ' : ''}
          <input autoFocus type="search" value={busca} onChange={(ev) => setBusca(ev.target.value)} />
        </label>
        <div className="inclusao-resultados" aria-label={`Cadastros de ${rotulo.toLowerCase()}`}>
          {encontrados.length === 0 && <p>Nenhum cadastro encontrado neste estabelecimento e período.</p>}
          {encontrados.slice(0, 100).map(([codigo, reg]) =>
            <button type="button" key={codigo} onClick={() => escolher({ codigo })}>{codigo} · {get(reg, desc)}</button>)}
        </div>
        {encontrados.length > 100 && <p>Mostrando 100 de {encontrados.length}. Refine a busca para encontrar outros cadastros.</p>}
        <button type="button" onClick={() => escolher({ codigo: '', novo: valor.novo ?? {}, unidade: valor.unidade })}>Criar novo cadastro</button>
        {(valor.codigo || valor.novo) && <button type="button" onClick={() => escolher(VAZIA)}>Limpar seleção</button>}
      </div>}
    </div>
    {valor.novo && <fieldset><legend>Novo cadastro de {nomeCadastro[tipo].toLowerCase()}</legend>
      <Campos campos={camposCadastro(tipo)} valores={valor.novo} mudar={(novo) => mudar({ ...valor, novo })} />
      {tipo === '0200' && <SeletorCadastro e={e} cnpj={cnpj} tipo="0190" rotulo="Unidade de inventário"
        valor={valor.unidade ?? VAZIA} mudar={(unidade) => mudar({ ...valor, unidade })} />}
    </fieldset>}
  </>;
}

function camposCadastro(tipo: TipoCadastro): CampoInclusao[] {
  return leiaute.registros[tipo].campos.slice(1).filter((c) => tipo !== '0200' || c.nome !== 'UNID_INV')
    .map((c) => [c.nome, c.descricao + (c.obrig === 'S' ? ' *' : '')]);
}

export function IncluirRegistro({ escrituracoes, cadastro, tipoInicial, aoFechar, aoIncluir, versao }: {
  escrituracoes: Escrituracao[]; cadastro?: '0150' | '0200'; tipoInicial: string; aoFechar: () => void; aoIncluir: () => void; versao: number;
}) {
  const destinos = useMemo(() => escrituracoes.flatMap((e) => [...indices(e).estabs].map(([cnpj]) => ({ e, cnpj }))), [escrituracoes]);
  const [destino, setDestino] = useState(0);
  const [modo, setModo] = useState(tipoInicial);
  const [camposExtras, setCamposExtras] = useState<Valores>({});
  const [conta, setConta] = useState<Referencia>(VAZIA);
  const [produtoOperacao, setProdutoOperacao] = useState<Referencia>(VAZIA);
  const forma = formaEspecial(modo) ? FORMAS_INCLUSAO[modo] : undefined;
  const cancelarServico = modo === 'servico' && camposExtras.situacao === '02';
  const [nota, setNota] = useState<Valores>({ operacao: 'entrada', emissao: 'terceiros', modelo: '55' });
  const [notaExistente, setNotaExistente] = useState('');
  const [participante, setParticipante] = useState<Referencia>(VAZIA);
  const [itens, setItens] = useState<ItemForm[]>([itemInicial()]);
  const [dadosCadastro, setDadosCadastro] = useState<Referencia>({ codigo: '', novo: {} });
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararInclusao> & { versao: number }) | null>(null);
  const alvo = destinos[destino];
  const notas = useMemo(() => alvo ? listar(alvo.e, 'C100').filter((r) => r.pai?.reg === 'C010' && get(r.pai, 'CNPJ') === alvo.cnpj) : [], [alvo]);
  const atualizarItem = (i: number, mudanca: Partial<ItemForm>) => setItens((lista) => lista.map((item, j) => j === i ? { ...item, ...mudanca } : item));

  const revisar = () => {
    setErro('');
    try {
      if (!alvo) throw new Error('Selecione uma escrituração.');
      const { e, cnpj } = alvo;
      if ([...Object.values(nota), ...itens.flatMap((item) => Object.values(item.valores))].some((texto) => /[|\r\n]/.test(texto))) {
        throw new Error('Os campos da nota e dos itens não podem conter barras verticais nem quebras de linha.');
      }
      const novos: NovoCadastro[] = [];
      const resolver = (tipo: TipoCadastro, valor: Referencia): string => {
        if (!valor.novo) return valor.codigo;
        const valores = tipo === '0200'
          ? { ...valor.novo, UNID_INV: resolver('0190', valor.unidade ?? VAZIA) } : valor.novo;
        const codigo = valores[codigoCadastro[tipo]]?.trim() ?? '';
        const anterior = novos.find((c) => c.tipo === tipo && c.valores[codigoCadastro[tipo]]?.trim() === codigo);
        if (!anterior) novos.push({ tipo, valores });
        else if (JSON.stringify(anterior.valores) !== JSON.stringify(valores)) throw new Error(`Há dados diferentes para o cadastro ${codigo}.`);
        return codigo;
      };
      const preparar = (documento?: DocumentoImport, selecao?: { nota?: typeof notas[number]; codigoParticipante?: string }) =>
        setPrevia({ ...prepararInclusao(e, cnpj, novos, documento, selecao), versao });
      if (cadastro) {
        resolver(cadastro, dadosCadastro);
        preparar();
        return;
      }
      if (formaEspecial(modo)) {
        const codigoParticipante = forma?.participante && (participante.codigo || participante.novo) ? resolver('0150', participante) : undefined;
        const pessoa = participante.novo ?? (codigoParticipante ? opcoesCadastro(e, cnpj, '0150')?.get(codigoParticipante) : undefined);
        const contaContabil = forma?.conta ? resolver('0500', conta) || undefined : undefined;
        const codItem = modo === 'f100' ? resolver('0200', produtoOperacao) || undefined : undefined;
        const complementos = forma?.conjunto && !cancelarServico ? itens.map((item) => {
          const contaContabil = resolver('0500', item.conta) || undefined;
          if (modo !== 'servico') return { valores: item.valores, contaContabil };
          const codigo = resolver('0200', item.produto);
          const existente = opcoesCadastro(e, cnpj, '0200')?.get(codigo);
          const campo = (nome: string) => (item.produto.novo?.[nome] ?? (existente ? get(existente, nome) : '')).trim();
          const unidade = resolver('0190', item.unidade) || (item.produto.novo ? item.produto.unidade?.novo?.UNID || item.produto.unidade?.codigo : campo('UNID_INV'));
          return { valores: item.valores, contaContabil, produto: { codigo, descricao: campo('DESCR_ITEM'), unidade, codigoServico: campo('COD_LST') } };
        }) : [];
        preparar(montarForma(modo, camposExtras, periodoIso(e.periodo), complementos,
          pessoa ? participanteDoCadastro(pessoa) : undefined, contaContabil, codItem),
          { codigoParticipante: codigoParticipante || undefined });
        return;
      }
      const linhas: ItemImport[] = itens.map((item) => {
        const codigo = resolver('0200', item.produto);
        const produto = item.produto.novo ?? opcoesCadastro(e, cnpj, '0200')?.get(codigo);
        const doProduto = (campo: string) => item.produto.novo?.[campo] ?? (produto && 'reg' in produto ? get(produto as typeof notas[number], campo) : '');
        const unidade = resolver('0190', item.unidade) || (item.produto.novo ? item.produto.unidade?.novo?.UNID || item.produto.unidade?.codigo : doProduto('UNID_INV')) || '';
        const natureza = resolver('0400', item.natureza);
        const contaContabil = resolver('0500', item.conta);
        const v = (campo: string) => item.valores[campo]?.trim() || undefined;
        const t = (nome: string) => ({ cst: v(nome + 'Cst'), base: v(nome + 'Base'), aliquota: v(nome + 'Aliquota'), valor: v(nome + 'Valor') });
        return {
          codigo, descricao: doProduto('DESCR_ITEM'), ncm: doProduto('COD_NCM'), unidade,
          quantidade: v('quantidade') ?? '', valorItem: v('valorItem') ?? '', valorDesconto: v('valorDesconto'), cfop: v('cfop') ?? '',
          pis: { ...t('PIS'), cst: v('PISCst') ?? '' }, cofins: { ...t('COFINS'), cst: v('COFINSCst') ?? '' },
          icms: { ...t('ICMS'), baseSt: v('ICMSBaseSt'), valorSt: v('ICMSValorSt') }, ipi: t('IPI'),
          contaContabil, natOperacao: natureza ? { codigo: natureza } : undefined,
        };
      });
      const periodo = periodoIso(e.periodo);
      if (modo === 'itens') {
        const selecionada = notaExistente === '' ? undefined : notas[Number(notaExistente)];
        if (!selecionada) throw new Error('Selecione a nota que receberá os itens.');
        preparar({ tipo: 'itens', periodo, nota: { numero: get(selecionada, 'NUM_DOC'), chave: get(selecionada, 'CHV_NFE') }, itens: linhas }, { nota: selecionada });
        return;
      }
      const codigoParticipante = resolver('0150', participante);
      const pessoa = participante.novo ?? opcoesCadastro(e, cnpj, '0150')?.get(codigoParticipante);
      if (!pessoa || !codigoParticipante) throw new Error('Selecione ou crie o participante.');
      const v = (campo: string) => nota[campo]?.trim() || undefined;
      if (['02', '03', '04', '05'].includes(v('situacao') ?? '')) {
        throw new Error('Esta situação fiscal não permite incluir uma nota com itens.');
      }
      if (v('indPagamento') && !/^[019]$/.test(v('indPagamento')!)) throw new Error('Indicador de pagamento deve ser 0, 1 ou 9.');
      if (v('indFrete') && !/^[0-49]$/.test(v('indFrete')!)) throw new Error('Indicador de frete deve ser 0, 1, 2, 3, 4 ou 9.');
      const documento: NotaImport = {
        tipo: 'nota', periodo, participante: participanteDoCadastro(pessoa), itens: linhas,
        operacao: nota.operacao === 'saida' ? 'saida' : 'entrada', emissao: nota.emissao === 'propria' ? 'propria' : 'terceiros',
        modelo: v('modelo'), situacao: v('situacao'), serie: v('serie'), numero: v('numero') ?? '', chave: v('chave'),
        dataDocumento: v('dataDocumento') ?? '', dataEntradaSaida: v('dataEntradaSaida'),
        indPagamento: v('indPagamento'), indFrete: v('indFrete'),
        totais: { documento: v('valorDocumento'), mercadorias: v('mercadorias'), desconto: v('desconto'), frete: v('frete'), seguro: v('seguro'), outrasDespesas: v('outrasDespesas') },
      };
      preparar(documento, { codigoParticipante });
    } catch (e) { setErro((e as Error).message); }
  };

  return <Dialogo titulo={cadastro ? `Incluir ${nomeCadastro[cadastro].toLowerCase()} (${cadastro})` : forma ? `Incluir ${forma.titulo}` : modo === 'nota' ? 'Incluir nota fiscal (C100)' : 'Incluir itens em nota existente (C170)'}
    tamanho="largo" aoFechar={aoFechar} rodape={<>
      <button onClick={previa ? () => setPrevia(null) : aoFechar}>{previa ? 'Voltar ao formulário' : 'Cancelar'}</button>
      <button className="primario" disabled={!alvo} onClick={() => {
        if (!previa) return revisar();
        try {
          if (previa.versao !== versao) throw new Error('Os dados mudaram. Volte ao formulário e revise a inclusão novamente.');
          previa.confirmar();
          aoIncluir();
        } catch (e) { setErro((e as Error).message); }
      }}>{previa ? 'Confirmar inclusão' : 'Revisar inclusão'}</button>
    </>}>
    {erro && <p role="alert" className="aviso erro" style={{ whiteSpace: 'pre-line' }}>{erro}</p>}
    {previa ? <>
      <p>{cadastro ? 'O cadastro será incluído no estabelecimento e período selecionados.' : forma ? `Será incluído: ${forma.titulo}.` : `Serão incluídos ${itens.length} item(ns)${modo === 'nota' ? ' em uma nota nova' : ' na nota selecionada'}.`}</p>
      {previa.avisos.length > 0 && <ul>{previa.avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>}
    </> : <>
      <label>Estabelecimento e período
        <select value={destino} onChange={(ev) => {
          setDestino(Number(ev.target.value)); setNotaExistente(''); setParticipante(VAZIA);
          setConta(VAZIA); setProdutoOperacao(VAZIA);
          setDadosCadastro((d) => ({ ...d, unidade: undefined }));
          setItens((lista) => lista.map((i) => ({ ...itemInicial(), valores: i.valores })));
        }}>
          {destinos.map(({ e, cnpj }, i) => <option key={i} value={i}>{periodoIso(e.periodo)} · {cnpj} · {e.nomeArquivo}</option>)}
        </select>
      </label>
      {!alvo && <p>Nenhum estabelecimento disponível nas escriturações carregadas.</p>}
      {alvo && (cadastro ? <>
        <Campos campos={camposCadastro(cadastro)} valores={dadosCadastro.novo ?? {}} mudar={(novo) => setDadosCadastro({ ...dadosCadastro, novo })} />
        {cadastro === '0200' && <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0190" rotulo="Unidade de inventário"
          valor={dadosCadastro.unidade ?? VAZIA} mudar={(unidade) => setDadosCadastro({ ...dadosCadastro, unidade })} />}
      </> : <>
        <label>O que incluir
          <select value={modo} onChange={(ev) => {
            setModo(ev.target.value); setErro(''); setItens([itemInicial()]);
            setCamposExtras({}); setParticipante(VAZIA); setConta(VAZIA); setProdutoOperacao(VAZIA);
          }}>
            <option value="nota">Nota fiscal com itens</option><option value="itens">Itens em nota existente</option>
            {Object.entries(FORMAS_INCLUSAO).map(([id, dados]) => <option key={id} value={id}>{dados.titulo}</option>)}
          </select>
        </label>
        {formaEspecial(modo) ? <>
          <fieldset><legend>{FORMAS_INCLUSAO[modo].titulo}</legend>
            <Campos campos={camposForma[modo]} valores={camposExtras} mudar={setCamposExtras} />
            {forma?.participante && <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0150" valor={participante} mudar={setParticipante} />}
            {forma?.conta && <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0500" valor={conta} mudar={setConta} />}
            {modo === 'f100' && <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0200" valor={produtoOperacao} mudar={setProdutoOperacao} />}
          </fieldset>
          {forma?.conjunto && !cancelarServico && <>
            {itens.map((item, i) => <fieldset key={i}><legend>{forma.conjunto} · {i + 1}</legend>
              {modo === 'servico' && <>
                <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0200" valor={item.produto} mudar={(produto) => atualizarItem(i, { produto })} />
                <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0190" valor={item.unidade} mudar={(unidade) => atualizarItem(i, { unidade })} />
              </>}
              <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0500" valor={item.conta} mudar={(conta) => atualizarItem(i, { conta })} />
              <Campos campos={modo === 'servico' ? camposServico : camposCredito} valores={item.valores} mudar={(valores) => atualizarItem(i, { valores })} />
              {itens.length > 1 && <button onClick={() => setItens(itens.filter((_, j) => j !== i))}>Remover linha</button>}
            </fieldset>)}
            <button onClick={() => setItens([...itens, itemInicial()])}>Acrescentar linha</button>
          </>}
        </> : <>
        {modo === 'nota' ? <fieldset><legend>Dados da nota fiscal (C100)</legend>
          <label>Operação<select value={nota.operacao} onChange={(ev) => setNota({ ...nota, operacao: ev.target.value })}>
            <option value="entrada">Entrada</option><option value="saida">Saída</option>
          </select></label>
          <label>Emissão<select value={nota.emissao} onChange={(ev) => setNota({ ...nota, emissao: ev.target.value })}>
            <option value="terceiros">Terceiros</option><option value="propria">Própria</option>
          </select></label>
          <SeletorCadastro e={alvo.e} cnpj={alvo.cnpj} tipo="0150" valor={participante} mudar={setParticipante} />
          <Campos campos={CAMPOS_NOTA} valores={nota} mudar={setNota} />
        </fieldset> : <label>Nota existente
          <select value={notaExistente} onChange={(ev) => setNotaExistente(ev.target.value)}>
            <option value="">Selecione</option>
            {notas.map((r, i) => <option key={i} value={i}>{get(r, 'NUM_DOC')} · Série {get(r, 'SER')} · {get(r, 'COD_PART')} · {get(r, 'CHV_NFE') || get(r, 'DT_DOC')}</option>)}
          </select>
        </label>}
        {itens.map((item, i) => <fieldset key={i}><legend>Item {i + 1} (C170)</legend>
          {([
            ['produto', '0200'], ['unidade', '0190'], ['natureza', '0400'], ['conta', '0500'],
          ] as const).map(([chave, tipo]) => <SeletorCadastro key={chave} e={alvo.e} cnpj={alvo.cnpj} tipo={tipo}
            valor={item[chave]} mudar={(valor) => atualizarItem(i, { [chave]: valor })} />)}
          <Campos campos={CAMPOS_ITEM} valores={item.valores} mudar={(valores) => atualizarItem(i, { valores })} />
          {itens.length > 1 && <button onClick={() => setItens(itens.filter((_, j) => j !== i))}>Remover item</button>}
        </fieldset>)}
        <button onClick={() => setItens([...itens, itemInicial()])}>Acrescentar item</button>
        </>}
      </>)}
    </>}
  </Dialogo>;
}
