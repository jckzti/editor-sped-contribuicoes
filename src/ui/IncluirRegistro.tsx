import { useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { DocumentoImport, ItemImport, NotaImport } from '../core/importacao.tipos';
import { get, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import { periodoIso } from '../core/util';
import { Dialogo } from './Dialogo';
import { codigoCadastro, copiarParticipante, listarParticipantes, nomeCadastro, opcoesCadastro, participanteDoCadastro, prepararInclusao, type NovoCadastro, type TipoCadastro, type Valores } from './inclusaoManual';

type Referencia = { codigo: string; novo?: Valores; unidade?: Referencia };
const NOVO = '__novo__';
const VAZIA: Referencia = { codigo: '' };
const valoresC100 = (nome: string) => leiaute.registros.C100.campos.find((campo) => campo.nome === nome)!.valores!;
const SITUACOES_C100 = Object.entries(valoresC100('COD_SIT'));
const INDICADORES_C100 = [
  { campo: 'indPagamento', rotulo: 'Indicador de pagamento', valores: { ...valoresC100('IND_PGTO'), '9': 'Sem pagamento' } },
  { campo: 'indFrete', rotulo: 'Indicador de frete', valores: valoresC100('IND_FRT') },
] as const;
const SITUACOES_SEM_ITENS = ['02', '03', '04', '05'];
const IDENTIFICACAO_NOTA = [
  ['modelo', 'Modelo'], ['serie', 'Série'], ['numero', 'Número'], ['chave', 'Chave de acesso'],
];
const CAMPOS_NOTA = [ ['dataDocumento', 'Data do documento', 'date'], ['dataEntradaSaida', 'Data de entrada ou saída', 'date'],
  ['valorDocumento', 'Valor do documento'],
  ['mercadorias', 'Valor das mercadorias'], ['desconto', 'Desconto'], ['frete', 'Frete'], ['seguro', 'Seguro'], ['outrasDespesas', 'Outras despesas'],
];
const CAMPOS_ITEM = [
  ['quantidade', 'Quantidade'], ['valorItem', 'Valor total do item'], ['valorDesconto', 'Desconto'], ['cfop', 'CFOP'],
  ...['PIS', 'COFINS', 'ICMS', 'IPI'].flatMap((t) => [
    [t + 'Cst', 'CST ' + t], [t + 'Base', 'Base ' + t], [t + 'Aliquota', 'Alíquota ' + t], [t + 'Valor', 'Valor ' + t],
  ]),
  ['ICMSBaseSt', 'Base ICMS ST'], ['ICMSValorSt', 'Valor ICMS ST'],
];
interface ItemForm { valores: Valores; produto: Referencia; unidade: Referencia; natureza: Referencia; conta: Referencia }
const itemInicial = (): ItemForm => ({ valores: {}, produto: VAZIA, unidade: VAZIA, natureza: VAZIA, conta: VAZIA });

function Campos({ campos, valores, mudar }: {
  campos: string[][]; valores: Valores; mudar: (v: Valores) => void;
}) {
  return <div className="inclusao-campos">{campos.map(([id, rotulo, tipo]) => <label key={id}>
    {rotulo}
    <input type={tipo || 'text'} value={valores[id] ?? ''} onChange={(ev) => mudar({ ...valores, [id]: ev.target.value })} />
  </label>)}</div>;
}


function SubtelaParticipantes({ escrituracoes, destino, atual, aoEscolher, aoVoltar }: {
  escrituracoes: Escrituracao[]; destino: { e: Escrituracao; cnpj: string }; atual: Referencia;
  aoEscolher: (v: Referencia) => void; aoVoltar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<Valores | null>(null);
  const locais = opcoesCadastro(destino.e, destino.cnpj, '0150') ?? new Map<string, Registro>();
  const participantes = useMemo(() => listarParticipantes(escrituracoes, destino.e, destino.cnpj), [escrituracoes, destino]);
  const encontrados = participantes.filter(({ registro, codigo }) => {
    const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
    const termo = normalizar(busca.trim());
    const doc = get(registro, 'CNPJ') || get(registro, 'CPF');
    return normalizar(codigo).includes(termo) || normalizar(get(registro, 'NOME')).includes(termo)
      || (/^[\d./-]+$/.test(termo) && doc.includes(termo.replace(/\D/g, '')));
  });
  return <Dialogo key={novo ? 'novo' : 'lista'} titulo={novo ? 'Novo participante (0150)' : 'Selecionar participante'}
    tamanho="largo" aoFechar={aoVoltar} rodape={<>
      <button onClick={novo ? () => setNovo(null) : aoVoltar}>{novo ? 'Voltar à lista' : 'Voltar à inclusão'}</button>
      {novo ? <button className="primario" onClick={() => aoEscolher({ codigo: '', novo })}>Usar cadastro na nota</button>
        : <button className="primario" onClick={() => setNovo(atual.novo ?? {})}>Criar novo cadastro</button>}
    </>}>
    {novo ? <>
      <p>O cadastro será gravado junto com a nota ao confirmar a inclusão.</p>
      <Campos campos={camposCadastro('0150')} valores={novo} mudar={setNovo} />
    </> : <>
      <label className="participantes-busca">Buscar por nome, CNPJ, CPF ou código
        <input type="search" autoFocus value={busca} onChange={(ev) => setBusca(ev.target.value)} />
      </label>
      <p role="status">{encontrados.length} de {participantes.length} participantes nas escriturações abertas.</p>
      {encontrados.length === 0 ? <p>Nenhum participante encontrado.</p> : <div className="participantes-lista">
        <table><thead><tr><th>Código</th><th>Nome</th><th>CNPJ ou CPF</th><th>Cadastro</th><th>Ação</th></tr></thead>
          <tbody>{encontrados.map(({ codigo, registro, local, origem }, i) => <tr key={i}>
            <td>{codigo}</td><td>{get(registro, 'NOME')}</td><td>{get(registro, 'CNPJ') || get(registro, 'CPF') || '—'}</td>
            <td>{local ? 'Neste estabelecimento e período' : origem}</td>
            <td><button type="button" onClick={() => {
              if (local) aoEscolher({ codigo });
              else {
                const copia = copiarParticipante(registro, locais);
                if (typeof copia === 'string') aoEscolher({ codigo: copia });
                else setNovo(copia);
              }
            }}>{local ? 'Selecionar' : 'Usar participante'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </Dialogo>;
}
function SeletorCadastro({ e, cnpj, tipo, valor, mudar, rotulo = nomeCadastro[tipo] }: {
  e: Escrituracao; cnpj: string; tipo: TipoCadastro; valor: Referencia;
  mudar: (v: Referencia) => void; rotulo?: string;
}) {
  const existentes = opcoesCadastro(e, cnpj, tipo);
  const desc = { '0150': 'NOME', '0190': 'DESCR', '0200': 'DESCR_ITEM', '0400': 'DESCR_NAT', '0500': 'NOME_CTA' }[tipo];
  return <>
    <label>{rotulo}
      <select value={valor.novo ? NOVO : valor.codigo} onChange={(ev) =>
        mudar(ev.target.value === NOVO ? { codigo: '', novo: {} } : { codigo: ev.target.value })}>
        <option value="">Selecione</option>
        <option value={NOVO}>Criar novo cadastro</option>
        {[...existentes ?? []].map(([codigo, reg]) => <option key={codigo} value={codigo}>{codigo} · {get(reg, desc)}</option>)}
      </select>
    </label>
    {valor.novo && <fieldset><legend>Novo cadastro de {nomeCadastro[tipo].toLowerCase()}</legend>
      <Campos campos={camposCadastro(tipo)} valores={valor.novo} mudar={(novo) => mudar({ ...valor, novo })} />
      {tipo === '0200' && <SeletorCadastro e={e} cnpj={cnpj} tipo="0190" rotulo="Unidade de inventário"
        valor={valor.unidade ?? VAZIA} mudar={(unidade) => mudar({ ...valor, unidade })} />}
    </fieldset>}
  </>;
}

function camposCadastro(tipo: TipoCadastro): string[][] {
  return leiaute.registros[tipo].campos.slice(1).filter((c) => tipo !== '0200' || c.nome !== 'UNID_INV')
    .map((c) => [c.nome, c.descricao + (c.obrig === 'S' ? ' *' : '')]);
}

export function IncluirRegistro({ escrituracoes, cadastro, aoFechar, aoIncluir, versao }: {
  escrituracoes: Escrituracao[]; cadastro?: '0150' | '0200'; aoFechar: () => void; aoIncluir: () => void; versao: number;
}) {
  const destinos = useMemo(() => escrituracoes.flatMap((e) => [...indices(e).estabs].map(([cnpj]) => ({ e, cnpj }))), [escrituracoes]);
  const [destino, setDestino] = useState(0);
  const [modo, setModo] = useState('nota');
  const [nota, setNota] = useState<Valores>({ operacao: 'entrada', emissao: 'terceiros', modelo: '55', situacao: '00', indPagamento: '1', indFrete: '9' });
  const notaSemItens = modo === 'nota' && SITUACOES_SEM_ITENS.includes(nota.situacao);
  const [notaExistente, setNotaExistente] = useState('');
  const [participante, setParticipante] = useState<Referencia>(VAZIA);
  const [selecionandoParticipante, setSelecionandoParticipante] = useState(false);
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
      const camposPreenchidos = notaSemItens ? IDENTIFICACAO_NOTA.map(([campo]) => nota[campo] ?? '')
        : [...Object.values(nota), ...itens.flatMap((item) => Object.values(item.valores))];
      if (camposPreenchidos.some((texto) => /[|\r\n]/.test(texto))) {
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
      if (notaSemItens) {
        preparar({
          tipo: 'nota', periodo: periodoIso(e.periodo), situacao: nota.situacao,
          operacao: nota.operacao === 'saida' ? 'saida' : 'entrada', emissao: nota.emissao === 'propria' ? 'propria' : 'terceiros',
          modelo: nota.modelo?.trim() || undefined, serie: nota.serie?.trim(), numero: nota.numero?.trim() ?? '',
          chave: nota.chave?.trim() || undefined, dataDocumento: '', participante: { nome: '' }, itens: [],
        });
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
      for (const { campo, rotulo, valores } of INDICADORES_C100) {
        const codigo = v(campo);
        if (codigo && !Object.hasOwn(valores, codigo)) throw new Error(`${rotulo} inválido.`);
      }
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

  const registroParticipante = alvo && opcoesCadastro(alvo.e, alvo.cnpj, '0150')?.get(participante.codigo);
  if (selecionandoParticipante && alvo) return <SubtelaParticipantes escrituracoes={escrituracoes} destino={alvo} atual={participante}
    aoEscolher={(v) => { setParticipante(v); setSelecionandoParticipante(false); }} aoVoltar={() => setSelecionandoParticipante(false)} />;

  return <Dialogo titulo={cadastro ? `Incluir ${nomeCadastro[cadastro].toLowerCase()}` : 'Incluir documento ou itens'}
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
      <p>{cadastro ? 'O cadastro será incluído no estabelecimento e período selecionados.' : notaSemItens ? 'Será incluída uma nota sem itens.' : `Serão incluídos ${itens.length} item(ns)${modo === 'nota' ? ' em uma nota nova' : ' na nota selecionada'}.`}</p>
      {previa.avisos.length > 0 && <ul>{previa.avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>}
    </> : <>
      <label>Estabelecimento e período
        <select value={destino} onChange={(ev) => {
          setDestino(Number(ev.target.value)); setNotaExistente(''); setParticipante(VAZIA);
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
          <select value={modo} onChange={(ev) => setModo(ev.target.value)}>
            <option value="nota">Nota fiscal com itens</option><option value="itens">Itens em nota existente</option>
          </select>
        </label>
        {modo === 'nota' ? <fieldset><legend>Dados da nota fiscal</legend>
          <label>Operação<select value={nota.operacao} onChange={(ev) => setNota({ ...nota, operacao: ev.target.value })}>
            <option value="entrada">Entrada</option><option value="saida">Saída</option>
          </select></label>
          <label>Emissão<select value={nota.emissao} onChange={(ev) => setNota({ ...nota, emissao: ev.target.value })}>
            <option value="terceiros">Terceiros</option><option value="propria">Própria</option>
          </select></label>
          {!notaSemItens && <button type="button" onClick={() => setSelecionandoParticipante(true)}>
            Participante: {participante.novo?.NOME || (registroParticipante ? participante.codigo + ' · ' + get(registroParticipante, 'NOME') : 'Selecionar')}
          </button>}
          <label>Situação
            <select value={nota.situacao} onChange={(ev) => setNota({ ...nota, situacao: ev.target.value })}>
              {SITUACOES_C100.map(([codigo, descricao]) => (
                <option key={codigo} value={codigo}>{codigo} · {descricao}</option>
              ))}
            </select>
          </label>
          <Campos campos={IDENTIFICACAO_NOTA} valores={nota} mudar={setNota} />
          {!notaSemItens && <>
            <div className="inclusao-campos">
              {INDICADORES_C100.map(({ campo, rotulo, valores }) => <label key={campo}>{rotulo}
                <select value={nota[campo]} onChange={(ev) => setNota({ ...nota, [campo]: ev.target.value })}>
                  {Object.entries(valores).map(([codigo, descricao]) => <option key={codigo} value={codigo}>{codigo} · {descricao}</option>)}
                </select>
              </label>)}
            </div>
            <Campos campos={CAMPOS_NOTA} valores={nota} mudar={setNota} />
          </>}
        </fieldset> : <label>Nota existente
          <select value={notaExistente} onChange={(ev) => setNotaExistente(ev.target.value)}>
            <option value="">Selecione</option>
            {notas.map((r, i) => <option key={i} value={i}>{get(r, 'NUM_DOC')} · Série {get(r, 'SER')} · {get(r, 'COD_PART')} · {get(r, 'CHV_NFE') || get(r, 'DT_DOC')}</option>)}
          </select>
        </label>}
        {!notaSemItens && <>
        {itens.map((item, i) => <fieldset key={i}><legend>Item {i + 1}</legend>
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
