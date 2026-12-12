import { useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { DocumentoImport, ItemImport, NotaImport } from '../core/importacao.tipos';
import { get, leiaute, listar, type Escrituracao, type Registro } from '../core/modelo';
import tabelas from '../core/tabelas.json';
import { periodoIso, spedParaIso } from '../core/util';
import { naturezaDoCfop, SelecionarCfop } from './SelecionarCfop';
import { SeletorMunicipio, SeletorPais } from './SeletoresLocalidade';
import { Dialogo } from './Dialogo';
import { alterarCampoInclusao, type CamposCalculoTributo, codigoCadastro, copiarCadastro, copiarParticipante, listarCadastros, nomeCadastro, opcoesCadastro, participanteDoCadastro, prepararInclusao, resolverCadastro, type NovoCadastro, type Referencia, type TipoCadastro, type Valores } from './inclusaoManual';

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
const CALCULO_ITEM = ['PIS', 'COFINS'].map((t) => ({ base: t + 'Base', aliquota: t + 'Aliquota', valor: t + 'Valor' }));
export const CST_PIS_COFINS = 'cst-pis-cofins';
const opcoesCst = Object.entries(tabelas.cst).sort(([a], [b]) => a.localeCompare(b));
const CAMPOS_ITEM = [
  ['quantidade', 'Quantidade'], ['valorItem', 'Valor total do item'], ['valorDesconto', 'Desconto'],
  ...['PIS', 'COFINS', 'ICMS', 'IPI'].flatMap((t) => [
    [t + 'Cst', 'CST ' + t, t === 'PIS' || t === 'COFINS' ? CST_PIS_COFINS : 'text'], [t + 'Base', 'Base ' + t], [t + 'Aliquota', 'Alíquota ' + t], [t + 'Valor', 'Valor ' + t],
  ]),
  ['ICMSBaseSt', 'Base ICMS ST'], ['ICMSValorSt', 'Valor ICMS ST'],
];
interface ItemForm { valores: Valores; produto: Referencia; unidade: Referencia; natureza: Referencia; conta: Referencia }
const itemInicial = (): ItemForm => ({ valores: {}, produto: VAZIA, unidade: VAZIA, natureza: VAZIA, conta: VAZIA });

export function SeletorCampo({ rotulo, opcoes, valor, aoAlterar, opcional = true }: {
  rotulo: string; opcoes: readonly [string, string][]; valor: string;
  aoAlterar: (valor: string) => void; opcional?: boolean;
}) {
  return <label>{rotulo}
    <select value={valor} onChange={(ev) => aoAlterar(ev.currentTarget.value)}>
      {opcional && <option value="">Selecione</option>}
      {opcoes.map(([codigo, descricao]) => <option key={codigo} value={codigo}>{codigo} · {descricao}</option>)}
    </select>
  </label>;
}

export function Campos({ campos, valores, mudar, registro, calculos, campoFixo }: {
  campos: string[][]; valores: Valores; mudar: (v: Valores) => void; registro?: TipoCadastro; calculos?: readonly CamposCalculoTributo[]; campoFixo?: string;
}) {
  return <div className="inclusao-campos">{campos.map(([id, rotulo, tipo]) => {
    const valoresCadastro = registro && leiaute.registros[registro].campos.find((c) => c.nome === id)?.valores;
    const opcoes = tipo === CST_PIS_COFINS ? opcoesCst : valoresCadastro && Object.entries(valoresCadastro);
    const alterar = (valor: string) => mudar(alterarCampoInclusao(valores, id, valor, calculos));
    if (id === 'COD_PAIS') return <SeletorPais key={id} valor={valores[id] ?? ''} aoAlterar={alterar} />;
    if (id === 'COD_MUN') return <SeletorMunicipio key={id} valor={valores[id] ?? ''} aoAlterar={alterar} />;
    if (opcoes) return <SeletorCampo key={id} rotulo={rotulo} opcoes={opcoes} valor={valores[id] ?? ''} aoAlterar={alterar} />;
    return <label key={id}>{rotulo}
      <input type={tipo || 'text'} readOnly={id === campoFixo} value={valores[id] ?? ''} onChange={(ev) => alterar(ev.target.value)} />
    </label>;
  })}</div>;
}


const CAMPOS_PRODUTO = [
  ['COD_ITEM', 'Código do item *'], ['DESCR_ITEM', 'Descrição *'], ['TIPO_ITEM', 'Tipo de item *'],
  ['COD_BARRA', 'Código de barras'], ['COD_ANT_ITEM', 'Código anterior'], ['COD_NCM', 'NCM'],
  ['EX_IPI', 'EX da TIPI'], ['COD_GEN', 'Gênero do item'], ['COD_LST', 'Código do serviço'], ['ALIQ_ICMS', 'Alíquota de ICMS'],
];
const TIPOS_PRODUTO = Object.entries(leiaute.registros['0200'].campos.find((campo) => campo.nome === 'TIPO_ITEM')!.valores!)
  .sort(([a], [b]) => Number(a) - Number(b));

export function CamposProduto({ valores, mudar, codigoFixo = false }: { valores: Valores; mudar: (v: Valores) => void; codigoFixo?: boolean }) {
  return <div className="produto-campos">
    {CAMPOS_PRODUTO.map(([id, rotulo]) => <label key={id} className={id === 'DESCR_ITEM' ? 'produto-descricao' : undefined}>
      {rotulo}
      {id === 'TIPO_ITEM'
        ? <select value={valores[id] ?? ''} onChange={(ev) => mudar({ ...valores, [id]: ev.target.value })}>
          <option value="">Selecione</option>
          {TIPOS_PRODUTO.map(([codigo, descricao]) => <option key={codigo} value={codigo}>{codigo} · {descricao}</option>)}
        </select>
        : <input value={valores[id] ?? ''} readOnly={id === 'COD_ITEM' && codigoFixo} onChange={(ev) => mudar({ ...valores, [id]: ev.target.value })} />}
    </label>)}
  </div>;
}

export function ControleCadastro({ rotulo, valor, abrir }: { rotulo: string; valor?: string; abrir: () => void }) {
  const texto = valor || 'Selecionar';
  return <div className="inclusao-campo-seletor">
    <span>{rotulo}</span>
    <button type="button" aria-haspopup="dialog" aria-label={rotulo + ': ' + texto} onClick={abrir}>
      <span title={texto}>{texto}</span>
    </button>
  </div>;
}

export function BotaoCadastro({ rotulo, valor, abrir, tipo = '0190' }: { rotulo: string; valor: Referencia; abrir: () => void; tipo?: TipoCadastro }) {
  return <button type="button" onClick={abrir}>{rotulo}: {valor.novo?.[codigoCadastro[tipo]] || valor.codigo || 'Selecionar'}</button>;
}

const CADASTROS_ITEM = {
  '0190': { titulo: 'Selecionar unidade de medida', novo: 'Nova unidade de medida (0190)', criar: 'Criar nova unidade', usar: 'Usar unidade', descricao: 'DESCR',
    campos: [['UNID', 'Código da unidade *'], ['DESCR', 'Descrição *']] },
  '0400': { titulo: 'Selecionar natureza da operação', novo: 'Nova natureza da operação (0400)', criar: 'Criar nova natureza', usar: 'Usar natureza', descricao: 'DESCR_NAT',
    campos: [['COD_NAT', 'Código da natureza *'], ['DESCR_NAT', 'Descrição *']] },
  '0500': { titulo: 'Selecionar conta contábil', novo: 'Nova conta contábil (0500)', criar: 'Criar nova conta', usar: 'Usar conta', descricao: 'NOME_CTA',
    campos: [['COD_CTA', 'Código da conta *'], ['NOME_CTA', 'Nome da conta *'], ['DT_ALT', 'Data da alteração *', 'date'],
      ['COD_NAT_CC', 'Natureza da conta *'], ['IND_CTA', 'Tipo da conta *'], ['NIVEL', 'Nível *'],
      ['COD_CTA_REF', 'Conta referencial'], ['CNPJ_EST', 'CNPJ do estabelecimento']] },
};
export function CamposUnidade({ valores, mudar, codigoFixo = false }: { valores: Valores; mudar: (v: Valores) => void; codigoFixo?: boolean }) {
  return <Campos campos={CADASTROS_ITEM['0190'].campos} valores={valores} mudar={mudar} campoFixo={codigoFixo ? 'UNID' : undefined} />;
}

export function CamposConta({ valores, mudar, codigoFixo = false }: { valores: Valores; mudar: (v: Valores) => void; codigoFixo?: boolean }) {
  return <Campos registro="0500" campos={CADASTROS_ITEM['0500'].campos} valores={valores} mudar={mudar} campoFixo={codigoFixo ? 'COD_CTA' : undefined} />;
}

type CadastroItem = keyof typeof CADASTROS_ITEM;
const CAMPO_ITEM: Record<CadastroItem, 'unidade' | 'natureza' | 'conta'> = { '0190': 'unidade', '0400': 'natureza', '0500': 'conta' };

export function SubtelaCadastroItem({ tipo, escrituracoes, destino, atual, aoEscolher, aoVoltar }: {
  tipo: CadastroItem; escrituracoes: Escrituracao[]; destino: { e: Escrituracao; cnpj: string }; atual: Referencia;
  aoEscolher: (v: Referencia) => void; aoVoltar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<Valores | null>(null);
  const config = CADASTROS_ITEM[tipo];
  const locais = opcoesCadastro(destino.e, destino.cnpj, tipo) ?? new Map<string, Registro>();
  const cadastros = useMemo(() => listarCadastros(escrituracoes, destino.e, destino.cnpj, tipo), [escrituracoes, destino, tipo]);
  const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const termo = normalizar(busca.trim());
  const resultados = cadastros.filter(({ codigo, registro }) => normalizar(codigo).includes(termo) || normalizar(get(registro, config.descricao)).includes(termo));

  return <Dialogo key={novo ? 'nova' : 'lista'} titulo={novo ? config.novo : config.titulo}
    aoFechar={aoVoltar} rodape={<>
      <button onClick={novo ? () => setNovo(null) : aoVoltar}>{novo ? 'Voltar à lista' : 'Voltar à inclusão'}</button>
      {novo ? <button className="primario" disabled={!novo[codigoCadastro[tipo]]?.trim() || !novo[config.descricao]?.trim()}
        onClick={() => aoEscolher({ codigo: '', novo })}>{config.usar}</button>
        : <>
          {(atual.codigo || atual.novo) && <button onClick={() => aoEscolher(VAZIA)}>Limpar seleção</button>}
          <button className="primario" onClick={() => setNovo(atual.novo ?? {})}>{config.criar}</button>
        </>}
    </>}>
    {novo ? <Campos campos={config.campos} valores={novo} mudar={setNovo} registro={tipo} /> : <>
      <label className="participantes-busca">Buscar por código ou descrição
        <input type="search" autoFocus value={busca} onChange={(ev) => setBusca(ev.target.value)} />
      </label>
      <p role="status">{resultados.length} de {cadastros.length} cadastros nas escriturações abertas.</p>
      {resultados.length === 0 ? <p>Nenhum cadastro encontrado.</p> : <div className="participantes-lista">
        <table>
          <thead><tr><th>Código</th><th>Descrição</th><th>Cadastro</th><th>Ação</th></tr></thead>
          <tbody>{resultados.map(({ codigo, registro, local, origem }, i) => <tr key={i}>
            <td>{codigo}</td><td>{get(registro, config.descricao)}</td><td>{local ? 'Neste estabelecimento e período' : origem}</td>
            <td><button onClick={() => {
              if (local) aoEscolher({ codigo });
              else {
                const copia = copiarCadastro(tipo, registro, locais);
                if (tipo === '0500') copia.DT_ALT = spedParaIso(copia.DT_ALT);
                setNovo(copia);
              }
            }}>{local ? 'Selecionar' : 'Copiar cadastro'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </Dialogo>;
}

export function SubtelaCadastro({ tipo, escrituracoes, destino, atual, aoEscolher, aoVoltar, contexto }: {
  tipo: '0150' | '0200'; contexto?: 'operação' | 'serviço'; escrituracoes: Escrituracao[]; destino: { e: Escrituracao; cnpj: string }; atual: Referencia;
  aoEscolher: (v: Referencia) => void; aoVoltar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<Valores | null>(null);
  const [unidade, setUnidade] = useState<Referencia>(VAZIA);
  const [escolhendoUnidade, setEscolhendoUnidade] = useState(false);
  const pessoa = tipo === '0150';
  const descricao = pessoa ? 'NOME' : 'DESCR_ITEM';
  const detalhe = (reg: Registro) => pessoa ? get(reg, 'CNPJ') || get(reg, 'CPF') : get(reg, 'COD_NCM');
  const locais = opcoesCadastro(destino.e, destino.cnpj, tipo) ?? new Map<string, Registro>();
  const participantes = useMemo(() => listarCadastros(escrituracoes, destino.e, destino.cnpj, tipo), [escrituracoes, destino, tipo]);
  const encontrados = participantes.filter(({ registro, codigo }) => {
    const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
    const termo = normalizar(busca.trim());
    const doc = detalhe(registro);
    return normalizar(codigo).includes(termo) || normalizar(get(registro, descricao)).includes(termo)
      || (/^[\d./-]+$/.test(termo) && doc.includes(termo.replace(/\D/g, '')));
  });
  if (escolhendoUnidade) return <SubtelaCadastroItem tipo="0190" escrituracoes={escrituracoes} destino={destino} atual={unidade}
    aoVoltar={() => setEscolhendoUnidade(false)} aoEscolher={(v) => { setUnidade(v); setEscolhendoUnidade(false); }} />;

  return <Dialogo key={novo ? 'novo' : 'lista'} titulo={pessoa ? (novo ? 'Novo participante (0150)' : 'Selecionar participante') : (novo ? 'Novo produto ou serviço (0200)' : 'Selecionar produto ou serviço')}
    tamanho={novo ? 'normal' : 'largo'} aoFechar={aoVoltar} rodape={<>
      <button onClick={novo ? () => setNovo(null) : aoVoltar}>{novo ? 'Voltar à lista' : 'Voltar à inclusão'}</button>
      {contexto && !novo && (atual.codigo || atual.novo) && <button onClick={() => aoEscolher(VAZIA)}>Limpar seleção</button>}
      {novo ? <button className="primario" onClick={() => aoEscolher({ codigo: '', novo, unidade: pessoa ? undefined : unidade })}>{contexto === 'operação' ? 'Usar cadastro na operação' : pessoa ? 'Usar cadastro na nota' : 'Usar cadastro no item'}</button>
        : <button className="primario" onClick={() => { setNovo(atual.novo ?? {}); setUnidade(atual.unidade ?? VAZIA); }}>Criar novo cadastro</button>}
    </>}>
    {novo ? <>
      <p>O cadastro será gravado ao confirmar a inclusão.</p>
      {pessoa ? <CamposParticipante valores={novo} mudar={setNovo} />
        : <CamposProduto valores={novo} mudar={setNovo} />}
      {!pessoa && <BotaoCadastro rotulo="Unidade de inventário" valor={unidade} abrir={() => setEscolhendoUnidade(true)} />}
    </> : <>
      <label className="participantes-busca">{pessoa ? 'Buscar por nome, CNPJ, CPF ou código' : 'Buscar por código, descrição ou NCM'}
        <input type="search" autoFocus value={busca} onChange={(ev) => setBusca(ev.target.value)} />
      </label>
      <p role="status">{encontrados.length} de {participantes.length} {pessoa ? 'participantes' : 'produtos ou serviços'} nas escriturações abertas.</p>
      {encontrados.length === 0 ? <p>Nenhum cadastro encontrado.</p> : <div className="participantes-lista">
        <table><thead><tr><th>Código</th><th>{pessoa ? 'Nome' : 'Descrição'}</th><th>{pessoa ? 'CNPJ ou CPF' : 'NCM'}</th><th>Cadastro</th><th>Ação</th></tr></thead>
          <tbody>{encontrados.map(({ codigo, registro, local, origem, e, cnpj }, i) => <tr key={i}>
            <td>{codigo}</td><td>{get(registro, descricao)}</td><td>{detalhe(registro) || '—'}</td>
            <td>{local ? 'Neste estabelecimento e período' : origem}</td>
            <td><button type="button" onClick={() => {
              if (local) aoEscolher({ codigo });
              else {
                const copia = pessoa ? copiarParticipante(registro, locais) : copiarCadastro('0200', registro, locais);
                if (typeof copia === 'string') aoEscolher({ codigo: copia });
                else {
                  if (!pessoa) {
                    const codigo = get(registro, 'UNID_INV');
                    const existe = opcoesCadastro(destino.e, destino.cnpj, '0190')?.has(codigo);
                    const original = opcoesCadastro(e, cnpj, '0190')?.get(codigo);
                    setUnidade(existe ? { codigo } : original ? { codigo: '', novo: { UNID: codigo, DESCR: get(original, 'DESCR') } } : VAZIA);
                  }
                  setNovo(copia);
                }
              }
            }}>{local ? 'Selecionar' : pessoa ? 'Usar participante' : 'Usar produto'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </Dialogo>;
}
export function CamposParticipante({ valores, mudar, codigoFixo = false }: {
  valores: Valores; mudar: (v: Valores) => void; codigoFixo?: boolean;
}) {
  const alterar = (campo: string, valor: string) => mudar({ ...valores, [campo]: valor });
  const entrada = (campo: string, rotulo: string, largura?: string) => <label className={largura}>{rotulo}
    <input value={valores[campo] ?? ''} readOnly={campo === 'COD_PART' && codigoFixo}
      onChange={(ev) => alterar(campo, ev.currentTarget.value)} />
  </label>;
  return <div className="campos-participante">
    <fieldset>
      <legend>Identificação</legend>
      <div className="participante-grade">
        {entrada('COD_PART', 'Código *')}
        {entrada('NOME', 'Nome ou razão social *', 'participante-duplo')}
        <SeletorPais valor={valores.COD_PAIS ?? ''} aoAlterar={(v) => alterar('COD_PAIS', v)} />
        {entrada('CNPJ', 'CNPJ')}
        {entrada('CPF', 'CPF')}
        {entrada('IE', 'Inscrição estadual')}
        {entrada('SUFRAMA', 'SUFRAMA')}
      </div>
    </fieldset>
    <fieldset>
      <legend>Endereço</legend>
      <div className="participante-grade">
        <SeletorMunicipio valor={valores.COD_MUN ?? ''} aoAlterar={(v) => alterar('COD_MUN', v)} />
        {entrada('END', 'Logradouro', 'participante-triplo')}
        {entrada('NUM', 'Número')}
        {entrada('COMPL', 'Complemento', 'participante-duplo')}
        {entrada('BAIRRO', 'Bairro', 'participante-duplo')}
      </div>
    </fieldset>
  </div>;
}

export function IncluirRegistro({ cfopNatBc, escrituracoes, cadastro, aoFechar, aoIncluir, versao }: {
  cfopNatBc: Readonly<Record<string, string>>;
  escrituracoes: Escrituracao[]; cadastro?: '0150' | '0190' | '0200' | '0500'; aoFechar: () => void; aoIncluir: () => void; versao: number;
}) {
  const destinos = useMemo(() => escrituracoes.flatMap((e) => [...indices(e).estabs].map(([cnpj]) => ({ e, cnpj }))), [escrituracoes]);
  const [destino, setDestino] = useState(0);
  const [modo, setModo] = useState('nota');
  const [nota, setNota] = useState<Valores>({ operacao: 'entrada', emissao: 'terceiros', modelo: '55', situacao: '00', indPagamento: '1', indFrete: '9' });
  const notaSemItens = modo === 'nota' && SITUACOES_SEM_ITENS.includes(nota.situacao);
  const [notaExistente, setNotaExistente] = useState('');
  const [participante, setParticipante] = useState<Referencia>(VAZIA);
  const [selecionandoParticipante, setSelecionandoParticipante] = useState(false);
  const [selecionandoProduto, setSelecionandoProduto] = useState<number | null>(null);
  const [selecionandoCadastroItem, setSelecionandoCadastroItem] = useState<{ tipo: CadastroItem; item: number | 'inventario' } | null>(null);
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
      const resolver = (tipo: TipoCadastro, valor: Referencia) => resolverCadastro(novos, tipo, valor);
      const preparar = (documento?: DocumentoImport, selecao?: { nota?: typeof notas[number]; codigoParticipante?: string }) =>
        setPrevia({ ...prepararInclusao(e, cnpj, novos, documento, selecao), versao });
      if (cadastro) {
        resolver(cadastro, dadosCadastro);
        if ((cadastro === '0500' || cadastro === '0190') && novos[0]) novos[0].avulso = true;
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
  if (selecionandoParticipante && alvo) return <SubtelaCadastro tipo="0150" escrituracoes={escrituracoes} destino={alvo} atual={participante}
    aoEscolher={(v) => { setParticipante(v); setSelecionandoParticipante(false); }} aoVoltar={() => setSelecionandoParticipante(false)} />;

  if (selecionandoProduto !== null && alvo) return <SubtelaCadastro tipo="0200" escrituracoes={escrituracoes}
    destino={alvo} atual={itens[selecionandoProduto].produto}
    aoEscolher={(produto) => { atualizarItem(selecionandoProduto, { produto }); setSelecionandoProduto(null); }}
    aoVoltar={() => setSelecionandoProduto(null)} />;

  if (selecionandoCadastroItem && alvo) {
    const { tipo, item } = selecionandoCadastroItem;
    const campo = CAMPO_ITEM[tipo];
    return <SubtelaCadastroItem tipo={tipo} escrituracoes={escrituracoes} destino={alvo}
      atual={(item === 'inventario' ? dadosCadastro.unidade : itens[item][campo]) ?? VAZIA}
      aoVoltar={() => setSelecionandoCadastroItem(null)}
      aoEscolher={(valor) => {
        if (item === 'inventario') setDadosCadastro({ ...dadosCadastro, unidade: valor });
        else atualizarItem(item, { [campo]: valor });
        setSelecionandoCadastroItem(null);
      }} />;
  }

  return <Dialogo titulo={cadastro === '0150' ? 'Incluir participante (0150)' : cadastro ? `Incluir ${nomeCadastro[cadastro].toLowerCase()}` : 'Incluir documento ou itens'}
    tamanho={cadastro === '0190' ? 'compacto' : cadastro === '0200' || cadastro === '0150' ? 'normal' : 'largo'} aoFechar={aoFechar} rodape={<>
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
      <label className={cadastro === '0150' || cadastro === '0190' ? 'participante-destino' : undefined}>Estabelecimento e período
        <select value={destino} onChange={(ev) => {
          setDestino(Number(ev.target.value)); setNotaExistente(''); setParticipante(VAZIA);
          setDadosCadastro((d) => ({ ...d, unidade: undefined }));
          setItens((lista) => lista.map((i) => ({ ...itemInicial(), valores: i.valores })));
        }}>
          {destinos.map(({ e, cnpj }, i) => {
            const periodo = periodoIso(e.periodo);
            const destinoCurto = cadastro === '0150' || cadastro === '0190';
            const mostrarArquivo = !destinoCurto || destinos.some((d, j) =>
              i !== j && d.cnpj === cnpj && periodoIso(d.e.periodo) === periodo);
            const rotulo = destinoCurto
              ? periodo.slice(5) + '/' + periodo.slice(0, 4) + ' · ' + cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
              : periodo + ' · ' + cnpj;
            return <option key={i} value={i}>{rotulo}{mostrarArquivo ? ' · ' + e.nomeArquivo : ''}</option>;
          })}
        </select>
      </label>
      {!alvo && <p>Nenhum estabelecimento disponível nas escriturações carregadas.</p>}
      {alvo && (cadastro ? <>
        {cadastro === '0200'
          ? <CamposProduto valores={dadosCadastro.novo ?? {}} mudar={(novo) => setDadosCadastro({ ...dadosCadastro, novo })} />
          : cadastro === '0150'
            ? <CamposParticipante valores={dadosCadastro.novo ?? {}} mudar={(novo) => setDadosCadastro({ ...dadosCadastro, novo })} />
            : cadastro === '0190'
              ? <CamposUnidade valores={dadosCadastro.novo ?? {}} mudar={(novo) => setDadosCadastro({ ...dadosCadastro, novo })} />
              : <CamposConta valores={dadosCadastro.novo ?? {}} mudar={(novo) => setDadosCadastro({ ...dadosCadastro, novo })} />}
        {cadastro === '0200' && <BotaoCadastro rotulo="Unidade de inventário" valor={dadosCadastro.unidade ?? VAZIA} abrir={() => setSelecionandoCadastroItem({ tipo: '0190', item: 'inventario' })} />}
      </> : <>
        <label>O que incluir
          <select value={modo} onChange={(ev) => setModo(ev.target.value)}>
            <option value="nota">Nota fiscal com itens</option><option value="itens">Itens em nota existente</option>
          </select>
        </label>
        {modo === 'nota' ? <fieldset><legend>Dados da nota fiscal</legend>
          <div className="inclusao-campos inclusao-dados-nota">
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
          </div>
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
          <div className="inclusao-campos">
            <ControleCadastro rotulo="Produto ou serviço" valor={item.produto.novo?.DESCR_ITEM || item.produto.codigo} abrir={() => setSelecionandoProduto(i)} />
            {(Object.keys(CAMPO_ITEM) as CadastroItem[]).map((tipo) => {
              const valor = item[CAMPO_ITEM[tipo]];
              return <ControleCadastro key={tipo} rotulo={nomeCadastro[tipo]} valor={valor.novo?.[codigoCadastro[tipo]] || valor.codigo}
                abrir={() => setSelecionandoCadastroItem({ tipo, item: i })} />;
            })}
            <SelecionarCfop cfop={item.valores.cfop ?? ''} cfopNatBc={cfopNatBc}
              aoEscolher={(cfop) => atualizarItem(i, { valores: { ...item.valores, cfop } })} />
          </div>
          {item.valores.cfop && <p className="fraco">Natureza de crédito pelo CFOP (quando aplicável): {naturezaDoCfop(item.valores.cfop, cfopNatBc)}</p>}
          <Campos campos={CAMPOS_ITEM} calculos={CALCULO_ITEM} valores={item.valores} mudar={(valores) => atualizarItem(i, { valores })} />
          {itens.length > 1 && <button onClick={() => setItens(itens.filter((_, j) => j !== i))}>Remover item</button>}
        </fieldset>)}
        <button onClick={() => setItens([...itens, itemInicial()])}>Acrescentar item</button>
        </>}
      </>)}
    </>}
  </Dialogo>;
}
