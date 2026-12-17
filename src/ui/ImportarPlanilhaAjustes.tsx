import { useRef, useState } from 'react';
import { normalizarCampo } from '../core/edicao';
import { paraEscala } from '../core/dec';
import { executar } from '../core/operacao';
import { filhosDe, get, listar, type Escrituracao } from '../core/modelo';
import { gravarAjuste, prepararAjuste } from './ajustesBlocoM';
import { Dialogo } from './Dialogo';
import { brl, cnpjLegivel, periodoLegivel } from './formato';
import { abrirPlanilhaPropria, formatoPlanilha, lerFolhaPropria } from './planilhaPropria';

const REGISTROS = {
  M110: ['M100', 'COD_CRED', 'PIS', 'Crédito de PIS/Pasep'],
  M510: ['M500', 'COD_CRED', 'COFINS', 'Crédito de Cofins'],
  M220: ['M210', 'COD_CONT', 'PIS', 'Débito de PIS/Pasep'],
  M620: ['M610', 'COD_CONT', 'COFINS', 'Débito de Cofins'],
} as const;

type Ajuste = keyof typeof REGISTROS;
type Pasta = ReturnType<typeof abrirPlanilhaPropria>;
type Folha = ReturnType<typeof lerFolhaPropria>;
type Mapa = Record<string, number>;

const CAMPOS_AJUSTE = [
  ['IND_AJ', 'Indicador de ajuste'], ['VL_AJ', 'Valor do ajuste'],
  ['COD_AJ', 'Código do ajuste (Tabela 4.3.8)'], ['NUM_DOC', 'Nº do documento ou processo'],
  ['DESCR_AJ', 'Descrição do ajuste'], ['DT_REF', 'Data de referência'],
] as const;

const camposMapa = (reg: Ajuste) => [
  ['periodo', 'Período da escrituração'],
  [REGISTROS[reg][1], 'Tipo do registro pai'],
  ['ALIQUOTA', 'Alíquota do registro pai'],
  ...CAMPOS_AJUSTE,
] as const;
const chaveAjuste = (ler: (campo: string) => string) => JSON.stringify(CAMPOS_AJUSTE.map(([c]) =>
  c === 'VL_AJ' ? paraEscala(ler(c), 2).toString() : ler(c)));

export function prepararPlanilhaAjustes(e: Escrituracao, reg: Ajuste, folha: Folha, mapa: Mapa, abertas: Escrituracao[] = [e]) {
  const [tipoPai, campoTipo, tributo] = REGISTROS[reg];
  const destinos = new Map<string, Escrituracao[]>();
  for (const mes of abertas) {
    if (mes.cnpj !== e.cnpj) continue;
    const lista = destinos.get(mes.periodo) ?? [];
    lista.push(mes);
    destinos.set(mes.periodo, lista);
  }
  const paisPorMes = new Map<Escrituracao, ReturnType<typeof listar>>();
  const usados = new Map<ReturnType<typeof listar>[number], Set<string>>();
  return folha.linhas.map((linha) => {
    const ler = (c: string) => {
      const i = mapa[c];
      return ((c === 'DT_REF' || c === 'periodo') ? linha.datas.get(i) ?? linha.campos[i] : linha.campos[i]) ?? '';
    };
    const tipo = ler(campoTipo).replace(/^[:']+/, '').trim().padStart(campoTipo === 'COD_CRED' ? 3 : 2, '0');
    const aliquota = ler('ALIQUOTA').replace(/^[:']+/, '').trim().replace(/\s*%$/, '');
    const vinculo = tipoPai + ' · ' + tipo + ' · ' + (aliquota || 'sem alíquota');
    const periodo = mapa.periodo >= 0 ? formatoPlanilha('periodo', ler('periodo')) : e.periodo.slice(0, 4) + '-' + e.periodo.slice(4);
    try {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) throw new Error('Informe um período válido (AAAA-MM ou DD/MM/AAAA).');
      const candidatos = mapa.periodo >= 0 ? destinos.get(periodo.replace('-', '')) ?? [] : [e];
      if (candidatos.length !== 1) throw new Error(candidatos.length ? 'Há mais de uma escrituração para este período. Abra apenas a desejada.' : 'O período não está aberto para esta empresa.');
      const destino = candidatos[0];
      const pais = paisPorMes.get(destino) ?? listar(destino, tipoPai);
      paisPorMes.set(destino, pais);
      if (!ler(campoTipo).trim() || !/^\d{2,3}$/.test(tipo) || !/^\d+(?:[,.]\d+)?$/.test(aliquota)) {
        throw new Error('Informe o tipo e a alíquota do registro pai.');
      }
      const colunaAliq = 'ALIQ_' + tributo;
      const encontrados = pais.filter((pai) => {
        if (get(pai, campoTipo) !== tipo) return false;
        const valor = get(pai, colunaAliq) || get(pai, colunaAliq + '_QUANT');
        const normalizado = normalizarCampo(tipoPai, get(pai, colunaAliq) ? colunaAliq : colunaAliq + '_QUANT', aliquota);
        return valor !== '' && 'valor' in normalizado && paraEscala(valor, 8) === paraEscala(normalizado.valor, 8);
      });
      if (encontrados.length !== 1) throw new Error(encontrados.length ? 'Mais de um registro pai tem esse tipo e alíquota.' : 'Registro pai não encontrado na escrituração do período informado.');
      const pai = encontrados[0];
      const entrada = Object.fromEntries(CAMPOS_AJUSTE.map(([c]) => [
        c, c === 'NUM_DOC' || c === 'DESCR_AJ' ? ler(c).replace(/^[:']+/, '') : formatoPlanilha(reg + '.' + c, ler(c)),
      ]));
      const proposta = prepararAjuste(destino, pai, entrada);
      const chave = chaveAjuste((c) => proposta.dados[c]);
      const repetidos = usados.get(pai) ?? new Set(filhosDe(pai, reg).map((r) => chaveAjuste((c) => get(r, c))));
      usados.set(pai, repetidos);
      if (repetidos.has(chave)) throw new Error('Ajuste idêntico já escriturado ou repetido na planilha.');
      repetidos.add(chave);
      return { linha: linha.linha, vinculo, periodo, destino, pai, proposta };
    } catch (ex) {
      return { linha: linha.linha, vinculo, periodo, erro: (ex as Error).message };
    }
  });
}

export function ImportarPlanilhaAjustes({ e, abertas, tributo, mudou, fechar }: {
  e: Escrituracao; abertas: Escrituracao[]; tributo: 'pis' | 'cofins'; mudou: () => void; fechar: () => void;
}) {
  const [reg, setReg] = useState<Ajuste>(tributo === 'pis' ? 'M110' : 'M510');
  const [pasta, setPasta] = useState<Pasta>();
  const [nome, setNome] = useState('');
  const [folha, setFolha] = useState<Folha>();
  const [mapa, setMapa] = useState<Mapa>({});
  const [previa, setPrevia] = useState<ReturnType<typeof prepararPlanilhaAjustes>>();
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState('');
  const pedido = useRef(0);

  const escolherFolha = (p: Pasta, n: string, registro: Ajuste) => {
    setNome(n);
    setFolha(undefined);
    setPrevia(undefined);
    setErro('');
    try {
      const dados = lerFolhaPropria(p, n);
      const titulo = (s: string) => s.trim().toUpperCase().replace(/^M\d{3}[. _]+/, '');
      const aliquotas = ['ALIQUOTA', 'ALÍQUOTA', 'ALIQ_' + REGISTROS[registro][2], 'ALIQ_' + REGISTROS[registro][2] + '_QUANT'];
      setMapa(Object.fromEntries(camposMapa(registro).map(([c]) => [
        c, dados.titulos.findIndex((t) => c === 'ALIQUOTA' ? aliquotas.includes(titulo(t)) : c === 'periodo' ? ['PERIODO', 'PERÍODO', 'COMPETÊNCIA', 'COMPETENCIA', 'PERÍODO DA ESCRITURAÇÃO'].includes(titulo(t)) : titulo(t) === c),
      ])));
      setFolha(dados);
    } catch (ex) { setErro((ex as Error).message); }
  };

  const abrir = async (arquivo?: File) => {
    const id = ++pedido.current;
    setPasta(undefined);
    setFolha(undefined);
    setPrevia(undefined);
    setErro('');
    if (!arquivo) return;
    try {
      const bytes = await arquivo.arrayBuffer();
      if (id !== pedido.current) return;
      const p = abrirPlanilhaPropria(bytes);
      setPasta(p);
      escolherFolha(p, p.SheetNames[0] ?? '', reg);
    } catch (ex) { if (id === pedido.current) setErro((ex as Error).message); }
  };

  const aptas = previa?.filter((l) => l.proposta).length ?? 0;
  const aplicar = () => {
    if (!folha || !previa || !aptas) return;
    try {
      const atual = prepararPlanilhaAjustes(e, reg, folha, mapa, abertas);
      const resumoLinha = (l: (typeof atual)[number]) => JSON.stringify([l.erro, l.proposta]);
      if (atual.some((l, i) => l.destino !== previa[i]?.destino || l.pai !== previa[i]?.pai || resumoLinha(l) !== resumoLinha(previa[i]))) {
        setPrevia(atual);
        setErro('A escrituração mudou. Confira a prévia atualizada antes de confirmar.');
        return;
      }
      executar('Importar ajustes ' + reg, () => {
        for (const l of atual) if (l.destino && l.pai && l.proposta) gravarAjuste(l.destino, l.pai, l.proposta.dados);
      });
      mudou();
      setResumo(aptas + ' ajuste(s) incluído(s) · ' + (atual.length - aptas) + ' pendência(s).');
      setErro('');
    } catch (ex) { setErro((ex as Error).message); }
  };

  return <Dialogo titulo="Importar planilha própria · Ajustes do Bloco M" tamanho="largo" aoFechar={fechar}
    rodape={resumo ? <button onClick={fechar}>Fechar</button> : <>
      <button onClick={fechar}>Cancelar</button>
      {previa ? <>
        <button onClick={() => { setPrevia(undefined); setErro(''); }}>Voltar ao mapeamento</button>
        <button className="primario" disabled={!aptas} onClick={aplicar}>Importar linhas aptas</button>
      </> : <button className="primario" disabled={!folha?.linhas.length}
        onClick={() => folha && setPrevia(prepararPlanilhaAjustes(e, reg, folha, mapa, abertas))}>Conferir prévia</button>}
    </>}>
    <p><strong>Escrituração de origem da importação</strong> · {periodoLegivel(e.periodo)} · {cnpjLegivel(e.cnpj)}</p>
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {resumo ? <><p role="status">{resumo}</p><p>Recalcule a apuração para atualizar os saldos e os valores a recolher.</p></> : previa ? <>
      <p><strong>{reg}</strong> · {aptas} ajuste(s) apto(s) · {previa.length - aptas} pendência(s)</p>
      <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Linha</th><th>Período</th><th>Registro pai</th><th>Ajuste</th><th>Código</th><th className="num">Valor (R$)</th><th>Documento / processo</th><th>Descrição</th><th>Data</th><th>Resultado</th></tr></thead>
        <tbody>{previa.map((l) => <tr key={l.linha}>
          <td>{l.linha}</td><td>{l.periodo || '—'}</td><td>{l.vinculo}</td><td>{l.proposta && (l.proposta.dados.IND_AJ === '0' ? 'Redução' : 'Acréscimo')}</td>
          <td>{l.proposta?.dados.COD_AJ}</td><td className="num">{l.proposta && brl(l.proposta.valor)}</td>
          <td>{l.proposta?.dados.NUM_DOC}</td><td>{l.proposta?.dados.DESCR_AJ}</td><td>{l.proposta?.dados.DT_REF}</td>
          <td>{l.erro ? 'Pendência · ' + l.erro : 'Apto para inclusão'}</td>
        </tr>)}</tbody>
      </table></div>
    </> : <>
      <div className="barra-secao envolve">
        <label>Registro <select value={reg} onChange={(ev) => {
          const novo = ev.currentTarget.value as Ajuste;
          ++pedido.current;
          setReg(novo);
          if (pasta) escolherFolha(pasta, nome, novo);
        }}>
          {(Object.keys(REGISTROS) as Ajuste[]).map((r) => <option key={r} value={r}>{r} · {REGISTROS[r][3]}</option>)}
        </select></label>
        <label>Arquivo Excel <input type="file" accept=".xlsx,.xls,.xlsm" onChange={(ev) => void abrir(ev.currentTarget.files?.[0])} /></label>
        {pasta && <label>Folha <select value={nome} onChange={(ev) => escolherFolha(pasta, ev.currentTarget.value, reg)}>
          {pasta.SheetNames.map((n) => <option key={n}>{n}</option>)}
        </select></label>}
      </div>
      {folha && <p className="fraco">Mapeie o período para distribuir os ajustes pelos meses abertos desta empresa. Sem mapeamento, vale o mês aberto no detalhamento.</p>}
      {folha && <div className="tabela-rolagem"><table className="tabela compacta">
        <thead><tr><th>Campo no Editor</th><th>Coluna do Excel</th></tr></thead>
        <tbody>{camposMapa(reg).map(([campo, rotulo]) => <tr key={campo}>
          <th scope="row">{rotulo} · {campo}</th><td><select aria-label={rotulo} value={mapa[campo] ?? -1}
            onChange={(ev) => { const i = Number(ev.currentTarget.value); setMapa((m) => ({ ...m, [campo]: i })); }}>
            <option value={-1}>Não mapear</option>
            {folha.titulos.map((titulo, i) => <option key={i} value={i}>{titulo || 'Coluna ' + (i + 1)}</option>)}
          </select></td>
        </tr>)}</tbody>
      </table></div>}
    </>}
  </Dialogo>;
}
