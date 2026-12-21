/**
 * Roteiro do tour guiado de primeiro uso.
 *
 * REGRA DO PROJETO (AGENTS.md): mudou tela, rótulo, fluxo ou opção que um passo cita?
 * Atualize o passo aqui, suba `VERSAO_TOUR` e escreva em `NOVIDADES` o que mudou.
 * Quem já viu o tour recebe o convite "O sistema mudou: ver o que há de novo".
 * `documentacao.test.ts` falha se o roteiro mudar sem subir a versão.
 *
 * Âncoras: cada passo aponta para elementos com `data-tour="<âncora>"`. A primeira
 * âncora que existir na tela é destacada; se nenhuma existir (aba sem dados, painel
 * fechado, modo demonstrativo), o passo aparece no centro da tela sem quebrar.
 */

/** Telas do App onde um passo acontece (o tour troca de aba antes de mostrar o passo). */
export type TelaTour = 'documentos' | 'regras' | 'apuracao' | 'configuracoes' | 'saldos-credores' | 'conferencia' | 'manual';

export interface PassoTour {
  id: string;
  titulo: string;
  /** Texto curto (2 a 4 frases). Marcação: **negrito**. */
  texto: string;
  /** Texto usado quando não há arquivo carregado (modo demonstrativo). Ausente = `texto`. */
  textoSemDados?: string;
  /** Aba onde o passo acontece; null = qualquer tela (não troca de aba). */
  tela: TelaTour | null;
  /** Âncoras `data-tour` em ordem de preferência; vazio = passo centralizado. */
  ancoras: string[];
  /** Seção do manual para "ler mais" (id de `conteudoManual.ts`). */
  secaoManual?: string;
}

/** Versão do roteiro. Suba sempre que um passo mudar, entrar ou sair. */
export const VERSAO_TOUR = 182;

export const PASSOS_TOUR: PassoTour[] = [
  {
    id: 'boas-vindas',
    titulo: 'Bem-vindo ao Editor SPED Contribuições',
    texto:
      'Aqui você corrige PIS/COFINS em lote, em vários meses de uma vez, e baixa os arquivos para o PVA, que continua validando e transmitindo. Nada sai deste computador. O tour leva uns 2 minutos: use → e ← ou os botões, e Esc para sair.',
    tela: null,
    ancoras: [],
    secaoManual: 'o-que-e',
  },
  {
    id: 'carregar',
    titulo: '1. Carregar os arquivos',
    texto:
      'Use **Importar arquivos** no painel **Novo arquivo**. No seletor **Empresa**, escolha o CNPJ e marque os períodos que vai trabalhar. Em **Períodos salvos**, use **Filtrar** para restringir a lista sem perder as marcações. Para incluir outro mês, use **Acrescentar arquivos**.',
    textoSemDados:
      'Comece adicionando os .txt, escolhendo uma empresa e marcando os períodos que vai trabalhar. Arquivo já transmitido, com assinatura, também serve. Enquanto isso, o tour segue em modo demonstrativo.',
    tela: null,
    ancoras: ['carregar-arquivos', 'acrescentar-arquivos'],
    secaoManual: 'carregar',
  },
  {
    id: 'tipo-linha',
    titulo: '2. Escolher o tipo de linha',
    texto:
      'Na **Árvore fiscal**, escolha o registro e use **Importar planilha própria**. **Salvar e reavaliar** atualiza a prévia. No C175, escolha Excluir C175 em lote e revise antes de confirmar. No C170, o Excel e o SPED Fiscal deixam em branco as bases e alíquotas por quantidade zeradas.',
    tela: 'documentos',
    ancoras: ['tipo-linha'],
    secaoManual: 'grades',
  },
  {
    id: 'filtrar',
    titulo: '3. Filtrar',
    texto:
      '**+ Filtro** monta condições como "CFOP está na lista 1101, 1102" e "CST PIS igual a 70". Os filtros valem juntos. O rodapé soma as linhas filtradas, inclusive C175. Em **Notas (C100)**, use **Atualizar** para revisar os totais de PIS e Cofins das notas do filtro pela soma de C170 ou C175 (NFC-e).',
    tela: 'documentos',
    ancoras: ['filtros'],
    secaoManual: 'grades',
  },
  {
    id: 'selecionar-tudo',
    titulo: '4. Selecionar tudo o que está filtrado',
    texto:
      'A caixa no cabeçalho da grade seleciona todas as linhas filtradas, de todos os meses. Para escolher à mão, clique na caixa de cada linha (ou em qualquer ponto dela): cada clique soma ou tira uma linha, sem precisar de tecla. Shift + clique marca o intervalo desde a última linha clicada.',
    tela: 'documentos',
    ancoras: ['selecionar-tudo', 'grade'],
    secaoManual: 'grades',
  },
  {
    id: 'alterar-tributacao',
    titulo: '5. Alterar a tributação',
    texto:
      'Com linhas selecionadas aparece este painel: **Alterar tributação** troca CST, alíquotas, base, conta. Também dá para definir um campo, excluir ou exportar a seleção para CSV.',
    textoSemDados:
      'Com linhas selecionadas aparece um painel embaixo da grade: **Alterar tributação** troca CST, alíquotas, base e conta de todas elas de uma vez. Também dá para definir um campo, excluir ou exportar para CSV.',
    tela: 'documentos',
    ancoras: ['painel-lote', 'grade'],
    secaoManual: 'edicao-lote',
  },
  {
    id: 'previa',
    titulo: '6. Ver a prévia antes de aplicar',
    texto:
      '**Ver prévia** mostra quantas linhas mudam, a variação de PIS e COFINS mês a mês e uma amostra antes/depois. O botão Aplicar só aparece depois. Atenção à base "menos desconto e ICMS": em alguns ERPs o desconto já é o ICMS.',
    tela: 'documentos',
    ancoras: ['previa'],
    secaoManual: 'edicao-lote',
  },
  {
    id: 'salvar-regra',
    titulo: '7. Salvar como regra',
    texto:
      'Depois de aplicar, **Salvar como regra** guarda o filtro e a ação com um nome, na aba **Regras**. Lá a regra vale para todos os meses de uma vez e pode ser exportada para outro cliente.',
    tela: 'documentos',
    ancoras: ['salvar-como-regra', 'aba-regras'],
    secaoManual: 'regras',
  },
  {
    id: 'cadastros',
    titulo: 'À parte: cadastros',
    texto: 'Na árvore fiscal, abra **Cadastros**, acima de **Documentos**, e escolha a subaba. Em **Composição Receita (0900)**, use **Atualizar** para revisar o 0900 e preservar blocos com dúvida. Use **Análise Itens**, **Análise Participantes** ou **Análise Unidades** para revisar e copiar cadastros faltantes.',
    tela: null,
    ancoras: ['aba-cadastros'],
    secaoManual: 'cadastros',
  },
  {
    id: 'criterios',
    titulo: '8. Responder os critérios da apuração',
    texto:
      'Em **Configurações**, abra **Critérios da apuração** para confirmar as escolhas de cada empresa. Em **Regime de Apuração (0110)**, revise os campos antes de gravar. Use **Prioridade dos tipos de crédito** para ordenar os códigos dentro de cada conjunto de créditos.',
    tela: 'configuracoes',
    ancoras: ['criterios-formulario'],
    secaoManual: 'apuracao-criterios',
  },
  {
    id: 'recalcular',
    titulo: '9. Recalcular a apuração',
    texto:
      'Em **Recálculo Apuração**, use **Recalcular apuração** para atualizar os valores de PIS/Pasep e Cofins. Se houver tributação pendente do SPED Fiscal, abra a grade filtrada pelos atalhos do aviso. CST 98 zerado permite recalcular a entrada. Em **Mensagens**, os erros ligados a documentos oferecem atalho para a grade.',
    tela: 'apuracao',
    ancoras: ['recalcular-apuracao'],
    secaoManual: 'apuracao',
  },
  {
    id: 'antes-depois',
    titulo: '10. Ler o antes e o depois',
    texto:
      'Selecione o mês e alterne entre PIS/Pasep e Cofins. Use **Rolar para baixo** se necessário. Clique na variação para comparar com a apuração original. Confira os saldos nos cartões. Em **Importar Ajustes**, mapeie o período para importar em vários meses. **Exportar Excel** inclui todos os meses.',
    tela: 'apuracao',
    ancoras: ['apuracao-quadro'],
    secaoManual: 'apuracao',
  },
  {
    id: 'rateio',
    titulo: 'Revisar a receita do rateio',
    texto: 'Em **Rateio (0111)**, use **Editar valores** ou **Incluir 0111**. O total é automático. **Recalcular 0111** propõe as receitas e exclui operações sem receita, como remessas, bonificações, transferências e devoluções. Confirme os períodos aptos. A apuração por variação usa o último 0111 confirmado.',
    tela: 'configuracoes',
    ancoras: ['rateio-0111'],
    secaoManual: 'apuracao-0111',
  },
  {
    id: 'creditos-natureza',
    titulo: 'Conferir créditos por natureza',
    texto: 'Na subaba **Créditos por Natureza**, selecione o mês e o tributo para ver a base, o crédito e os ajustes. Clique no código para abrir o detalhamento por CST.',
    tela: 'apuracao',
    ancoras: ['creditos-por-natureza'],
    secaoManual: 'apuracao',
  },
  {
    id: 'receitas-nao-tributadas',
    titulo: 'Consultar receitas não tributadas',
    texto: 'Em **Receitas Não Tributadas**, escolha o mês para consultar M400 e M800 por CST. Use **Incluir registro**, **Editar** ou **Excluir** no M400 ou M800. Abra o CST para manter as naturezas do M410 ou M810. Use **Atualizar** para revisar e gravar a soma dos documentos por CST.',
    tela: 'apuracao',
    ancoras: ['receitas-nao-tributadas'],
    secaoManual: 'apuracao-natureza',
  },
  {
    id: 'saldos-credores',
    titulo: 'Consultar e editar saldos credores',
    texto: 'Em **Controle Saldo Credor**, escolha o mês e o tributo para ver os registros 1100 ou 1500. Use **Incluir**, **Editar** ou **Importar planilha própria** e revise os dados antes de confirmar. Confira **Desconto no mês da escrituração**. O recálculo preserva os valores manuais dos créditos de origem anterior.',
    tela: 'saldos-credores',
    ancoras: ['saldos-credores', 'aba-saldos-credores'],
    secaoManual: 'apuracao-saldo',
  },
  {
    id: 'conferencia',
    titulo: '11. Conferir',
    texto:
      'Na aba **Conferência**, use os controles no alto para verificar os meses e baixar o arquivo. A tela mostra ocorrências de cadastro, CST, valores e datas, e mudanças que você pode reverter ou restaurar. NFC-e modelo 65 com C175 pode ficar sem código de participante.',
    tela: 'conferencia',
    ancoras: ['conferencia-acoes'],
    secaoManual: 'conferencia',
  },
  {
    id: 'baixar',
    titulo: '12. Baixar e levar ao PVA',
    texto:
      'Clique em **Gerar SPED** na árvore fiscal. Na subtela, confira as linhas originais e atuais, selecione os períodos e confirme. Um período gera um TXT e vários geram um ZIP. No PVA: importar, validar, ajustar os meses não recalculados, assinar e transmitir. Baixe antes de fechar a aba.',
    tela: null,
    ancoras: ['baixar-arquivos'],
    secaoManual: 'baixar-pva',
  },
  {
    id: 'manual',
    titulo: 'Manual e este tour',
    texto:
      'Em **Ajuda**, o **Manual** explica as telas, opções e avisos. Para rever este tour, abra a subaba **Tour guiado** e clique em **Iniciar tour**.',
    tela: null,
    ancoras: ['aba-manual', 'botao-tour'],
    secaoManual: 'sobre-ajuda',
  },
];

/**
 * O que mudou em cada versão do roteiro (a partir da 2): o convite "O sistema mudou"
 * mostra só estes passos. Obrigatório para toda versão > 1 (o teste confere).
 */
export const NOVIDADES: Record<number, { resumo: string; passos: string[] }> = {
  182: { resumo: 'Importar planilha própria de NFC-e permite excluir C175 em lote com identificação exata e revisão.', passos: ['tipo-linha'] },
  181: { resumo: 'O rodapé de NFC-e (C175) soma valores, descontos e bases e valores de PIS e Cofins das linhas filtradas.', passos: ['filtrar'] },
  180: { resumo: 'A apuração por variação usa o último 0111 confirmado e aplica apenas alterações posteriores da receita.', passos: ['rateio', 'criterios'] },
  179: { resumo: 'A conferência dispensa código de participante na NFC-e modelo 65 com C175, inclusive após edição ou importação.', passos: ['conferencia'] },
  178: { resumo: 'Recalcular 0111 desconsidera remessas e demais CFOPs inequivocamente sem receita.', passos: ['rateio'] },
  177: { resumo: 'Análise Unidades copia automaticamente cadastros equivalentes da origem mais antiga e mantém divergências para escolha.', passos: ['cadastros'] },
  176: { resumo: 'Análise Itens e Análise Participantes copiam automaticamente os cadastros equivalentes da origem mais antiga e deixam os divergentes para escolha.', passos: ['cadastros'] },
  175: { resumo: 'A planilha própria de Energia preenche C501 e C505 pendentes do SPED Fiscal e indica pares vazios redundantes na prévia.', passos: ['tipo-linha'] },
  174: { resumo: 'A planilha própria de fretes preenche D101 e D105 pendentes do SPED Fiscal e indica complementos vazios redundantes na prévia.', passos: ['tipo-linha'] },
  173: { resumo: 'Análise de duplicidades C175 considera valores de operação iguais e permite seleção em lote por origem.', passos: ['tipo-linha'] },
  172: { resumo: 'NFC-e (C175) permite analisar possíveis duplicidades, comparar detalhamentos por nota e revisar a exclusão dos registros selecionados.', passos: ['tipo-linha'] },
  171: { resumo: 'Importar planilha própria de NFC-e identifica o C175 existente mesmo com mudança da combinação fiscal quando a correspondência é única.', passos: ['tipo-linha'] },
  170: { resumo: 'Atualizar em Notas (C100) soma PIS e Cofins dos C175 da NFC-e modelo 65.', passos: ['filtrar'] },
  169: { resumo: 'Recalcular 0111 considera as receitas de NFC-e modelo 65 pelo valor da operação do C175.', passos: ['rateio'] },
  168: { resumo: 'Recalcular 0111 lista todas as notas pendentes por período, com motivo e atalho para localizar a nota.', passos: ['rateio'] },
  167: { resumo: 'Recalcular 0111 desconsidera também o CFOP 6.209.', passos: ['rateio'] },
  166: { resumo: 'Recalcular 0111 desconsidera a devolução de transferência no CFOP 5.209.', passos: ['rateio'] },
  165: { resumo: 'Ignorar pendência permite importar itens com COD_ITEM vazio ou sem cadastro, destacados em vermelho até a correção.', passos: ['tipo-linha', 'cadastros'] },
  164: { resumo: 'Unidades Medida aceita planilha própria e importa a primeira ocorrência válida de cada código.', passos: ['cadastros'] },
  163: { resumo: 'Na importação do Plano de Contas, a primeira ocorrência válida de uma conta repetida prevalece.', passos: ['cadastros'] },
  162: { resumo: 'Na importação de produtos, a primeira ocorrência válida de um código repetido prevalece.', passos: ['cadastros'] },
  161: { resumo: 'Na importação de participantes, a primeira ocorrência válida de um código repetido prevalece.', passos: ['cadastros'] },
  160: { resumo: 'Atualizar 0900 preserva os blocos incertos e recalcula os totais.', passos: ['cadastros'] },
  159: { resumo: 'Composição Receita permite atualizar o 0900 com revisão na própria subaba.', passos: ['cadastros'] },
  158: { resumo: 'Cadastros aparece antes de Documentos na árvore fiscal.', passos: ['cadastros'] },
  157: { resumo: 'Receitas Não Tributadas permite revisar e atualizar o total por CST a partir dos documentos.', passos: ['receitas-nao-tributadas'] },
  156: { resumo: 'Recalcular 0111 exclui a baixa de estoque no CFOP 5.927.', passos: ['rateio'] },
  155: { resumo: 'Análise Unidades permite revisar e copiar cadastros 0190 faltantes.', passos: ['cadastros'] },
  154: { resumo: 'Análise Participantes permite revisar e copiar cadastros 0150 faltantes.', passos: ['cadastros'] },
  153: { resumo: 'Análise Itens permite revisar e copiar cadastros 0200 faltantes.', passos: ['cadastros'] },
  152: { resumo: 'A importação de ajustes permite mapear o período da escrituração.', passos: ['antes-depois'] },
  151: { resumo: 'Importe ajustes de crédito e débito do Bloco M por planilha própria.', passos: ['antes-depois'] },
  150: { resumo: 'Receitas Não Tributadas permite selecionar a conta contábil no 0500 da escrituração.', passos: ['receitas-nao-tributadas'] },
  149: { resumo: 'Recalcular 0111 desconsidera transferências como o CFOP 5.151.', passos: ['rateio'] },
  148: { resumo: 'O formulário de saldo credor mostra o desconto do próprio mês na linha do mês da escrituração.', passos: ['saldos-credores'] },
  147: { resumo: 'Critérios da apuração permite ordenar os tipos de crédito dentro de cada conjunto.', passos: ['criterios'] },
  146: { resumo: 'O resumo da apuração mostra créditos descontados de meses anteriores e os saldos credores do mês e total.', passos: ['antes-depois'] },
  145: { resumo: 'Débito por tipo mostra os créditos descontados e o saldo a recolher.', passos: ['antes-depois'] },
  144: { resumo: 'Cadastros permite editar a composição das receitas por bloco no Registro 0900.', passos: ['cadastros'] },
  143: { resumo: 'Cadastros apresenta Dados da Empresa (0000) e Dados Contabilista (0100).', passos: ['cadastros'] },
  142: { resumo: 'Cadastros permite revisar e editar os dados do contabilista no Registro 0100.', passos: ['cadastros'] },
  141: { resumo: 'Cadastros permite revisar e editar o Registro 0000.', passos: ['cadastros'] },
  140: { resumo: 'A planilha própria interpreta valores nos formatos brasileiro e americano.', passos: ['tipo-linha'] },
  139: { resumo: 'Inclua, edite e exclua receitas por CST e suas naturezas no Bloco M.', passos: ['receitas-nao-tributadas'] },
  138: { resumo: 'Edite ou inclua naturezas nos registros M410 e M810 com revisão do total.', passos: ['receitas-nao-tributadas'] },
  137: { resumo: 'O recálculo do Bloco M preserva os valores manuais de créditos de origem anterior.', passos: ['saldos-credores', 'recalcular'] },
  136: { resumo: 'As importações de C170 deixam em branco bases e alíquotas por quantidade zeradas.', passos: ['tipo-linha'] },
  135: { resumo: 'Atualize o PIS e a Cofins das notas filtradas pela soma de C170 ou C175 (NFC-e).', passos: ['filtrar'] },
  134: { resumo: 'Inclua, edite, exclua ou importe do Excel os registros 1100 e 1500 no Controle Saldo Credor.', passos: ['saldos-credores'] },
  133: { resumo: 'Créditos dos CSTs 60 a 66 usam 106, 206 ou 306. O CST 67 usa 107, 207 ou 307 conforme o vínculo encontrado.', passos: ['recalcular'] },
  132: { resumo: 'O botão Ajustes permite incluir, editar e excluir lançamentos manuais de crédito e débito.', passos: ['antes-depois'] },
  131: { resumo: 'Lançar ajuste permite selecionar o código vigente da Tabela 4.3.8.', passos: ['antes-depois'] },
  130: { resumo: 'O detalhamento mensal mostra totais de créditos e débitos e permite lançar ajustes por tipo.', passos: ['antes-depois'] },
  129: { resumo: 'O menu Colunas permite selecionar todas de uma vez.', passos: ['filtrar'] },
  128: { resumo: 'A seleção de colunas funciona também nas grades filtradas para revisar pendências.', passos: ['filtrar'] },
  127: { resumo: 'Análise Contas completa o 0500 com cadastros da mesma empresa e permite baixar as pendências em Excel.', passos: ['cadastros'] },
  126: { resumo: 'A importação de planilha própria do F120 arredonda as bases de PIS e Cofins a duas casas decimais.', passos: ['tipo-linha'] },
  125: { resumo: 'A importação de planilha própria do F120 arredonda o encargo de depreciação a duas casas decimais.', passos: ['tipo-linha'] },
  124: { resumo: 'O botão Gerar SPED abre a seleção na escrituração em trabalho.', passos: ['baixar'] },
  123: { resumo: 'Gerar SPED permite escolher os períodos e conferir as contagens de linhas antes de baixar.', passos: ['baixar'] },
  122: { resumo: 'Períodos salvos pode ser filtrado por ano, mês e ano ou mês, mantendo as marcações.', passos: ['carregar'] },
  121: { resumo: 'O cálculo do 0111 desconsidera as devoluções de compra.', passos: ['rateio'] },
  120: { resumo: 'O botão Recalcular 0111 mostra uma proposta antes de gravar e separa a operação do recálculo do Bloco M.', passos: ['rateio'] },
  119: { resumo: 'Rateio (0111) permite incluir o registro ausente em períodos com rateio proporcional e editar os valores existentes.', passos: ['rateio'] },
  118: { resumo: 'Rateio (0111) mostra as quatro parcelas e o total por período, além do critério aplicado no recálculo.', passos: ['rateio'] },
  117: { resumo: 'Rateio (0111) abre um período com registro disponível e mostra a edição e o resumo em cartões.', passos: ['rateio'] },
  116: { resumo: 'Configurações permite editar e revisar o Rateio (0111) por período e recalcular a apuração.', passos: ['rateio'] },
  115: { resumo: 'Configurações reúne os critérios da apuração e a edição do 0110 por período.', passos: ['criterios'] },
  114: { resumo: 'A correção de participante sem código é reaplicada nas linhas da mesma chave de acesso.', passos: ['tipo-linha'] },
  113: { resumo: 'Energia ignora o apóstrofo inicial na chave de acesso importada do Excel.', passos: ['tipo-linha'] },
  112: { resumo: 'Em Energia, os campos de posição ficam recolhidos até serem exibidos ou mapeados.', passos: ['tipo-linha'] },
  111: { resumo: 'A importação de Energia arredonda o valor dos itens do C501 e do C505 para duas casas decimais.', passos: ['tipo-linha'] },
  110: { resumo: 'A importação de Fretes arredonda o valor dos itens do D101 e do D105 para duas casas decimais.', passos: ['tipo-linha'] },
  109: { resumo: 'Serviços aceita vários processos A111 na linha do A100, com pares de número e origem.', passos: ['tipo-linha'] },
  108: { resumo: 'Fretes e Energia aceitam vários processos na mesma linha, com pares de número e origem.', passos: ['tipo-linha'] },
  107: { resumo: 'Fretes e Energia aceitam os processos D111 e C509 na mesma linha do documento.', passos: ['tipo-linha'] },
  106: { resumo: 'A folha Principal de Serviços importa A110, A111 e A120 na mesma linha do A100.', passos: ['tipo-linha'] },
  105: { resumo: 'Na importação de Serviços, os atalhos da folha Principal levam aos campos da nota A100 e do item A170.', passos: ['tipo-linha'] },
  104: { resumo: 'A folha Principal da importação de Energia permite mapear C500, C501 e C505 na mesma linha.', passos: ['tipo-linha'] },
  103: { resumo: 'A folha Principal da importação de fretes permite mapear D100, D101 e D105 na mesma linha.', passos: ['tipo-linha'] },
  102: { resumo: 'Na planilha de Fretes, o valor total do D100 é arredondado e D101 e D105 são pareados por natureza.', passos: ['tipo-linha'] },
  101: { resumo: 'A planilha do F130 usa o identificador para sugerir inclusão ou alteração e recebe o F139 na mesma linha.', passos: ['tipo-linha'] },
  100: { resumo: 'Ao salvar um cadastro na prévia, todas as páginas são reavaliadas.', passos: ['tipo-linha'] },
  99: { resumo: 'A planilha do F120 propõe inclusão quando o identificador não é localizado no estabelecimento e período.', passos: ['tipo-linha'] },
  98: { resumo: 'Os processos F129 agora são mapeados na própria linha do F120.', passos: ['tipo-linha'] },
  97: { resumo: 'A planilha de NFC-e consolida linhas da mesma combinação de CFOP, CST e alíquotas em um C175.', passos: ['tipo-linha'] },
  96: { resumo: 'A planilha própria de NFC-e oferece um leiaute completo com C100 e C175 na mesma linha.', passos: ['tipo-linha'] },
  95: { resumo: 'A importação por planilha própria identifica inclusões e alterações sem mapear a coluna Ação.', passos: ['tipo-linha', 'cadastros'] },
  94: { resumo: 'Na planilha própria de C100 e C170, o mapeamento usa a identificação automática de inclusões e alterações.', passos: ['tipo-linha'] },
  93: { resumo: 'A planilha própria do C100 permite converter notas canceladas ou inutilizadas após confirmação na prévia.', passos: ['tipo-linha'] },
  92: { resumo: 'Na planilha F100, um identificador sem correspondência pode gerar uma inclusão mediante confirmação na prévia.', passos: ['tipo-linha'] },
  91: { resumo: 'Na planilha própria de F100, confirme as inclusões na prévia e informe os processos F111 na mesma linha.', passos: ['tipo-linha'] },
  90: { resumo: 'Plano de Contas (0500) aceita planilha própria com conferência da data e da conta referencial.', passos: ['cadastros'] },
  89: { resumo: 'Produtos e serviços (0200) aceita planilha própria e confere a unidade no 0190.', passos: ['cadastros'] },
  88: { resumo: 'Participantes (0150) aceita planilha própria por estabelecimento, período e código.', passos: ['cadastros'] },
  87: { resumo: 'NFC-e (C175) aceita planilha própria vinculada ao C100 pela chave de acesso.', passos: ['tipo-linha'] },
  86: { resumo: 'Energia (C500) aceita planilha própria com detalhamentos C501, C505 e processos C509.', passos: ['tipo-linha'] },
  85: { resumo: 'Imobilizado: aquisição (F130) aceita planilha própria com processos F139.', passos: ['tipo-linha'] },
  84: { resumo: 'Imobilizado: depreciação (F120) aceita planilha própria com processos F129.', passos: ['tipo-linha'] },
  83: { resumo: 'Outras operações (F100) aceita planilha própria e vínculos com processos F111.', passos: ['tipo-linha'] },
  82: { resumo: 'Fretes (D100) aceita planilha própria com D101, D105 e D111.', passos: ['tipo-linha'] },
  81: { resumo: 'Serviços (A100) aceita planilha própria de notas, itens e complementos.', passos: ['tipo-linha'] },
  80: { resumo: 'Receitas Não Tributadas mostra M400 e M800 por mês, com os registros M410 e M810 ao detalhar o CST.', passos: ['receitas-nao-tributadas'] },
  79: { resumo: 'Na Apuração, o cartão agora se chama Débito Apurado e a coluna se chama Débito.', passos: ['antes-depois'] },
  78: { resumo: 'A subaba Bloco M agora se chama Recálculo Apuração.', passos: ['recalcular'] },
  77: { resumo: 'A aba do Bloco 1 agora se chama Controle Saldo Credor.', passos: ['saldos-credores'] },
  76: { resumo: 'A aba Conferência abre diretamente nos controles de verificação e download.', passos: ['conferencia'] },
  75: { resumo: 'A inclusão de participante tem rótulos curtos e campos separados em Identificação e Endereço.', passos: ['cadastros'] },
  74: { resumo: 'Na planilha própria, trate pendências por item ou em lote e corrija cadastros na prévia.', passos: ['tipo-linha'] },
  73: { resumo: 'A planilha própria aceita documentos cancelados, denegados ou inutilizados como C100 sem itens.', passos: ['tipo-linha'] },
  72: { resumo: 'Na importação pelo Excel, a barra compacta dá mais espaço à tabela de mapeamento.', passos: ['tipo-linha'] },
  71: { resumo: 'Escolha, edite e exclua mapeamentos, ou use Salvar no rodapé para dar um nome aos vínculos.', passos: ['tipo-linha'] },
  70: { resumo: 'Salve, carregue e edite mapeamentos de planilha por nome.', passos: ['tipo-linha'] },
  69: { resumo: 'Datas da planilha própria são exibidas em DD/MM/AAAA.', passos: ['tipo-linha'] },
  68: { resumo: 'A importação por planilha completa o código de situação da nota para dois dígitos.', passos: ['tipo-linha'] },
  67: { resumo: 'Na planilha própria, o CST ICMS é exibido e importado com três dígitos.', passos: ['tipo-linha'] },
  66: { resumo: 'O mapeamento automático reconhece i_num_item como o número do item do C170.', passos: ['tipo-linha'] },
  65: { resumo: 'O mapeamento automático reconhece abreviações do leiaute, como c_mod para COD_MOD.', passos: ['tipo-linha'] },
  64: { resumo: 'Use Mapear automaticamente para vincular campos pelos cabeçalhos do Excel.', passos: ['tipo-linha'] },
  63: { resumo: 'A planilha própria é rejeitada se contiver um CNPJ de outra empresa.', passos: ['tipo-linha'] },
  62: { resumo: 'Mapeie a planilha por campo do editor e baixe o relatório com o resultado da importação.', passos: ['tipo-linha'] },
  61: { resumo: 'Importe planilhas próprias para alterar ou incluir notas e itens no mesmo arquivo.', passos: ['tipo-linha'] },
  60: { resumo: 'Os campos do cabeçalho da nota fiscal se reorganizam em telas estreitas.', passos: ['tipo-linha'] },
  59: { resumo: 'Na inclusão de serviços, os campos com códigos usam listas iguais às do CST.', passos: ['tipo-linha'] },
  58: { resumo: 'Escolha o país e busque o município ao incluir participantes.', passos: ['cadastros'] },
  57: { resumo: 'Unidades Medida (0190) tem inclusão manual, integração com Excel e importação do SPED Fiscal.', passos: ['cadastros'] },
  56: { resumo: 'Plano de Contas (0500) tem inclusão manual, integração com Excel e importação do SPED Fiscal.', passos: ['cadastros'] },
  55: { resumo: 'NFC-e (C175) tem grade, inclusão manual e importação e exportação por Excel.', passos: ['tipo-linha'] },
  54: { resumo: 'O cabeçalho mostra o nome da subaba ativa.', passos: ['tipo-linha'] },
  53: { resumo: 'Importe vários TXT do SPED Fiscal de uma vez, com conferência dos períodos em aberto.', passos: ['cadastros'] },
  52: { resumo: 'A árvore fiscal identifica a grade de fretes como Fretes (D100).', passos: ['tipo-linha'] },
  51: { resumo: 'A árvore fiscal mostra os códigos A100, C170, C100 e C500 nos rótulos dos documentos.', passos: ['tipo-linha'] },
  50: { resumo: 'Gerar SPED fica na árvore fiscal. A seção Ajuda reúne Manual e Tour guiado.', passos: ['baixar', 'manual'] },
  49: { resumo: 'A tela de empresas usa um seletor, uma tabela de períodos e um painel de importação.', passos: ['carregar'] },
  48: { resumo: 'A Árvore fiscal organiza as telas e os registros pelos blocos da escrituração.', passos: ['tipo-linha', 'cadastros', 'recalcular'] },
  47: { resumo: 'F120 e F130 têm formulários de inclusão próprios com revisão das bases e dos créditos.', passos: ['tipo-linha'] },
  46: { resumo: 'Na inclusão manual, selecione os CSTs de PIS e Cofins pelo código e pela descrição.', passos: ['cadastros'] },
  45: { resumo: 'Na inclusão manual, base e alíquota preenchem os valores de PIS e Cofins com duas casas decimais.', passos: ['cadastros'] },
  44: { resumo: 'Na inclusão de F100, escolha a natureza da base de crédito pelo código e pela descrição.', passos: ['cadastros'] },
  43: { resumo: 'Cadastros importa participantes e itens do SPED Fiscal, mostra a origem e gera relatório Excel.', passos: ['cadastros'] },
  42: { resumo: 'Ao alterar o filtro ou a busca, a grade limpa a seleção e mostra o resultado sem travar.', passos: ['filtrar'] },
  41: { resumo: 'CST 98 zerado é aceito na entrada. Mensagens abrem registros pendentes, e o Excel da importação é baixado por botão.', passos: ['recalcular', 'cadastros'] },
  40: { resumo: 'A importação fiscal inclui cadastros faltantes, lista recusas no Excel e destaca pendências na grade.', passos: ['cadastros'] },
  39: { resumo: 'Apuração indica quais registros do SPED Fiscal precisam de preenchimento e abre a grade filtrada.', passos: ['recalcular'] },
  38: { resumo: 'Energia (C500) importa contas C500 do SPED Fiscal e gera relatório Excel.', passos: ['cadastros'] },
  37: { resumo: 'Fretes (D100) importa D100 do SPED Fiscal e gera relatório Excel.', passos: ['cadastros'] },
  36: { resumo: 'Documentos importa notas e itens do SPED Fiscal e gera um relatório Excel.', passos: ['cadastros'] },
  35: { resumo: 'A referência original da apuração é preservada ao reabrir os períodos.', passos: ['antes-depois'] },
  34: { resumo: 'A biblioteca permite excluir uma empresa ou períodos selecionados, com confirmação.', passos: ['carregar'] },
  33: { resumo: 'Clique na variação da apuração para ver sua composição no Bloco M.', passos: ['antes-depois'] },
  32: { resumo: 'A inclusão de itens tem busca de CFOP e mostra a natureza de crédito configurada.', passos: ['cadastros'] },
  31: { resumo: 'A grade Serviços (A100) tem formulário próprio para A100 e A170.', passos: ['cadastros'] },
  30: { resumo: 'A grade F100 tem um formulário próprio de inclusão.', passos: ['cadastros'] },
  29: { resumo: 'O item da nota tem subtelas para selecionar ou cadastrar natureza da operação e conta contábil.', passos: ['cadastros'] },
  28: { resumo: 'A unidade de medida e de inventário pode ser escolhida ou cadastrada em uma subtela.', passos: ['cadastros'] },
  27: { resumo: 'O cadastro de produto tem campos compactos e seletor de tipo de item.', passos: ['cadastros'] },
  26: { resumo: 'Os itens da nota têm uma subtela para buscar e cadastrar produtos ou serviços.', passos: ['cadastros'] },
  25: { resumo: 'Os indicadores de pagamento e frete da nota têm seletores por código e descrição.', passos: ['cadastros'] },
  24: { resumo: 'A inclusão manual aceita notas nas situações 02 a 05 sem itens.', passos: ['cadastros'] },
  23: { resumo: 'A situação da nota é escolhida pela tabela da EFD-Contribuições.', passos: ['cadastros'] },
  22: { resumo: "A seleção de participante abre uma subtela com lista, busca e criação de cadastro.", passos: ["cadastros"] },
  21: { resumo: 'A inclusão de notas tem busca de participantes.', passos: ['cadastros'] },
  20: { resumo: 'A inclusão manual volta ao formulário de notas e itens.', passos: ['cadastros'] },
  19: { resumo: 'A inclusão manual permite selecionar cadastros.', passos: ['cadastros'] },
  18: { resumo: 'Documentos e Cadastros permitem incluir registros manualmente.', passos: ['cadastros'] },
  17: { resumo: 'O botão Gerar SPED gera os arquivos para o PVA.', passos: ['baixar'] },
  16: { resumo: 'A exportação para Excel inclui todas as colunas de Documentos e Cadastros.', passos: ['cadastros'] },
  2: {
    resumo: 'A aba Documentos ganhou serviços (NFS-e) e bens do imobilizado (F120/F130), e há uma aba nova, Cadastros, para participantes e produtos.',
    passos: ['tipo-linha', 'cadastros'],
  },
  3: {
    resumo: 'Na grade, cada clique numa linha (na caixa ou em qualquer ponto dela) soma ou tira a linha da seleção, sem Ctrl/Cmd. Shift + clique marca um intervalo.',
    passos: ['selecionar-tudo'],
  },
  4: {
    resumo: 'O sistema passou a se chamar Editor SPED Contribuições. Nada mudou no jeito de usar.',
    passos: ['boas-vindas'],
  },
  5: {
    resumo: 'As abas Cadastros e Apuração agora exportam para Excel.',
    passos: ['cadastros', 'antes-depois'],
  },
  6: {
    resumo: 'Documentos e Cadastros agora importam planilhas Excel para alterar e incluir registros.',
    passos: ['cadastros'],
  },
  7: {
    resumo: 'A apuração passou a incluir vendas por NFC-e e o resumo diário de serviços de transporte.',
    passos: ['recalcular'],
  },
  8: {
    resumo: 'A apuração passou a separar as contribuições do regime misto nas alíquotas básicas do CST 01.',
    passos: ['recalcular'],
  },
  9: {
    resumo: 'A apuração do regime misto pode usar alíquotas diferenciadas e a divisão de crédito do arquivo original.',
    passos: ['recalcular'],
  },
  10: {
    resumo: 'Apuração agora tem quatro subabas: Recálculo Apuração, Mensagens, Critérios da apuração e Rateio (0111).',
    passos: ['criterios', 'recalcular', 'rateio'],
  },
  11: {
    resumo: 'A subaba Recálculo Apuração separa os valores a recolher por regime e permite rolar a tabela de meses com o cabeçalho fixo.',
    passos: ['antes-depois'],
  },
  12: {
    resumo: 'Os cartões de Recálculo Apuração mostram o resumo do mês selecionado na tabela.',
    passos: ['antes-depois'],
  },
  13: {
    resumo: 'A subaba Créditos por Natureza detalha as bases, créditos e ajustes de PIS/Pasep e Cofins por CST.',
    passos: ['creditos-natureza'],
  },
  14: {
    resumo: 'A aba Controle Saldo Credor consulta e edita os registros 1100 e 1500 por mês e tributo.',
    passos: ['saldos-credores'],
  },
  15: {
    resumo: 'Os arquivos ficam organizados por empresa e período; a pessoa escolhe quais meses abrir para trabalhar.',
    passos: ['carregar'],
  },
};
