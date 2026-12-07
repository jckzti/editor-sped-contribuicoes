import { useState } from 'react';
import { get, leiaute, type Escrituracao, type Registro } from '../core/modelo';
import { pendenciaDocumentoSpedFiscal, pendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { Dialogo } from './Dialogo';
import { exportarExcel } from './exportarExcel';
import { carregarArquivosSalvos, listarArquivosSalvos } from './persistencia';
import { prepararLoteSpedFiscal, type prepararSpedFiscal, type NotaIncluidaFiscal, type RegistroFiscalRecusado, type TipoSpedFiscal } from './spedFiscal';

function baixarRelatorio(incluidas: NotaIncluidaFiscal[], cnpj: string, periodo: string, tipo: TipoSpedFiscal, recusados: RegistroFiscalRecusado[]) {
  const naoIncluidos = { titulos: ['Estabelecimento', 'Período', 'Linha no TXT', 'Registro', 'Número', 'Item', 'Motivo'],
    linhas: recusados.map((r) => [cnpj, periodo, r.linha, r.registro, r.numero, r.item ?? '', r.motivo]) };
  const campos = (reg: string) => leiaute.registros[reg].campos.slice(1).map((c) => c.nome);
  if (tipo === 'contas' || tipo === 'unidades') {
    const nomes = campos(tipo === 'contas' ? '0500' : '0190');
    const nome = tipo === 'contas' ? 'Plano de Contas (0500)' : 'Unidades Medida (0190)';
    const nomeArquivo = tipo === 'contas' ? 'plano-de-contas' : 'unidades';
    exportarExcel(`sped-fiscal-${nomeArquivo}-${cnpj}-${periodo}`, nome,
      ['Estabelecimento', 'Período', 'Linha no TXT', 'Origem', ...nomes],
      incluidas.map(({ nota, linha }) => [cnpj, periodo, linha, 'SPED Fiscal', ...nomes.map((c) => get(nota, c))]),
      { 'Não incluídos': naoIncluidos });
    return;
  }
  if (tipo === 'cadastros') {
    const planilha = (reg: '0150' | '0200') => {
      const nomes = campos(reg);
      return { titulos: ['Estabelecimento', 'Período', 'Linha no TXT', 'Origem', ...nomes],
        linhas: incluidas.filter(({ nota }) => nota.reg === reg).map(({ nota, linha }) =>
          [cnpj, periodo, linha, 'SPED Fiscal', ...nomes.map((c) => get(nota, c))]) };
    };
    const participantes = planilha('0150');
    exportarExcel(`sped-fiscal-cadastros-${cnpj}-${periodo}`, 'Participantes 0150', participantes.titulos, participantes.linhas,
      { 'Itens 0200': planilha('0200'), 'Não incluídos': {
        titulos: ['Estabelecimento', 'Período', 'Linha no TXT', 'Registro', 'Código', 'Motivo'],
        linhas: recusados.map((r) => [cnpj, periodo, r.linha, r.registro, r.numero, r.motivo]),
      } });
    return;
  }
  if (tipo !== 'nota') {
    const frete = tipo === 'frete';
    const reg = frete ? 'D100' : 'C500';
    const regPis = frete ? 'D101' : 'C501';
    const regCofins = frete ? 'D105' : 'C505';
    const titulos = leiaute.registros[reg].campos.slice(1).map((c) => c.nome);
    const comum = ['Estabelecimento', 'Período', `Linha ${reg} no TXT`, 'Origem'];
    const prefixo = ({ linha }: NotaIncluidaFiscal) => [cnpj, periodo, linha, 'SPED Fiscal'];
    exportarExcel(`sped-fiscal-${frete ? 'fretes' : 'contas'}-${cnpj}-${periodo}`, frete ? 'Fretes incluídos D100' : 'Contas incluídas C500',
      [...comum, ...titulos, 'Pendência PIS', 'Pendência Cofins'],
      incluidas.map((i) => [...prefixo(i), ...titulos.map((c) => get(i.nota, c)),
        pendenciaDocumentoSpedFiscal(i.nota, 'PIS') ? 'Sim' : 'Não', pendenciaDocumentoSpedFiscal(i.nota, 'COFINS') ? 'Sim' : 'Não']),
      { [`Pendências ${regPis} e ${regCofins}`]: {
        titulos: [...comum, 'Número', frete ? 'Chave CT-e' : 'Chave do documento', 'Registro', 'Pendência'],
        linhas: incluidas.flatMap((i) => (['PIS', 'COFINS'] as const).filter((t) => pendenciaDocumentoSpedFiscal(i.nota, t)).map((t) =>
          [...prefixo(i), get(i.nota, 'NUM_DOC'), get(i.nota, frete ? 'CHV_CTE' : 'CHV_DOCe'), t === 'PIS' ? regPis : regCofins, 'Tributação a preencher'])),
      }, 'Não incluídos': naoIncluidos });
    return;
  }
  const notas = campos('C100');
  const itens = campos('C170');
  const valores = (r: Registro, nomes: string[]) => nomes.map((campo) => get(r, campo));
  const comum = ['Estabelecimento', 'Período', 'Linha C100 no TXT', 'Origem'];
  const prefixo = (i: NotaIncluidaFiscal) => [cnpj, periodo, i.linha, 'SPED Fiscal'];
  exportarExcel(
    `sped-fiscal-inclusoes-${cnpj}-${periodo}`, 'Notas incluídas C100', [...comum, ...notas],
    incluidas.map((i) => [...prefixo(i), ...valores(i.nota, notas)]),
    {
      'Itens incluídos C170': {
        titulos: [...comum, 'Número da nota', 'Série da nota', 'Chave da nota', ...itens, 'Pendência PIS', 'Pendência Cofins'],
        linhas: incluidas.flatMap((i) => i.nota.filhos.filter((r) => r.reg === 'C170').map((r) =>
          [...prefixo(i), ...valores(i.nota, ['NUM_DOC', 'SER', 'CHV_NFE']), ...valores(r, itens),
            pendenciaSpedFiscal(r, 'PIS') ? 'Sim' : 'Não', pendenciaSpedFiscal(r, 'COFINS') ? 'Sim' : 'Não'])),
      },
      'Não incluídos': naoIncluidos,
    },
  );
}

export function ImportarSpedFiscal({ tipo, escrituracoes, versao, aoIncluir, aoFechar }: {
  tipo: TipoSpedFiscal; escrituracoes: Escrituracao[]; versao: number; aoIncluir: () => void; aoFechar: () => void;
}) {
  const frete = tipo === 'frete';
  const documento = frete ? 'frete(s)' : tipo === 'energia' ? 'conta(s)' : tipo === 'unidades' ? 'unidade(s)' : tipo === 'contas' ? 'conta contábil' : tipo === 'cadastros' ? 'cadastro(s)' : 'nota(s)';
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararLoteSpedFiscal> & { versao: number }) | null>(null);
  const [incluidas, setIncluidas] = useState<NotaIncluidaFiscal[][] | null>(null);

  const ler = async (arquivos: File[]) => {
    setOcupado(true);
    setErro('');
    setPrevia(null);
    try {
      const catalogo = await listarArquivosSalvos();
      const ativos = new Set(escrituracoes.map((e) => e.id));
      const empresas = new Set(escrituracoes.map((e) => e.cnpj));
      const ids = catalogo.filter((m) => empresas.has(m.cnpj) && !ativos.has(m.id)).map((m) => m.id);
      const outras = ids.length ? (await carregarArquivosSalvos(ids, { cfopNatBc: {}, estornos: [] }, [], false)).escrituracoes : [];
      const entradas = await Promise.all(arquivos.map(async (arquivo) => {
        try { return { nome: arquivo.name, bytes: new Uint8Array(await arquivo.arrayBuffer()) }; }
        catch { return { nome: arquivo.name, erro: 'Não foi possível ler o TXT.' }; }
      }));
      setPrevia({ ...prepararLoteSpedFiscal(entradas, escrituracoes, outras, tipo), versao });
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  };

  const baixar = (previa: ReturnType<typeof prepararSpedFiscal>, registros: NotaIncluidaFiscal[]) => {
    try { baixarRelatorio(registros, previa.cnpj, previa.periodo, tipo, previa.recusados); }
    catch (e) { setErro('Não foi possível baixar o relatório Excel: ' + (e as Error).message); }
  };
  const confirmar = () => {
    if (!previa || incluidas) return;
    if (previa.versao !== versao) {
      setErro('Os dados mudaram desde a prévia. Selecione os arquivos novamente.');
      return;
    }
    setErro('');
    try {
      const notas = previa.aplicar();
      setIncluidas(notas);
      aoIncluir();
    } catch (e) { setErro((e as Error).message); }
  };
  const totalIncluidas = incluidas?.flat();
  return <Dialogo titulo="Importar do SPED Fiscal" tamanho="largo" aoFechar={() => { if (!ocupado) aoFechar(); }}
    rodape={<>
      <button disabled={ocupado} onClick={aoFechar}>{incluidas ? 'Fechar' : 'Cancelar'}</button>
      {!incluidas && <button className="primario" disabled={ocupado || !previa?.prontas || previa.versao !== versao} onClick={confirmar}>Confirmar importação</button>}
    </>}>
    {tipo === 'unidades' && <p>Importa unidades do 0190 para o mesmo estabelecimento e período.</p>}
    {tipo === 'contas' && <p>Importa o 0500 do SPED Fiscal para o plano de contas da escrituração correspondente.</p>}
    {tipo === 'cadastros' && <p>Importa participantes (0150) e itens (0200) do mesmo estabelecimento e período.</p>}
    {!incluidas && <label className="participantes-busca">Arquivos TXT do SPED Fiscal (EFD ICMS/IPI)
      <input type="file" multiple accept=".txt,text/plain" disabled={ocupado} onChange={(ev) => {
        const arquivos = Array.from(ev.currentTarget.files ?? []);
        ev.currentTarget.value = '';
        if (arquivos.length) void ler(arquivos);
      }} />
    </label>}
    {ocupado && <p role="status">{tipo === 'nota' ? 'Verificando notas e itens...' : tipo === 'contas' || tipo === 'unidades' || tipo === 'cadastros' ? 'Verificando cadastros...' : 'Verificando documentos...'}</p>}
    {erro && <p role="alert" className="aviso erro">{erro}</p>}
    {totalIncluidas && <p role="status"><strong>{totalIncluidas.length}</strong> {documento}{tipo === 'nota' && <> e <strong>{totalIncluidas.reduce((s, i) => s + i.nota.filhos.length, 0)}</strong> item(ns)</>} incluídos.</p>}
    {previa?.arquivos.map(({ nome, erro, previa }, indice) => previa ? <section key={indice}>
      <p><strong>{nome}</strong> · {previa.periodo} · {previa.cnpj}</p>
      <p>{previa.total} {documento} no TXT · {previa.duplicadas} duplicada(s) ignorada(s) · {previa.prontas} apta(s) à inclusão · {previa.pendentes.length} não incluída(s)</p>
      {!!previa.tributacaoPendente && <p className="aviso alerta">{previa.tributacaoPendente} {tipo === 'nota' ? 'item(ns)' : documento} com PIS ou Cofins incompletos. {frete ? 'Os complementos D101 e D105 ficam pendentes de preenchimento.' : tipo === 'energia' ? 'Os complementos C501 e C505 ficam pendentes de preenchimento.' : 'Os campos serão mantidos como vieram no TXT.'} A apuração exige o preenchimento dos dados tributários pendentes.</p>}
      {!!previa.pendentes.length && <div className="participantes-lista">
        <table><thead><tr><th>Linha no TXT</th><th>{frete ? 'Nº do CT-e' : tipo === 'energia' ? 'Nº da conta' : tipo === 'contas' || tipo === 'unidades' || tipo === 'cadastros' ? 'Código do cadastro' : 'Nota'}</th><th>Motivo da não inclusão</th></tr></thead>
          <tbody>{previa.pendentes.map((p) => <tr key={p.linha}><td>{p.linha}</td><td>{p.numero}</td><td>{p.motivo}</td></tr>)}</tbody>
        </table>
      </div>}
      {!!previa.avisos.length && <details><summary>Avisos da importação ({previa.avisos.length})</summary>
        <ul>{previa.avisos.map((aviso) => <li key={aviso}>{aviso}</li>)}</ul></details>}
      {((incluidas?.[indice]?.length ?? 0) > 0 || !!previa.recusados.length && (!previa.prontas || incluidas)) &&
        <button onClick={() => baixar(previa, incluidas?.[indice] ?? [])}>Baixar relatório Excel</button>}
    </section> : <p key={indice} role="alert" className="aviso erro"><strong>{nome}</strong> · {erro}</p>)}
  </Dialogo>;
}
