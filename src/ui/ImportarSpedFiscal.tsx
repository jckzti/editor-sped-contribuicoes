import { useState } from 'react';
import { get, leiaute, type Escrituracao, type Registro } from '../core/modelo';
import { pendenciaSpedFiscal } from '../core/tributacaoSpedFiscal';
import { Dialogo } from './Dialogo';
import { exportarExcel } from './exportarExcel';
import { carregarArquivosSalvos, listarArquivosSalvos } from './persistencia';
import { prepararSpedFiscal, type NotaIncluidaFiscal } from './spedFiscal';

function baixarRelatorio(incluidas: NotaIncluidaFiscal[], cnpj: string, periodo: string) {
  const campos = (reg: 'C100' | 'C170') => leiaute.registros[reg].campos.slice(1).map((c) => c.nome);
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
    },
  );
}

export function ImportarSpedFiscal({ escrituracoes, versao, aoIncluir, aoFechar }: {
  escrituracoes: Escrituracao[]; versao: number; aoIncluir: () => void; aoFechar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararSpedFiscal> & { nome: string; versao: number }) | null>(null);
  const [incluidas, setIncluidas] = useState<NotaIncluidaFiscal[] | null>(null);

  const ler = async (arquivo: File) => {
    setOcupado(true);
    setErro('');
    setPrevia(null);
    try {
      const catalogo = await listarArquivosSalvos();
      const ativos = new Set(escrituracoes.map((e) => e.id));
      const empresas = new Set(escrituracoes.map((e) => e.cnpj));
      const ids = catalogo.filter((m) => empresas.has(m.cnpj) && !ativos.has(m.id)).map((m) => m.id);
      const outras = ids.length ? (await carregarArquivosSalvos(ids, { cfopNatBc: {}, estornos: [] }, [], false)).escrituracoes : [];
      const dados = prepararSpedFiscal(new Uint8Array(await arquivo.arrayBuffer()), escrituracoes, outras);
      setPrevia({ ...dados, nome: arquivo.name, versao });
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  };

  const baixar = (registros: NotaIncluidaFiscal[]) => {
    if (!previa) return;
    try { baixarRelatorio(registros, previa.cnpj, previa.periodo); }
    catch (e) { setErro('Os registros foram incluídos. Não foi possível baixar o Excel: ' + (e as Error).message); }
  };
  const confirmar = () => {
    if (!previa || incluidas) return;
    if (previa.versao !== versao) {
      setErro('Os dados mudaram desde a prévia. Selecione o TXT novamente.');
      return;
    }
    setErro('');
    try {
      const notas = previa.aplicar();
      setIncluidas(notas);
      aoIncluir();
      baixar(notas);
    } catch (e) { setErro((e as Error).message); }
  };
  return <Dialogo titulo="Importar do SPED Fiscal" tamanho="largo" aoFechar={() => { if (!ocupado) aoFechar(); }}
    rodape={<>
      <button disabled={ocupado} onClick={aoFechar}>{incluidas ? 'Fechar' : 'Cancelar'}</button>
      {incluidas ? <button onClick={() => baixar(incluidas)}>Baixar relatório Excel</button>
        : <button className="primario" disabled={ocupado || !previa?.prontas || previa.versao !== versao} onClick={confirmar}>Confirmar importação</button>}
    </>}>
    {!incluidas && <label className="participantes-busca">TXT do SPED Fiscal (EFD ICMS/IPI)
      <input type="file" accept=".txt,text/plain" disabled={ocupado} onChange={(ev) => {
        const arquivo = ev.currentTarget.files?.[0];
        ev.currentTarget.value = '';
        if (arquivo) void ler(arquivo);
      }} />
    </label>}
    {ocupado && <p role="status">Verificando notas e itens...</p>}
    {erro && <p role="alert" className="aviso erro">{erro}</p>}
    {incluidas && <p role="status"><strong>{incluidas.length}</strong> nota(s) e <strong>{incluidas.reduce((s, i) => s + i.nota.filhos.length, 0)}</strong> item(ns) incluídos.</p>}
    {previa && <>
      <p>{previa.nome} · {previa.periodo} · {previa.cnpj}</p>
      <p>{previa.total} nota(s) lidas · {previa.duplicadas} duplicada(s) ignorada(s) · {previa.prontas} apta(s) à inclusão · {previa.pendentes.length} não incluída(s)</p>
      {!!previa.tributacaoPendente && <p className="aviso alerta">{previa.tributacaoPendente} item(ns) com PIS ou Cofins incompletos. Os campos serão mantidos como vieram no TXT. A apuração exige o preenchimento dos dados tributários pendentes.</p>}
      {!!previa.pendentes.length && <div className="participantes-lista">
        <table><thead><tr><th>Linha no TXT</th><th>Nota</th><th>Motivo da não inclusão</th></tr></thead>
          <tbody>{previa.pendentes.map((p) => <tr key={p.linha}><td>{p.linha}</td><td>{p.numero}</td><td>{p.motivo}</td></tr>)}</tbody>
        </table>
      </div>}
      {!!previa.avisos.length && <details><summary>Avisos da importação ({previa.avisos.length})</summary>
        <ul>{previa.avisos.map((aviso) => <li key={aviso}>{aviso}</li>)}</ul></details>}
    </>}
  </Dialogo>;
}
