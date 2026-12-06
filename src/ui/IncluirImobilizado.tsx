import { useMemo, useState } from 'react';
import { indices } from '../core/cadastros';
import type { ImobilizadoAquisicaoImport, ImobilizadoDepreciacaoImport, ImobilizadoImport } from '../core/importacao.tipos';
import { montarImobilizado } from '../core/importar';
import { get, leiaute, type Escrituracao } from '../core/modelo';
import { periodoIso } from '../core/util';
import { Dialogo } from './Dialogo';
import { Campos, ControleCadastro, CST_PIS_COFINS, SubtelaCadastroItem } from './IncluirRegistro';
import { prepararInclusao, resolverCadastro, type NovoCadastro, type Referencia, type Valores } from './inclusaoManual';

const BENS = {
  '01': 'Edificações e benfeitorias em imóveis próprios', '02': 'Edificações e benfeitorias em imóveis de terceiros',
  '03': 'Instalações', '04': 'Máquinas', '05': 'Equipamentos', '06': 'Veículos', '99': 'Outros',
};
const PARCELAS = { '1': 'Integral', '2': '12 meses', '3': '24 meses', '4': '48 meses', '5': '6 meses (embalagens de bebidas frias)', '9': 'Outra periodicidade definida em lei' };
const TRIBUTO = [['cst', 'CST *', CST_PIS_COFINS], ['aliquota', 'Alíquota (%)']];
const SEM_CONTA: Referencia = { codigo: '' };

export function IncluirImobilizado({ registro, escrituracoes, versao, aoFechar, aoIncluir }: {
  registro: 'F120' | 'F130'; escrituracoes: Escrituracao[]; versao: number; aoFechar: () => void; aoIncluir: () => void;
}) {
  const aquisicao = registro === 'F130';
  const destinos = useMemo(() => escrituracoes.flatMap((e) => [...indices(e).estabs.keys()].map((cnpj) => ({ e, cnpj }))), [escrituracoes]);
  const [indice, setIndice] = useState(0);
  const [dados, setDados] = useState<Valores>({ natBcCred: aquisicao ? '10' : '', indOrigCred: '0' });
  const [pis, setPis] = useState<Valores>({});
  const [cofins, setCofins] = useState<Valores>({});
  const [conta, setConta] = useState<Referencia>(SEM_CONTA);
  const [selecionarConta, setSelecionarConta] = useState(false);
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<(ReturnType<typeof prepararInclusao> & { versao: number; registro: ReturnType<typeof montarImobilizado> }) | null>(null);
  const destino = destinos[indice];
  const opcoes = (campo: string) => leiaute.registros[registro].campos.find((c) => c.nome === campo)?.valores ?? {};
  const seletor = (campo: string, rotulo: string, valores: Record<string, string>) => <label>{rotulo}
    <select value={dados[campo] ?? ''} onChange={(ev) => setDados({ ...dados, [campo]: ev.target.value })}>
      <option value="">Selecione</option>
      {Object.entries(valores).sort(([a], [b]) => a.localeCompare(b)).map(([codigo, nome]) =>
        <option key={codigo} value={codigo}>{codigo} · {nome}</option>)}
    </select>
  </label>;

  const revisar = () => {
    setErro('');
    try {
      if (!destino) throw new Error('Selecione o estabelecimento e período.');
      if (!dados.natBcCred || !dados.identificacaoBem || !dados.utilizacao) throw new Error('Preencha a natureza do crédito, a identificação e a utilização do bem.');
      if ([dados.descricao, dados.centroCusto].some((v) => /[|\r\n]/.test(v ?? ''))) throw new Error('Os campos não podem conter barras verticais nem quebras de linha.');
      const novos: NovoCadastro[] = [];
      const contaContabil = resolverCadastro(novos, '0500', conta);
      const comum = {
        tipo: 'imobilizado' as const, periodo: periodoIso(destino.e.periodo), identificacaoBem: dados.identificacaoBem,
        utilizacao: dados.utilizacao as ImobilizadoImport['utilizacao'], indOrigCred: (dados.indOrigCred || undefined) as ImobilizadoImport['indOrigCred'],
        parcelaSemCredito: dados.parcelaSemCredito, contaContabil, centroCusto: dados.centroCusto, descricao: dados.descricao,
        pis: { cst: pis.cst ?? '', aliquota: pis.aliquota }, cofins: { cst: cofins.cst ?? '', aliquota: cofins.aliquota },
      };
      const documento: ImobilizadoImport = aquisicao ? {
        ...comum, modalidade: 'aquisicao', natBcCred: '10',
        valorAquisicao: dados.valorAquisicao, mesAquisicao: dados.mesAquisicao || undefined,
        parcelas: dados.parcelas as ImobilizadoAquisicaoImport['parcelas'], baseMes: dados.baseMes,
      } : {
        ...comum, modalidade: 'depreciacao', natBcCred: dados.natBcCred as ImobilizadoDepreciacaoImport['natBcCred'],
        valorEncargo: dados.valorEncargo,
      };
      const plano = prepararInclusao(destino.e, destino.cnpj, novos, documento);
      setPrevia({ ...plano, versao, registro: montarImobilizado(documento) });
    } catch (e) { setErro((e as Error).message); }
  };

  if (selecionarConta && destino) return <SubtelaCadastroItem tipo="0500" escrituracoes={escrituracoes} destino={destino} atual={conta}
    aoEscolher={(valor) => { setConta(valor); setSelecionarConta(false); }} aoVoltar={() => setSelecionarConta(false)} />;

  return <Dialogo titulo={aquisicao ? 'Incluir aquisição de imobilizado (F130)' : 'Incluir depreciação de imobilizado (F120)'} tamanho="largo" aoFechar={aoFechar}
    rodape={<>
      <button onClick={previa ? () => { setPrevia(null); setErro(''); } : aoFechar}>{previa ? 'Voltar ao formulário' : 'Cancelar'}</button>
      <button className="primario" disabled={!destino} onClick={() => {
        if (!previa) return revisar();
        try {
          if (previa.versao !== versao) throw new Error('Os dados mudaram. Volte e revise a inclusão novamente.');
          previa.confirmar();
          aoIncluir();
        } catch (e) { setErro((e as Error).message); }
      }}>{previa ? 'Confirmar inclusão' : 'Revisar inclusão'}</button>
    </>}>
    {erro && <p className="aviso erro" role="alert">{erro}</p>}
    {previa ? <>
      <p>Será incluído um registro {registro} no período {periodoIso(destino.e.periodo)}.</p>
      <dl>
        {aquisicao && <><dt>Base total do crédito</dt><dd>{get(previa.registro, 'VL_BC_CRED')}</dd></>}
        <dt>Base de cálculo do mês</dt><dd>{get(previa.registro, 'VL_BC_PIS')}</dd>
        <dt>Valor do PIS</dt><dd>{get(previa.registro, 'VL_PIS')}</dd>
        <dt>Valor da Cofins</dt><dd>{get(previa.registro, 'VL_COFINS')}</dd>
      </dl>
      {previa.avisos.length > 0 && <ul>{previa.avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>}
    </> : <>
      <div className="inclusao-campos"><label>Estabelecimento e período
        <select value={indice} onChange={(ev) => { setIndice(Number(ev.target.value)); setConta(SEM_CONTA); }}>
          {destinos.map(({ e, cnpj }, i) => <option key={i} value={i}>{periodoIso(e.periodo)} · {cnpj} · {e.nomeArquivo}</option>)}
        </select>
      </label></div>
      {!destino ? <p>Nenhum estabelecimento disponível nas escriturações carregadas.</p> : <>
        <fieldset><legend>Dados do bem</legend>
          <div className="inclusao-campos">
            {seletor('natBcCred', 'Natureza da base de crédito *', opcoes('NAT_BC_CRED'))}
            {seletor('identificacaoBem', 'Identificação do bem *', BENS)}
            {seletor('indOrigCred', 'Origem do crédito', opcoes('IND_ORIG_CRED'))}
            {seletor('utilizacao', 'Utilização do bem *', opcoes('IND_UTIL_BEM_IMOB'))}
            <ControleCadastro rotulo="Conta contábil" valor={conta.novo?.COD_CTA || conta.codigo} abrir={() => setSelecionarConta(true)} />
          </div>
          <Campos campos={[[ 'descricao', 'Descrição do bem' ], [ 'centroCusto', 'Centro de custo' ]]} valores={dados} mudar={setDados} />
        </fieldset>
        <fieldset><legend>{aquisicao ? 'Aquisição do bem' : 'Encargos do mês'}</legend>
          <Campos campos={[
            ...(aquisicao ? [['mesAquisicao', 'Mês da aquisição', 'month'], ['valorAquisicao', 'Valor de aquisição *']]
              : [['valorEncargo', 'Encargo de depreciação ou amortização *']]),
            ['parcelaSemCredito', 'Parcela sem direito a crédito'],
          ]} valores={dados} mudar={setDados} />
          {aquisicao && <div className="inclusao-campos">{seletor('parcelas', 'Periodicidade do crédito *', PARCELAS)}</div>}
          {aquisicao && dados.parcelas === '9' && <Campos campos={[[ 'baseMes', 'Base de cálculo do mês *' ]]} valores={dados} mudar={setDados} />}
        </fieldset>
        <div className="inclusao-campos">
          <fieldset><legend>PIS/Pasep</legend><Campos campos={TRIBUTO} valores={pis} mudar={setPis} /></fieldset>
          <fieldset><legend>Cofins</legend><Campos campos={TRIBUTO} valores={cofins} mudar={setCofins} /></fieldset>
        </div>
      </>}
    </>}
  </Dialogo>;
}
