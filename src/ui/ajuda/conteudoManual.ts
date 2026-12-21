/**
 * Conteúdo do Manual (aba Manual). Só dados: o componente `TelaManual` só desenha.
 *
 * Marcação dentro dos textos (ver `TextoRico.tsx`): **negrito**, `código` e
 * [texto](#id-da-secao) para ligar a outra seção.
 *
 * REGRA DO PROJETO (AGENTS.md): toda mudança de tela, rótulo, fluxo, opção ou
 * comportamento fiscal atualiza, na mesma alteração, a seção que fala dela aqui,
 * sobe `VERSAO_MANUAL` e, se o roteiro do tour mudou, `VERSAO_TOUR` em `passosTour.ts`.
 * Os testes de `documentacao.test.ts` falham quando isso fica para trás.
 *
 * Cada afirmação daqui foi conferida no código. Seção com `conferirAoIntegrar`
 * descreve comportamento que estava mudando no motor quando foi escrita: confira no
 * código e apague o campo.
 */
import type { ConfigApuracao } from '../../core/apuracao/contrato';
import type { TipoLinhaTodos } from '../../core/linhas';
import { ROTULO_TIPO } from '../formato';
import type { Acao } from '../../core/regras';
import type { ModoBaseForm } from '../acoes';
import { CRITERIOS, type IdCriterio } from '../../core/apuracao';

/** Sobe a cada revisão do manual (o carimbo de `carimbo.ts` guarda a última revisada). */
export const VERSAO_MANUAL = 202;

export type Bloco =
  | { tipo: 'p'; texto: string }
  | { tipo: 'subtitulo'; texto: string }
  | { tipo: 'lista'; itens: string[] }
  | { tipo: 'passos'; itens: string[] }
  | { tipo: 'alerta'; texto: string; nivel?: 'alerta' | 'info' }
  | { tipo: 'tabela'; cabecalho: string[]; linhas: string[][] };

export type IdGrupo = 'comeco' | 'documentos' | 'regras' | 'apuracao' | 'entregar' | 'referencia';

export const GRUPOS: { id: IdGrupo; titulo: string }[] = [
  { id: 'comeco', titulo: 'Começo' },
  { id: 'documentos', titulo: 'Documentos e edição' },
  { id: 'regras', titulo: 'Regras e importação' },
  { id: 'apuracao', titulo: 'Apuração' },
  { id: 'entregar', titulo: 'Conferir e entregar' },
  { id: 'referencia', titulo: 'Referência' },
];

export interface Secao {
  /** Âncora da seção (vira `#manual-<id>`). Não mude: o tour e outras seções ligam para cá. */
  id: string;
  titulo: string;
  grupo: IdGrupo;
  /** Uma linha: aparece no índice ao passar o mouse e conta na busca. */
  resumo: string;
  blocos: Bloco[];
  /** Comportamento que estava mudando no motor quando a seção foi escrita: o que conferir. */
  conferirAoIntegrar?: string;
}

const p = (texto: string): Bloco => ({ tipo: 'p', texto });
const sub = (texto: string): Bloco => ({ tipo: 'subtitulo', texto });
const lista = (...itens: string[]): Bloco => ({ tipo: 'lista', itens });
const passos = (...itens: string[]): Bloco => ({ tipo: 'passos', itens });
const alerta = (texto: string, nivel: 'alerta' | 'info' = 'alerta'): Bloco => ({ tipo: 'alerta', texto, nivel });
const tabela = (cabecalho: string[], ...linhas: string[][]): Bloco => ({ tipo: 'tabela', cabecalho, linhas });

/**
 * Critérios da apuração: o que muda no arquivo e quando cada resposta costuma ser usada
 * (descrição de situações, não recomendação). Chaves = `CRITERIOS` de `src/core/apuracao/criterios.ts`;
 * o teste exige uma entrada para cada critério e para cada valor de resposta.
 */
export const ORIENTACAO_CRITERIOS: Record<IdCriterio, { registros: string; quando: Record<string, string> }> = {
  saldoCredor: {
    registros:
      'registros 1100 (PIS) e 1500 (COFINS) de cada mês e, nos meses seguintes carregados, o crédito de períodos anteriores descontado no M200/M600 e o valor a recolher (M205/M605).',
    quando: {
      encadear: 'Os meses carregados formam uma sequência e a sobra de um mês deve reduzir o que se paga nos seguintes, como no PVA mês a mês.',
      'somente-mes':
        'Cada mês deve ficar isolado: por exemplo, meses seguintes já transmitidos que não serão retificados, ou saldo de crédito controlado fora deste trabalho.',
    },
  },
  ordemUsoCredito: {
    registros: 'M100/M500 (crédito descontado e saldo do mês), 1100/1500 (utilização e saldo de cada período) e M200/M600.',
    quando: {
      'anteriores-primeiro': 'A preocupação é não deixar crédito antigo passar do prazo de cinco anos.',
      'mes-primeiro': 'O arquivo original já fazia assim e a ideia é mudar só o que as edições exigem, ou o saldo antigo está reservado para outro uso.',
      'tributados-primeiro': 'A empresa pretende pedir ressarcimento ou compensar os créditos ligados a receita não tributada ou exportação.',
    },
  },
  receitaBruta0111: {
    registros: 'registro 0111 (receita bruta por tipo) e, por consequência, a divisão dos créditos comuns entre os tipos 1xx, 2xx e 3xx nos M100/M105 e M500/M505.',
    quando: {
      manter: 'O 0111 veio da contabilidade e não deve mudar por reclassificação de documentos, ou as edições não mexeram em receita.',
      'ajustar-pelo-delta': 'As edições reclassificaram receitas (por exemplo, saída tributada que passou a não tributada) e o rateio deve refletir a receita corrigida.',
    },
  },
  preservarRetencaoCredito: {
    registros: 'M100/M500 (saldo do crédito e crédito descontado), M200/M600, valor a recolher (M205/M605) e o saldo levado ao 1100/1500.',
    quando: {
      true: 'O crédito foi guardado de propósito para um pedido de ressarcimento ou compensação (PER/DCOMP) feito ou a fazer.',
      false: 'O crédito guardado no original não tinha esse destino e pode reduzir a contribuição do mês.',
    },
  },
};

/** Aviso padrão das partes feitas só pelo Guia Prático. */
const GUIA =
  'Esta parte do cálculo foi feita conforme o Guia Prático e **ainda não foi conferida contra um arquivo real que a contenha**; o próprio sistema mostra esse aviso na aba Apuração ("Apurado por regra do guia, ainda não conferido contra arquivo real"). Confira o resultado com atenção.';

export const SECOES: Secao[] = [
  // ------------------------------------------------------------------ começo
  {
    id: 'o-que-e',
    titulo: 'O que o sistema é (e o que não é)',
    grupo: 'comeco',
    resumo: 'Edição em lote de vários meses da EFD-Contribuições; o PVA continua validando e transmitindo.',
    blocos: [
      p('Em **Apuração por mês**, abra o detalhamento. Use **Importar Ajustes** abaixo de Débito por tipo para lançar ajustes M110, M510, M220 ou M620. Mapeie o tipo, a alíquota e os campos do ajuste. Mapeie **Período da escrituração** para distribuir as linhas entre os meses abertos da mesma empresa. Sem esse mapeamento, vale o mês do detalhamento. Confira a prévia e importe as linhas aptas. Ajustes idênticos ou sem vínculo único aparecem como pendências. Recalcule para atualizar saldos e valores a recolher.'),
      p('Em **Apuração por mês**, abra o detalhamento. **Débito por tipo** fica abaixo de **Créditos por tipo**. As tabelas somam cada coluna de valor e separam ajustes de redução e de acréscimo. Disponível e Valor Ajustado mostram o valor bruto menos reduções mais acréscimos, antes dos efeitos de diferimento. Descontado e Saldo vêm da apuração gravada. Em Débito por tipo, as três últimas colunas de valores mostram o crédito descontado do próprio mês, o dos meses anteriores e o saldo a recolher, incluindo o efeito de retenções e outras deduções. Os totais vêm do M200 (PIS/Pasep) ou M600 (Cofins). Se houver mais de uma linha no mesmo regime, valores sem distribuição por tipo ficam com um traço e podem ser consultados no total.'),
      p('Abra **Ajustes** na linha correspondente. Use **Incluir ajuste** para lançar, ou **Editar** e **Excluir** nos ajustes manuais sem detalhamento. Ajustes automáticos e originais aparecem para consulta. Para incluir ou editar, selecione o código do ajuste da Tabela 4.3.8 disponível para o período, preencha os demais campos e revise os valores antes de confirmar. Os créditos usam M110 (PIS) e M510 (Cofins). Os débitos usam M220 (PIS) e M620 (Cofins). Recalcule a apuração para atualizar descontos, saldos e valores a recolher. Quando aplicável, confira no PVA o detalhamento complementar do ajuste.'),
      p(
        'O Editor SPED Contribuições faz, em lote e em vários meses de uma vez, a edição que no PVA é feita documento a documento e mês a mês: alterar a tributação de PIS/COFINS, definir campos, excluir e incluir documentos, e recalcular a apuração (bloco M e saldos de crédito do bloco 1).',
      ),
      alerta(
        '**O PVA continua sendo o programa oficial.** O editor gera os arquivos .txt corrigidos; você importa no PVA para validar, assinar e transmitir. As conferências do editor pegam erros comuns, mas a palavra final sobre o arquivo é sempre do PVA.',
        'info',
      ),
      sub('O que ele não faz'),
      lista(
        'Não transmite, não assina e não consulta a Receita.',
        'Não escritura do zero: parte sempre de um arquivo da EFD-Contribuições já gerado.',
        'Guarda os arquivos e edições somente neste navegador (ver [Privacidade](#privacidade)).',
        'Não substitui a revisão do contador: ele mostra o antes e o depois para você decidir.',
      ),
      sub('O caminho de sempre'),
      passos(
        'Carregar os arquivos do período ([Carregar arquivos](#carregar)).',
        'Escolher o tipo de linha, filtrar e selecionar ([As grades](#grades)).',
        'Alterar em lote, sempre olhando a prévia ([Edição em lote](#edicao-lote)).',
        'Salvar como regra para repetir em outros meses ou clientes ([Regras](#regras)).',
        'Recalcular a apuração e ler o antes e o depois ([Apuração](#apuracao)).',
        'Conferir ([Conferência](#conferencia)) e baixar para o PVA ([Baixar e levar ao PVA](#baixar-pva)).',
      ),
      p('O botão **Tour guiado** mostra esse caminho na própria tela (ver [Tour guiado e este manual](#sobre-ajuda)).'),
    ],
  },
  {
    id: 'privacidade',
    titulo: 'Privacidade: o que fica e o que some',
    grupo: 'comeco',
    resumo: 'Nada sai do navegador; arquivos e edições ficam guardados neste navegador até serem removidos.',
    blocos: [
      p(
        'Os arquivos são lidos e guardados no próprio navegador, em um banco de dados local do IndexedDB. Não existe servidor nem upload: nenhum dado do arquivo sai do computador.',
      ),
      alerta('**Os arquivos carregados e suas edições são restaurados quando você voltar a este navegador.** Para apagar os dados salvos, remova os dados do site nas configurações do navegador. Baixe os arquivos corrigidos para manter uma cópia fora do navegador.'),
      sub('O que fica guardado neste navegador'),
      lista(
        'A sessão de trabalho: arquivos carregados, edições, configuração da apuração e regras da sessão. A restauração não mantém o histórico de desfazer.',
        'Preferências de tela: a última aba aberta, o tipo de linha escolhido e as colunas visíveis de cada tipo de linha.',
        'As regras salvas (nome, filtro e ação). Se o filtro de uma regra tiver um número de nota ou um CNPJ digitado por você, ele fica guardado na regra.',
        'Os critérios da apuração de uma empresa (CNPJ e escolhas), só quando você marca "Lembrar estas escolhas para esta empresa" (ver [Critérios da apuração](#apuracao-criterios)).',
        'A marca do tour guiado: só o número da versão do tour que você já viu.',
      ),
      p(
        'Nada mais. A natureza da receita atribuída na aba Apuração vale só enquanto a aba estiver aberta (ver [Natureza da receita](#apuracao-natureza)). Quem usar o mesmo navegador, no mesmo computador, vê as mesmas regras salvas.',
      ),
    ],
  },
  {
    id: 'carregar',
    titulo: 'Carregar arquivos',
    grupo: 'comeco',
    resumo: 'Adicione arquivos, escolha uma empresa e marque os períodos que vai trabalhar; arquivo assinado é aceito.',
    blocos: [
      passos(
        'Na tela inicial, use **Importar arquivos** no painel **Novo arquivo**. No seletor **Empresa**, escolha o CNPJ para ver somente os seus períodos salvos. Os arquivos ficam separados por empresa e período neste navegador.',
        'Na lista, marque uma empresa e os períodos que vai trabalhar. **Filtrar** restringe a lista por **Ano**, **Mês e ano** ou **Mês**. **Selecionar visíveis** e **Desmarcar visíveis** afetam só a lista filtrada. As outras marcações continuam valendo para abrir ou excluir períodos. Use **Limpar** para voltar à lista completa. **Selecionar todos** marca todos os períodos daquela empresa.',
        'Para apagar arquivos da biblioteca e suas edições, marque os meses e use **Excluir períodos selecionados**, ou use **Excluir empresa** para apagar todos os períodos daquele CNPJ. Confira a lista no diálogo e clique em **Confirmar exclusão**. A remoção é local e não pode ser desfeita.',
        'Clique em **Abrir períodos**. Para trocar de cliente, use **Escolher empresa** na barra de cima; as edições são salvas antes de voltar à lista.',
        'Com a empresa aberta, use **Acrescentar arquivos** para incluir mais períodos dela. Um arquivo de outro CNPJ é recusado; volte à lista e abra a outra empresa.',
      ),
      sub('O que é aceito e o que é recusado'),
      lista(
        'Na tela inicial só entram arquivos terminados em .txt; os outros são ignorados.',
        'Arquivo que não é EFD-Contribuições (por exemplo, uma EFD ICMS/IPI) é recusado e aparece em "Arquivos que não puderam ser lidos", com o motivo.',
        'O mesmo CNPJ e período não entra duas vezes: o segundo arquivo é recusado.',
        '**Arquivo assinado** (já transmitido) é aceito: a assinatura digital é descartada e o PVA assina de novo na transmissão.',
        'Versão de leiaute diferente da 006 entra com alerta: confira o resultado no PVA.',
        'Escrituração retificadora, regime cumulativo ou misto e rateio proporcional aparecem como avisos do arquivo na [Conferência](#conferencia), em "Perfil do arquivo".',
      ),
      sub('Quantos meses de uma vez'),
      p(
        'Cada mês ocupa cerca de **9,5 MB de memória**. Doze meses usam uns 115 MB, sem problema. Acima de 24 meses o editor mostra um aviso: o navegador fica lento para filtrar, selecionar e recalcular. **O recomendado é trabalhar um ano por vez.**',
      ),
      p(
        'Os períodos de empresas diferentes ficam separados. Ao abrir mais de um mês, escolha períodos da mesma empresa para que o encadeamento de saldo credor siga essa sequência.',
      ),
    ],
  },

  // ------------------------------------------------------------------ documentos
  {
    id: 'grades',
    titulo: 'As grades da aba Documentos',
    grupo: 'documentos',
    resumo: 'Tipos de linha, colunas, filtros e operadores, busca, seleção em massa, totais, edição na célula e destaques.',
    blocos: [
      p('Em **Notas (C100)**, filtre as notas desejadas e clique em **Atualizar**. A revisão compara o PIS e a Cofins do cabeçalho com a soma dos respectivos valores informados nos itens C170 ou nos registros C175 para NFC-e de modelo 65. Sem filtros, a revisão considera todas as notas da grade. Notas sem o detalhamento correspondente (C170 ou C175) ou com valores inválidos nesses registros ficam fora da atualização. A confirmação grava os novos totais no C100 e a ação pode ser desfeita.'),
      p(
        'A aba **Documentos** mostra numa grade só as linhas de **todos os meses carregados**. A coluna Período diz de que mês é cada linha.',
      ),
      sub('Tipos de linha'),
      p('Os botões no alto escolhem o que a grade mostra; o número entre parênteses é a quantidade de linhas.'),
      tabela(
        ['Botão', 'Cada linha é', 'Registros'],
        ['NFC-e (C175)', 'uma combinação de CFOP, CST e alíquotas de uma NFC-e', 'C175 (com a NFC-e C100, modelo 65)'],
        ['Itens de Nota (C170)', 'um item de nota fiscal', 'C170 (com a nota C100)'],
        ['Notas (C100)', 'uma nota inteira; alterar a tributação de uma nota vale para todos os itens dela', 'C100'],
        ['Fretes (D100)', 'um par PIS/COFINS de um conhecimento de transporte', 'D100 com D101/D105'],
        ['Energia (C500)', 'um par PIS/COFINS de uma conta de energia, água ou gás', 'C500 com C501/C505'],
        ['Outras operações (F100)', 'uma operação sem nota (aluguel, receita financeira etc.)', 'F100'],
        ['Serviços (A100)', 'um item de nota de serviço (ver [Notas de serviço](#servicos))', 'A170 (com a nota A100)'],
        ['Imobilizado: depreciação (F120)', 'um bem com crédito sobre depreciação ou amortização (ver [Imobilizado](#imobilizado))', 'F120'],
        ['Imobilizado: aquisição (F130)', 'um bem com crédito sobre o valor de aquisição', 'F130'],
      ),
      p('Participantes e produtos ficam na aba **Cadastros** (ver [Cadastros](#cadastros)).'),
      p('Trocar o tipo de linha limpa os filtros, a busca e a ordenação.'),
      sub('Colunas e ordenação'),
      lista(
        'O botão **Colunas (x de y)** escolhe as colunas visíveis. Use **Selecionar todas** para exibir todos os campos ou **voltar ao padrão** para restaurar a seleção inicial. A escolha fica guardada para cada tipo de linha e continua valendo com filtros, inclusive na revisão de pendências da apuração e do SPED Fiscal.',
        'Clique no cabeçalho para ordenar: crescente, decrescente e de volta sem ordem.',
        'Arraste a borda direita do cabeçalho para alargar a coluna. Passe o mouse no cabeçalho para ver a descrição do campo.',
      ),
      sub('Filtros e busca'),
      p('Em **Documentos → NFC-e (C175)**, use **Incluir** para selecionar a NFC-e já escriturada no C100, modelo 65, e preencher o C175. Para editar pelo Excel, altere as linhas na folha **NFC-e (C175)** da planilha exportada. Para incluir, preencha **Novos C175**, com CNPJ do estabelecimento, período (AAAA-MM), chave da NFC-e e campos do C175. Preserve a chave como texto e confira a prévia antes de aplicar.'),
      p('Use a **Árvore fiscal** à esquerda para acessar as áreas do editor. Em **Documentos**, os registros são agrupados nos blocos A, C, D e F. Os ramos de **Cadastros** e **Apuração** aparecem ao abrir a respectiva seção. O cabeçalho mostra o nome da subaba ativa em Documentos, Cadastros, Apuração e Ajuda. Em telas estreitas, a navegação fica acima da grade.'),
      p(
        '**+ Filtro** acrescenta uma condição: coluna, operador e valor. As colunas vêm agrupadas (Mês / estabelecimento, Documento, Participante, Linha, PIS / COFINS, Produto). **Todos os filtros valem ao mesmo tempo**: a linha precisa atender a todos. Ao adicionar ou alterar um filtro, ou mudar a busca, as linhas marcadas são desmarcadas antes de atualizar a grade.',
      ),
      tabela(
        ['Operador', 'Como usar'],
        ['igual a / diferente de', 'Em colunas de código (CST, base do crédito, situação) aparece a lista de códigos com a descrição.'],
        ['contém / começa com', 'Só para texto e código; números e datas não têm estes.'],
        ['está na lista', 'Vários valores separados por vírgula: 50, 51, 53.'],
        ['entre', 'Dois limites (inclusive). Datas em DD/MM/AAAA.'],
        ['maior que / menor que', 'Números aceitam 1.234,56.'],
        ['está vazio / não está vazio', 'Não pede valor.'],
      ),
      lista(
        'A **busca livre** ("Buscar em qualquer texto ou código…") procura o texto nas colunas de texto e de código, junto com os filtros.',
        'Ao lado aparece a contagem ("1.234 de 6.921 linhas") e o atalho "limpar filtros".',
        'Filtros e busca continuam lá quando você troca de aba e volta.',
      ),
      sub('Seleção em massa'),
      lista(
        'Clique na **caixa** da linha, ou em qualquer outro ponto dela: marca a linha e soma às que já estavam marcadas. Clicar de novo numa linha marcada tira a marca. Não precisa de tecla nenhuma.',
        'Com o teclado: ande até a caixa da linha (Tab) e aperte a barra de espaço.',
        'Duplo clique numa célula editável abre a edição da célula e não muda a seleção.',
        'Shift + clique (na caixa ou na linha): marca todas as linhas desde a última linha clicada até esta.',
        '**Caixa no cabeçalho**: seleciona tudo o que está filtrado, em todos os meses. É o jeito certo de preparar algo para virar regra (ver [Regras](#regras)).',
        'Com "selecionar tudo", desmarcar uma linha tira só aquela linha; o resto continua marcado, mesmo com centenas de milhares de linhas.',
        'Mudar o filtro, a busca, a ordenação ou o tipo de linha limpa a seleção (as posições deixam de valer), e aplicar uma alteração em lote também. Editar uma célula não limpa.',
      ),
      sub('Totais'),
      p(
        'A linha fixa no rodapé soma as colunas de valor das linhas filtradas, incluindo valor da operação, desconto, bases e valores de PIS e Cofins das NFC-e (C175); a primeira coluna mostra a quantidade de linhas. Com linhas selecionadas, o painel de baixo mostra a base e o valor de PIS e COFINS da seleção (acima de 100 mil linhas selecionadas esses totais não são somados, para não travar a tela).',
      ),
      sub('Editar na célula'),
      lista(
        'Duplo clique numa célula editável abre a edição. **Enter** confirma, **Esc** cancela.',
        'Valor inválido (CST que não existe, número malformado) é recusado com a mensagem em cima da grade; corrija e tecle Enter.',
        'Colunas que vêm do cadastro ou da nota (participante, descrição do produto) não se editam nesta grade.',
        'Cada edição entra no [Desfazer](#desfazer).',
      ),
      sub('O que foi alterado fica marcado'),
      tabela(
        ['Destaque', 'Quer dizer'],
        ['Célula amarela', 'Campo alterado. Passe o mouse: aparece o valor original do arquivo.'],
        ['Célula verde', 'Registro incluído, que não existia no arquivo original.'],
        ['Linha com fundo marcado', 'A linha tem registro editado ou incluído.'],
      ),
      p('Passar o mouse numa célula de código também mostra a descrição do código (por exemplo, o que é o CST 50).'),
    ],
  },
  {
    id: 'edicao-lote',
    titulo: 'Edição em lote',
    grupo: 'documentos',
    resumo: 'Alterar tributação (modos de base), definir campo, excluir e exportar CSV, sempre com prévia antes de aplicar.',
    blocos: [
      p(
        'Com linhas selecionadas aparece, embaixo da grade, o painel com a quantidade, os totais e os botões **Alterar tributação**, **Definir campo**, **Excluir**, **Exportar seleção para CSV** e "limpar seleção". A ação vale para as linhas selecionadas de todos os meses.',
      ),
      sub('Sempre com prévia'),
      passos(
        'Preencha o formulário.',
        'Clique em **Ver prévia**: linhas afetadas, variação de PIS e de COFINS (e da base), o efeito mês a mês e uma amostra das primeiras linhas, antes e depois. Nada foi alterado ainda. Se o editor tiver algo a avisar sobre a ação, o quadro **Atenção antes de aplicar** aparece antes desses números: leia antes de aplicar.',
        'Só então aparece o botão **Aplicar**. Se você mudar o formulário, o Aplicar some até você atualizar a prévia.',
      ),
      sub('Alterar tributação'),
      p('Campo vazio ("não alterar") fica como está. PIS e COFINS são tratados juntos.'),
      tabela(
        ['Campo', 'O que faz'],
        ['CST PIS / CST COFINS', 'Novo CST, da tabela de CST de PIS/COFINS.'],
        ['Alíquota PIS / COFINS (%)', 'Percentual, por exemplo 1,65 e 7,6 (até 4 casas).'],
        ['Base de cálculo', 'Como calcular a nova base (tabela abaixo).'],
        ['Natureza da base do crédito', 'Em fretes, energia, F100, serviços e imobilizado. No item de nota (C170) a base do crédito vem do CFOP, na apuração.'],
        ['Origem do crédito', 'Só em serviços e imobilizado: **0 — operação no mercado interno** ou **1 — operação de importação**.'],
        ['Conta contábil', 'Novo código de conta.'],
        ['Valor de PIS/COFINS', 'Recalcular quando base ou alíquota mudarem (padrão), recalcular sempre (base × alíquota) ou não recalcular.'],
        ['Zerar base, alíquota e valor…', 'Quando o CST escolhido não gera crédito nem débito, zera base, alíquota e valor.'],
      ),
      sub('Modos de base'),
      tabela(
        ['Opção', 'Base de cálculo nova'],
        ['Não alterar a base', 'Fica como está.'],
        ['Valor do item', 'Valor do item (no F100, o valor da operação).'],
        ['Valor do item menos o desconto', 'Item menos o desconto do item. No frete, o desconto do conhecimento, proporcional ao par; energia não tem desconto.'],
        [
          'Valor do item menos desconto e ICMS',
          'Item menos o desconto e menos o ICMS, com o ICMS excluído uma vez só (ver o alerta abaixo). No frete e na energia, o ICMS do documento, proporcional ao par.',
        ],
        ['Zero', 'Base zero.'],
        ['Valor fixo (digitar)', 'O valor que você digitar, igual para todas as linhas.'],
      ),
      alerta(
        '**Cuidado: em alguns ERPs o desconto do item já é o ICMS.** Nesses arquivos o campo de desconto (VL_DESC) vem com o próprio valor do ICMS. Com "menos desconto e ICMS", o editor percebe isso (desconto igual ao ICMS na maioria dos itens) e usa item menos ICMS, para não tirar o ICMS duas vezes; nos itens desse arquivo em que o desconto é diferente do ICMS, tira os dois e avisa para você conferir. Itens cuja base atual já exclui o ICMS não mudam (também com aviso). Leia os avisos da prévia e, na dúvida, acrescente a coluna de ICMS do item pelo botão Colunas e compare com a de Desconto.',
      ),
      sub('Diagnóstico da base antes de tirar o ICMS'),
      p(
        'Ao escolher "Valor do item menos desconto e ICMS" em itens de nota ou notas, aparece no formulário, antes mesmo da prévia, o quadro **Diagnóstico da base antes de tirar o ICMS**, com o total de itens selecionados e quantos têm ICMS:',
      ),
      lista(
        'em quantos itens a base de PIS/COFINS atual **já exclui o ICMS** (a ação não muda esses itens);',
        'em quantos o desconto do item (VL_DESC) é igual ao ICMS, isto é, o ERP grava o ICMS no desconto, e em quantos meses esse padrão foi reconhecido;',
        'em quantos o desconto é **diferente** do ICMS (nesses a ação tira o desconto **e** o ICMS: confira se esse desconto não é, no todo ou em parte, ICMS);',
        'quantos itens teriam a base alterada e a variação total da base.',
      ),
      p('O quadro fica em destaque quando há itens com base que já exclui o ICMS ou com desconto diferente do ICMS. Ele não altera nada: só informa antes da prévia.'),
      p(
        'Outros avisos da prévia: CST de crédito (50 a 66) ou de receita tributada (01/02) definido sem escolher a base, em linhas com base zero, deixa essas linhas sem crédito ou sem débito (escolha também a base, por exemplo Valor do item); natureza da base do crédito preenchida para itens de nota é ignorada (no C170 ela vem do CFOP); linha com valor que não é número é pulada, com aviso.',
      ),
      sub('Definir campo'),
      p('Escolha um campo editável do tipo de linha e o novo valor (campos de código mostram a lista). Vale igual para todas as linhas selecionadas.'),
      sub('Excluir'),
      lista(
        'Itens de Nota (C170): a opção "Excluir também as notas que ficarem sem nenhum item" vem marcada, porque nota sem item é recusada pelo PVA. Desmarque só se você vai incluir itens depois.',
        'Fretes e energia: documento com um só par de PIS/COFINS sai inteiro; com vários pares, sai só o par selecionado.',
        'Notas: a nota sai com todos os itens.',
        'Dá para desfazer, e a [Conferência](#conferencia) tem "restaurar" para cada registro excluído.',
      ),
      sub('Exportar seleção para CSV'),
      p('Baixa as linhas selecionadas, com as colunas visíveis, num CSV para conferir em planilha. Não altera nada.'),
      sub('Depois de aplicar'),
      lista(
        'Aparece "Aplicado em N linha(s)" com o resumo; se houve avisos, eles ficam no quadro **Avisos da alteração aplicada**.',
        'O botão **Salvar como regra** aparece quando a seleção era exatamente o que o filtro mostrava (caixa do cabeçalho, sem desmarcar nada). Com linhas escolhidas à mão, filtre e selecione tudo antes.',
        'A barra de cima passa a mostrar "apuração desatualizada" até você [recalcular](#apuracao).',
      ),
    ],
  },

  {
    id: 'servicos',
    titulo: 'Notas de serviço (A100/A170)',
    grupo: 'documentos',
    resumo: 'Tipo de linha "Serviços (A100)" na aba Documentos: tributação, definir campo, excluir, regras; totais da nota acompanham os itens.',
    blocos: [
      p(
        'O registro A100 é o documento fiscal de serviço (prestado ou contratado), emitido conforme as regras do município, eletrônico ou em papel; cada A100 tem pelo menos um A170 com os itens. Na aba Documentos, no tipo de linha **Serviços (A100)**, cada linha é um item (A170), com os campos da nota, do participante e do produto (0200) ao lado.',
      ),
      sub('O que dá para editar'),
      lista(
        '**Alterar tributação**: PIS e COFINS juntos, inclusive a natureza da base do crédito e a **Origem do crédito** (0 — mercado interno; 1 — importação). Os modos de base usam o desconto do item; serviço não tem ICMS.',
        '**Definir campo**, **Excluir**, prévia, regras em lote e desfazer, como nas outras grades. Excluindo todos os itens de uma nota, a nota sai junto (o Guia exige ao menos um item).',
        'Os totais de PIS e COFINS da nota (bases e valores do A100) acompanham a soma dos itens, mantendo a diferença que já existia no original. Se você editar um desses totais, vale o valor digitado. Valor do documento, desconto, retenções e ISS são dados de entrada e não são recalculados.',
      ),
      sub('O que a Conferência verifica'),
      lista(
        'Serviço prestado não pode ter CST de crédito, e serviço contratado não pode ter CST de receita.',
        'CST de crédito exige a natureza da base do crédito (aviso NAT_BC_CRED_AUSENTE).',
        'Datas: basta a data de emissão ou a de execução do serviço estar no período.',
      ),
      sub('Como entram na apuração'),
      lista(
        'Item de serviço contratado com CST de crédito vira crédito, com a natureza da base do crédito do próprio item; com indicador de origem 1, é crédito de importação.',
        'Item de serviço prestado com CST de receita vira receita (valor do item) na apuração das contribuições.',
        'No ajuste do 0111 (ver [Registro 0111](#apuracao-0111)), o serviço prestado conta como receita do **mercado interno**, inclusive o prestado ao exterior: o A170 não tem CFOP, então o editor não distingue exportação de serviço. Ajuste à mão se for o caso.',
        'Documentos cancelados são ignorados.',
      ),
      sub('O que ainda não dá'),
      lista(
        'Incluir item numa nota de serviço que já está no arquivo (nota nova entra pela [importação](#importar)).',
        'Editar os registros A110, A111 e A120: são preservados como vieram.',
        'Alíquota com mais de 2 casas: o leiaute do A170 tem 2 casas, o que basta para 1,65 e 7,6, mas não para alíquotas como 0,5775.',
      ),
      alerta(GUIA),
    ],
  },
  {
    id: 'imobilizado',
    titulo: 'Bens do ativo imobilizado (F120/F130)',
    grupo: 'documentos',
    resumo: 'Dois tipos de linha (depreciação e aquisição): o que é dado de entrada e o que o sistema recalcula pela regra do Guia.',
    blocos: [
      p('Nas grades F120 e F130, as colunas **Base de cálculo Pis** e **Base de cálculo Cofins** mostram as bases do mês.'),
      tabela(
        ['Tipo de linha', 'Registro', 'O que é', 'Base do crédito'],
        [
          'Imobilizado: depreciação (F120)',
          'F120',
          'Crédito sobre os encargos de depreciação de bens do imobilizado usados na produção ou na prestação de serviços, ou de amortização de edificações e benfeitorias.',
          'Natureza da base 09 (depreciação) ou 11 (amortização).',
        ],
        [
          'Imobilizado: aquisição (F130)',
          'F130',
          'Crédito sobre o valor de aquisição dos bens que a legislação permite creditar dessa forma, em parcelas.',
          'Natureza da base 10.',
        ],
      ),
      p('Ficam no seletor da aba Documentos, depois de Outras operações (F100). São tipos de linha separados porque os campos e as regras são diferentes. Pelo Guia, o mesmo bem não pode estar nos dois.'),
      sub('O que você informa e o que o sistema calcula'),
      tabela(
        ['Registro', 'Dados de entrada (você edita)', 'Calculado pelo sistema'],
        [
          'F120',
          'Encargo de depreciação ou amortização do mês; parcela sem direito a crédito; CST; alíquotas; natureza da base (09 ou 11); origem do crédito.',
          'Base de PIS e de COFINS = encargo − parcela sem crédito. Valor = base × alíquota.',
        ],
        [
          'F130',
          'Valor de aquisição; parcela sem direito a crédito; número de parcelas (IND_NR_PARC); mês e ano de aquisição; CST; alíquotas; natureza da base (10); origem do crédito.',
          'Base total = aquisição − parcela sem crédito. Base do mês = base total ÷ meses do IND_NR_PARC (1 = integral; 2 = 12 meses; 3 = 24; 4 = 48; 5 = 6), arredondada. Valor = base do mês × alíquota.',
        ],
      ),
      lista(
        'Na tela, um quadro azul acima da grade resume essa regra. As colunas calculadas têm cabeçalho azul-claro e a dica "Calculado pelo sistema: …". O mês e ano da aquisição aparecem como MM/AAAA.',
        'Editar um dado de entrada recalcula na hora o que depende dele; dá para desfazer.',
        'Com IND_NR_PARC 9 ("outra periodicidade"), o Guia não diz quantos meses são: a **base do mês é digitada** por você, e o editor avisa.',
        'Em **Alterar tributação**, qualquer modo "Valor do item…" calcula a base pela regra acima. Natureza da base fora da tabela do registro (F120 só 09 ou 11; F130 só 10) não é gravada, e a ação avisa.',
        'Excluir tira o registro direto. F129 e F139 são preservados como vieram.',
      ),
      sub('O que a Conferência verifica'),
      lista(
        'Base fora da regra do Guia em registro editado (aviso IMOBILIZADO_BASE, alerta): por exemplo, base digitada que não bate com encargo ou aquisição menos a parcela sem crédito.',
        'CST de crédito sem natureza da base do crédito (NAT_BC_CRED_AUSENTE, erro) e CST de receita em bem do imobilizado (erro).',
        'Valor diferente de base × alíquota e CST de crédito com base zero, como nos outros registros.',
      ),
      sub('Como entram na apuração'),
      lista(
        'Registro F120 ou F130 com CST de crédito vira crédito, com a natureza da base do próprio registro; com indicador de origem 1, é crédito de importação.',
        'Crédito sem natureza da base do crédito impede o recálculo do mês (ver [recusa](#apuracao-recusa)).',
      ),
      alerta(GUIA),
    ],
  },
  {
    id: 'cadastros',
    titulo: 'Cadastros de participantes (0150) e produtos (0200)',
    grupo: 'documentos',
    resumo: 'Aba Cadastros, com Plano de Contas (0500), "Participantes (0150)" e "Produtos e serviços (0200)": campos editáveis, código fixo, cadastro em uso não sai.',
    blocos: [
      p('Em **Cadastros → Composição Receita (0900)**, escolha a escrituração e use **Editar valores**. Informe a receita total e as demais receitas dos blocos A, C, D, F, I e 1. A receita bruta é a diferença. A revisão mostra as mudanças antes de gravar o 0900. Use **Atualizar** para revisar o valor atual, o proposto e a diferença na escrituração selecionada. A confirmação atualiza somente o 0900. Os blocos com dúvida ficam preservados e os totais combinam os valores mantidos e os recalculados. Após o recálculo da apuração, o editor atualiza o 0900 existente quando identifica as fontes com segurança. Se a origem ou a classificação estiver incerta, o registro fica como estava e aparece um aviso para revisão.'),
      p('Em **Cadastros → Dados Contabilista (0100)**, escolha a escrituração e edite identificação, endereço e contato do contabilista. Nome, CPF e CRC são obrigatórios no leiaute. **Revisar alterações** compara os valores anteriores e novos. Após confirmar, os dados constam no Registro 0100 do TXT gerado. A gravação pode ser desfeita. A tela sinaliza quando a escrituração não contém um Registro 0100.'),
      p('Em **Cadastros → Dados da Empresa (0000)**, escolha a escrituração e edite os dados de identificação, período e classificação. **Natureza da pessoa jurídica** e **Indicador de atividade** são seletores com os códigos do leiaute. Use **Revisar alterações** para comparar os valores e **Confirmar gravação** para aplicar ao Registro 0000 do TXT gerado. A gravação pode ser desfeita.'),
      p('Na árvore fiscal, **Cadastros** aparece antes de **Documentos**.'),
      p('Em **Unidades Medida (0190)**, use **Análise Unidades** para localizar códigos usados nos documentos ou como unidade de inventário no 0200 sem cadastro no período e estabelecimento. Ao abrir a análise, o editor copia automaticamente a unidade da origem mais antiga disponível quando os cadastros forem equivalentes. Se as descrições divergirem, escolha a origem e confirme a cópia das unidades marcadas. Os códigos sem origem disponível ficam na lista.'),
      p('Em **Participantes (0150)**, use **Análise Participantes** para localizar códigos usados sem cadastro no período e estabelecimento. Ao abrir a análise, o editor copia automaticamente da origem mais antiga quando os dados de todos os cadastros encontrados forem equivalentes. Confira os cadastros divergentes, escolha a origem e confirme a cópia dos participantes marcados. Cadastros sem origem ficam na lista.'),
      p('Em **Produtos e serviços (0200)**, use **Análise Itens** para encontrar códigos usados nos documentos sem cadastro no período e estabelecimento. Ao abrir a análise, o editor copia automaticamente da origem mais antiga disponível quando os cadastros forem equivalentes. Nos casos divergentes, escolha a origem, marque os itens e confirme a cópia. Se faltar a unidade de inventário no destino, ela pode ser copiada do 0190 da origem junto com o item. Os cadastros sem origem ficam indicados para conferência.'),
      p('Em **Plano de Contas (0500)**, clique em **Análise Contas** para procurar códigos informados nos documentos dos períodos abertos. O Editor copia contas encontradas na mesma empresa, inclusive de períodos salvos e fechados, para o estabelecimento em que faltam. Um 0500 sem CNPJ específico vale para toda a escrituração. O **relatório Excel** lista as pendências com período, estabelecimento, código, registros e motivo. Use **Desfazer** para reverter as inclusões.'),
      p('Ao corrigir uma pendência de produto ou serviço (0200) na prévia de importação, preencha os mesmos campos da tela **Incluir**. Na correção de unidade (0190), preencha **Descrição** na mesma janela compacta da inclusão. O código indicado na pendência fica fixo. No 0200, selecione a unidade de inventário. Na correção de conta contábil (0500), preencha os mesmos campos da tela de inclusão de uma conta. Use **Salvar e reavaliar** para verificar novamente toda a planilha, inclusive as outras páginas. Se o participante estiver em branco em várias linhas que têm a mesma chave de acesso, a correção vale para essas linhas no mesmo estabelecimento e período. A prévia mantém o filtro e a página atual quando ela ainda existe. A prévia mostra quantas linhas ficaram sem pendências após a correção. Ao escolher **Ignorar** para vínculos de cadastro que podem ser ignorados, **Aplicar linhas aptas** fica disponível também para concluir a revisão de linhas que já tinham os mesmos dados.'),
      p('Em **Produtos e serviços (0200)**, use **Importar planilha própria** com uma linha por item. Mapeie CNPJ do estabelecimento, período e código do item. Para incluir, informe também descrição e tipo. A unidade de inventário, quando informada, deve constar no 0190 do mesmo estabelecimento e período. Campos vazios preservam os dados existentes. A alíquota de ICMS preenchida atualiza o 0200. Para código repetido no mesmo estabelecimento e período, prevalece a primeira ocorrência válida. Confira o resultado na prévia e em **Baixar relatório Excel**.'),
      p('Em **Participantes (0150)**, **Importar planilha própria** permite mapear uma linha por participante em um Excel próprio. O CNPJ do estabelecimento, o período e o código do participante identificam o cadastro. Para incluir, informe também o nome e o código do país. Campos vazios preservam os dados nas alterações. Se o código se repetir no mesmo estabelecimento e período, a primeira ocorrência válida prevalece. Confira as duplicidades e demais pendências na prévia e use **Baixar relatório Excel** após confirmar.'),
      p('Ao incluir um participante (0150), selecione o estabelecimento e o período e preencha os grupos **Identificação** e **Endereço**. Em **Identificação**, escolha o **País** pelo nome e código do Banco Central. Em **Endereço**, busque o **Município (IBGE)** por nome, UF ou código e selecione o resultado. Para participante do exterior, deixe o município em branco.'),
      p('Em **Unidades Medida (0190)**, use **Incluir** para informar código e descrição por estabelecimento e período. O seletor mostra o mês e o CNPJ do estabelecimento. **Exportar Excel** baixa todas as colunas. Na planilha, edite a descrição das linhas existentes ou preencha **Novos cadastros** com o CNPJ do estabelecimento, o período, UNID e DESCR. Use **Importar planilha própria** para mapear as colunas de outro formato. Para código repetido no mesmo estabelecimento e período, prevalece a primeira ocorrência válida. Confira a prévia e baixe o relatório Excel após confirmar.'),
      p('Em **Unidades Medida (0190)**, **Importar do SPED Fiscal** aceita vários TXT, confere os períodos e estabelecimentos em aberto e ignora códigos de unidade já cadastrados no mesmo destino. A prévia mostra as recusas com o motivo. Use **Baixar relatório Excel** para conferir o resultado.'),
      p('Em **Plano de Contas (0500)**, **Importar planilha própria** usa o CNPJ de um estabelecimento e o período para localizar a escrituração. Dentro dela, a combinação de código da conta, data de inclusão ou alteração e código referencial identifica a linha. Repita essa combinação para atualizar uma conta. Se a combinação se repetir na mesma planilha e escrituração, prevalece a primeira ocorrência válida. Deixe o referencial vazio para identificar uma conta sem referencial. Os demais campos vazios preservam os dados existentes. Confira a prévia e use **Baixar relatório Excel** após confirmar.'),
      p('Em **Plano de Contas (0500)**, use **Incluir** para cadastrar uma conta na escrituração do período selecionado. **Exportar Excel** inclui todas as colunas. Para editar, use a folha de dados exportada. Para incluir, preencha **Novos cadastros** com o CNPJ de um estabelecimento da escrituração, o período e os campos do 0500.'),
      p('Em **Plano de Contas (0500)**, **Importar do SPED Fiscal** traz contas dos TXT compatíveis com as escriturações abertas. A prévia ignora contas com o mesmo código e data já escriturados. Conta referencial e CNPJ específico podem ser preenchidos no editor. Após confirmar, use **Baixar relatório Excel** para conferir inclusões e recusas.'),
      p('Em **Cadastros**, use **Importar do SPED Fiscal** para trazer participantes (0150) e itens (0200) do TXT do mesmo estabelecimento e período. Códigos existentes são ignorados. Se faltar uma unidade de inventário, o editor também traz o 0190 correspondente do TXT. A coluna **Origem** identifica como o registro entrou e o botão **Baixar relatório Excel** lista os cadastros incluídos.'),
      p(
        'O 0150 traz os participantes (fornecedores e clientes) e o 0200 os produtos e serviços usados nos documentos, sob o 0140 de cada estabelecimento. Na aba **Cadastros**, os tipos de linha **Participantes (0150)** e **Produtos e serviços (0200)** mostram esses cadastros de todos os meses, com filtro, ordenação e CSV; no produto, uma coluna diz quantos registros 0205, 0206 e 0208 ele tem. **Exportar Excel** baixa todas as linhas filtradas do tipo atual, com todas as colunas do tipo, inclusive as ocultas na tela.',
      ),
      sub('O que dá para editar'),
      lista(
        'A grade é a mesma das outras abas (filtro, busca, colunas, duplo clique para editar, rodapé com a contagem). Os campos do cadastro são editados com a validação do leiaute; CNPJ ou CPF com dígito verificador inválido é recusado na faixa "Valor recusado: …".',
        '**O código (Cód. participante / Cód. item) não abre para edição nesta versão**: ele é usado nos documentos.',
        'Mudar a unidade de inventário do produto cria o cadastro da unidade (0190), se faltar.',
        '**Cadastro em uso não pode ser excluído**: a prévia mostra, em "Atenção antes de aplicar", que ele está em uso nos documentos e não será excluído (numa regra em lote, vira aviso). Cadastro que deixa de ser usado sai sozinho no recálculo.',
        'Com linhas selecionadas, o painel oferece só **Definir campo**, **Excluir**, **Exportar seleção para CSV** e "limpar seleção": cadastro não tem "Alterar tributação" nem totais de PIS/COFINS, e a prévia mostra só as linhas afetadas e a amostra antes/depois. A aba não tem "Importar documentos".',
        'A edição campo a campo aparece em "O que mudou" na [Conferência](#conferencia); inclusões e exclusões de cadastro são automáticas.',
      ),
      p(
        'Fora isso, a cada alteração nos documentos o editor continua acertando sozinho os cadastros (0150, 0190, 0200, 0400 e 0500), para que todo código usado tenha cadastro.',
      ),
      sub('O que ainda não dá'),
      lista(
        'Criar um cadastro novo pela grade: hoje ele nasce pela [importação](#importar) de documentos.',
        'Trocar o código de um cadastro.',
        'Editar os registros ligados ao produto (0205, 0206 e 0208): são preservados como vieram.',
      ),
    ],
  },

  // ------------------------------------------------------------------ regras
  {
    id: 'regras',
    titulo: 'Regras',
    grupo: 'regras',
    resumo: 'Filtro + ação com nome, aplicados em todos os meses; prévia por mês; exportar e importar em JSON.',
    blocos: [
      p(
        'Uma regra é um nome, um tipo de linha, um filtro (com a busca, se houver) e uma ou mais ações. Ela vale para **todos os meses carregados de uma vez**: é o que o PVA não faz. A regra guarda o **filtro**, não as linhas: aplicada em outro mês ou em outro cliente, pega as linhas que atendem ao filtro lá.',
      ),
      sub('Criar'),
      lista(
        'Pela aba Documentos: aplique a ação com a seleção inteira do filtro e clique em **Salvar como regra**. A aba Regras abre com o filtro e a ação preenchidos; dê um nome e clique em **Salvar regra**.',
        'Pela aba Regras: **Nova regra**. No editor: nome, tipo de linha (os 10 tipos, inclusive serviços, imobilizado e cadastros; trocar limpa filtro e ações; para participante e produto a regra começa com Definir campo, sem Alterar tributação), observação, "Em quais linhas" (o mesmo construtor de filtros da grade) e "O que fazer" (+ Alterar tributação, + Definir campo, + Excluir).',
        'O botão **Prévia** do editor mostra o efeito antes de salvar.',
      ),
      sub('Prévia e aplicação'),
      lista(
        '**Prévia e aplicar**, na linha da regra: mostra o efeito por mês e a amostra antes/depois. O botão **Aplicar em todos os meses** fica na prévia.',
        '**Aplicar todas as ativas (N)**: aplica direto, sem prévia, todas as regras marcadas como ativas, na ordem da lista, e mostra o resultado de cada uma. Use quando você já conhece as regras.',
        'Cada aplicação entra no [Desfazer](#desfazer).',
      ),
      sub('Organizar'),
      lista('Ativa: liga ou desliga a regra no "Aplicar todas as ativas".', 'Editar, Duplicar (cria uma cópia) e Excluir.'),
      sub('Exportar e importar'),
      lista(
        '**Exportar regras** baixa `regras-sped-contribuicoes.json`, para levar a outro computador, a um colega ou a outro cliente.',
        '**Importar regras** lê esse JSON. Uma regra que já está na lista entra como cópia, com "(importada)" no nome.',
        'As regras ficam guardadas neste navegador (ver [Privacidade](#privacidade)).',
      ),
    ],
  },
  {
    id: 'importar',
    titulo: 'Importar documentos',
    grupo: 'regras',
    resumo: 'Pacote JSON ou XML de NF-e; XML de entrada entra com tributação pendente (CST 98); a skill converte planilha, XML e PDF.',
    conferirAoIntegrar: 'A skill (SKILL.md, formato.md, validar_pacote.py) ainda não gera os tipos serviço e imobilizado do pacote; quando gerar, tire a frase "A skill ainda não gera..." e confira o trecho.',
    blocos: [
      sub('Editar e incluir pelo Excel'),
      p('Em **Documentos**, use **Incluir** para escolher entre **Nota fiscal com itens** (nota de mercadorias) e **Itens em nota existente**. Escolha o período e o estabelecimento. Use **Participante: Selecionar** para abrir a lista de participantes das escriturações abertas. Pesquise por código, nome, CPF ou CNPJ. Se o participante estiver cadastrado em outro estabelecimento ou mês, o formulário permite revisar a cópia para a nota atual. Use **Criar novo cadastro** na mesma subtela para cadastrar um participante. Revise e confirme para gravar os registros juntos. Use **Desfazer** para reverter a inclusão.'),
      p('Na inclusão manual de itens de nota, serviços e outras operações (F100), selecione separadamente o CST de PIS e de Cofins pelo código e pela descrição das tabelas 4.3.3 e 4.3.4 da EFD-Contribuições. Em janelas estreitas, os campos passam para menos colunas e a lista do seletor continua disponível ao abrir.'),
      p('Na inclusão manual, preencher a base e a alíquota calcula o valor de PIS ou Cofins com duas casas decimais. O valor pode ser editado. Se a base ou a alíquota mudar, o editor refaz o cálculo.'),
      p('Em **Imobilizado — depreciação (F120)**, **Incluir** abre o formulário do encargo do mês. Em **Imobilizado — aquisição (F130)**, informe a aquisição e a periodicidade. Digite o mês da aquisição como MMAAAA, sem separadores (por exemplo, 012025). Nos dois formulários, as bases mensais e os valores de PIS e Cofins aparecem à medida que você preenche os dados. O F130 também mostra a base total do crédito. Quando escolher outra periodicidade, informe também a base do mês. Em ambas as telas, a revisão mostra a base e os valores de PIS e Cofins calculados.'),
      p('Em **Outras operações (F100)**, escolha o **Tipo de operação** no próprio formulário, em uma lista com código e descrição. Abra as subtelas pelos campos de participante, código do item e conta contábil. Ao incluir uma aquisição, custo ou despesa com crédito, selecione a **Natureza da base de crédito** pelo código e pela descrição da Tabela 4.3.7.'),
      p('No formulário **Nota fiscal com itens**, escolha a **Situação** pelo código e descrição da Tabela 4.1.2. O padrão é 00 (documento regular). Ao escolher os códigos 02 a 05, o formulário exibe os campos de identificação e inclui somente o registro C100.'),
      p('Em **Indicador de pagamento** e **Indicador de frete**, escolha pelo código e descrição do C100. Os padrões são pagamento a prazo (1) e sem ocorrência de transporte (9). Esses campos aparecem nas notas com itens.'),
      p('Em cada item da nota, use **Produto ou serviço: Selecionar** para abrir o cadastro 0200 das escriturações abertas. Pesquise por código, descrição ou NCM, selecione um produto ou use **Criar novo cadastro**. Um cadastro de outro mês ou estabelecimento pode ser copiado para o destino. No formulário de produto, escolha o **Tipo de item** (como revenda, embalagem ou serviços) e selecione ou crie a unidade de inventário.'),
      p('Use **Unidade de medida: Selecionar** no item ou **Unidade de inventário: Selecionar** no produto para abrir a lista de unidades das escriturações abertas. Busque por código ou descrição. Para cadastrar uma unidade (0190), use **Criar nova unidade** e preencha o código e a descrição. A unidade é gravada ao confirmar a inclusão.'),
      p('Ao incluir um item de nota, escolha o código e a descrição na lista **CFOP** do formulário. A natureza de crédito configurada aparece após a escolha, quando aplicável. A natureza da operação é escolhida separadamente, no cadastro 0400.'),
      p('No item, os campos **Produto ou serviço**, **Unidade de medida**, **Natureza da operação** e **Conta contábil** abrem as listas dos respectivos cadastros. Em **Natureza da operação** e **Conta contábil**, busque por código ou descrição. Use **Criar nova natureza** para cadastrar o 0400 ou **Criar nova conta** para cadastrar o 0500. O cadastro é gravado junto com a inclusão do item.'),
      p('Na grade **Outras operações (F100)**, clique em **Incluir** para abrir o formulário do F100. Use as subtelas de **Tipo de operação**, **Participante** e **Código do item** para selecionar os dados. Preencha a data, o valor e a tributação de PIS e Cofins. A natureza da base e a origem do crédito aparecem nas operações com crédito. Revise e confirme para gravar.'),
      p('Na inclusão de nota fiscal (C100), os controles de operação, emissão, participante e situação ficam separados. Em telas estreitas, passam para as linhas seguintes.'),
      p('Na grade **Serviços (A100)**, **Incluir** abre o formulário da nota (A100) e dos itens (A170). Tipo de operação, emitente, situação, pagamento, natureza da base de cálculo e origem do crédito usam listas com código e descrição, como o CST. Participante, código do item e conta contábil abrem suas subtelas de cadastro. A nota cancelada é incluída sem itens. As bases e os valores de PIS e Cofins da nota são somados a partir dos itens.'),
      p('Em **Cadastros**, selecione Participantes ou Produtos e serviços e clique em **Incluir**. Para um produto, escolha a unidade de inventário ou cadastre uma nova no formulário.'),
      p('Na importação do C170 por **Importar planilha própria** ou **Importar do SPED Fiscal**, bases em quantidade e alíquotas por unidade de PIS e Cofins informadas como zero são gravadas em branco. Na planilha própria, uma célula vazia mantém o valor existente e um zero nessas quatro colunas limpa o campo.'),
      p('Em **Itens de Nota (C170)** ou **Notas (C100)**, use **Importar do SPED Fiscal** e selecione um ou mais TXT da EFD ICMS/IPI. Em todas as telas com esse botão, a prévia confere o período e o estabelecimento de cada arquivo contra as escriturações abertas. Arquivos sem correspondência ficam de fora com um aviso. Os compatíveis podem ser confirmados juntos, com conferência de duplicatas também entre os arquivos selecionados. A prévia separa notas aptas, duplicadas e com identificação ou dados do documento insuficientes. Uma nota já lançada é ignorada junto com seus itens.'),
      p('A importação verifica o código do participante (0150) e do item (0200, quando houver) no mesmo estabelecimento e período. O editor copia do TXT os cadastros que faltam e reutiliza os já existentes. Após a importação, clique em **Baixar relatório Excel** junto ao arquivo desejado. A aba **Não incluídos** do Excel mostra a linha, o registro e o motivo de cada recusa. Duplicatas ficam na contagem da prévia. As linhas com PIS ou Cofins pendentes ficam vermelhas até o preenchimento. Em entradas do SPED Fiscal, CST 98 com base, alíquota e valor preenchidos com zero fica sem pendência e sem crédito para a contribuição correspondente.'),
      p('Em **Energia (C500)**, **Importar do SPED Fiscal** traz contas de entrada (C500), conferindo duplicidade pela chave ou pelos dados da conta e do fornecedor. A grade mostra a origem. Preencha PIS (C501) e Cofins (C505) para liberar o recálculo. O Excel lista as contas incluídas e os complementos pendentes.'),
      p('Na grade **Fretes (D100)**, **Importar do SPED Fiscal** traz CT-e e CT-e OS contratados (D100), conferindo duplicidade pela chave. O D190 do TXT não fornece os campos de crédito do D101 e D105. As linhas de PIS e Cofins ficam disponíveis para preencher na grade, e o recálculo aguarda a classificação. O Excel lista os fretes incluídos e as pendências.'),
      p('O PIS ou a Cofins incompletos podem ser importados com os campos em branco. Complete os dados tributários antes de recalcular. Ao confirmar, o Excel lista as notas C100 e os itens C170 incluídos e suas pendências. A coluna **Origem** indica o fluxo que incluiu o registro.'),
      p('Na planilha própria, valores com separadores de milhar e decimal nos formatos brasileiro e americano são equivalentes. Por exemplo, 1.116,54 e 1,116.54 são importados como 1116,54.'),
      p('Em **Itens de Nota (C170)**, use **Importar planilha própria** com uma linha por item. Na barra logo acima da tabela, clique em **Mapear automaticamente**, depois do botão **Excluir**, para preencher as correspondências encontradas nos cabeçalhos. O editor reconhece variações do nome técnico, como c_mod e c_cod_mod para COD_MOD e i_num_item para NUM_ITEM do C170, quando a correspondência é única. Os vínculos já escolhidos são preservados. Confira e ajuste o mapeamento, inclusive os campos que ficaram sem vínculo. Informe CNPJ do estabelecimento, período em AAAA-MM ou DD/MM/AAAA e NUM_ITEM. Na data completa, o editor usa apenas o mês e o ano. Se houver CNPJ de outra raiz na coluna do estabelecimento, o editor rejeita a planilha inteira. Identifique a nota pela chave de acesso de 44 dígitos em texto ou, se ela não tiver chave, por operação, emissão, modelo, série, número e código de participante. A série só pode ficar vazia se a nota não tiver série.'),
      p('Em **Importar planilha própria**, clique em **Salvar** no rodapé, informe um nome e confirme. Você pode guardar os vínculos sem importar o arquivo. Em outra planilha, use **Escolher mapeamentos salvos**. O editor recupera as colunas pelo título, mesmo em outra ordem, e avisa quando algum vínculo não puder ser recuperado. Selecione um mapeamento e use **Editar** para ajustar os vínculos. Use **Salvar** para confirmar as mudanças ou editar o nome. **Excluir** pede confirmação e remove o mapeamento nomeado. A opção de lembrar os vínculos pelo formato da planilha continua disponível. Os mapeamentos ficam neste navegador.'),
      p('Na planilha própria de C100 e C170, o Editor identifica automaticamente se cada linha propõe inclusão ou alteração. Confira o resultado na prévia.'),
      p('Na importação de planilha própria, notas canceladas (02 e 03), denegadas (04) ou com numeração inutilizada (05) têm um único C100, sem registros filhos. Para 02, 03 ou 05, uma nota existente pode ser convertida após confirmação na prévia. A conversão remove os filhos e limpa os campos não permitidos. Os dados de itens da planilha são descartados. A numeração inutilizada fica sem chave de acesso. Uma nota com situações conflitantes na planilha fica pendente.'),
      p('Na prévia de **Importar planilha própria**, confira alterações, inclusões e pendências e ajuste a ação de uma linha quando necessário. Campos vazios conservam os dados existentes. As linhas de uma mesma nota precisam concordar nos dados do C100. A prévia e a gravação completam com zeros à esquerda o COD_SIT do C100 para dois dígitos e o CST ICMS do C170 para três dígitos. As datas são apresentadas em DD/MM/AAAA. O editor usa a data real do Excel. Para datas escritas como texto em DD/MM/AA, interpreta 1/3/23 como 01/03/2023. A importação ignora dois-pontos no início dos valores e adapta a formatação de datas, chaves e identificadores. Para participante e produto, o código exato tem prioridade. Sem correspondência exata, a remoção de separadores pode identificar um único cadastro. Em **Ação a realizar**, **Corrigir** mantém o item fora da importação até a pendência ser resolvida. **Ignorar** permite importar o item com cadastro ausente, inclusive quando COD_ITEM estiver vazio no C170 ou A170. O item fica vermelho até que o código seja informado e cadastrado no estabelecimento e período. Os demais dados obrigatórios devem estar preenchidos. **Ignorar todas** e **Corrigir todos** valem para todas as páginas. Para participante (0150), produto ou serviço (0200), unidade (0190) e conta (0500), use **Correção** com **Corrigir** selecionado. Ao salvar o cadastro, o editor reavalia as linhas afetadas no destino. Os demais campos obrigatórios e conflitos de identificação continuam bloqueando a importação. A importação fica disponível em Desfazer como uma ação.'),
      p('Em **Serviços (A100)**, **Importar planilha própria** mapeia a nota A100 e o item A170 na mesma linha da folha **Principal**. Use **Campos da nota (A100)** e **Campos do item (A170)** para chegar aos campos correspondentes. Para vários itens, repita os dados da nota e informe um sequencial distinto em cada linha. Use uma linha sem itens para nota cancelada. Informe estabelecimento, período e chave ou código da NFS-e em texto. Sem chave, informe operação, emissão, número e, quando houver, série, subsérie e participante. O sequencial identifica o item na nota. Campos vazios ou sem vínculo são preservados nas alterações. Confira pendências e grave apenas as linhas aptas.'),
      p('Na folha **Principal**, use **Complementos (A110, A111, A120)** para mapear os campos na mesma linha do A100. Informe cada complemento uma vez por nota, mesmo que ela tenha vários itens. Para complementos em folhas separadas, use **Tipo de folha** e repita a identificação da nota. Para A110, informe o código de informação já cadastrado no 0450. Para A111, informe um par de número e origem para cada processo com referência no 1010 ou 1020. Use **Mostrar campos de outro processo** para exibir mais pares na folha Principal. No A120, informe a posição do registro entre os A120 da nota, começando em 1. Para novas linhas A120, use os próximos números em ordem crescente. Um item de serviço importado com origem do crédito 1 exige A120.'),
      p('Em **NFC-e (C175)**, use **Análise de duplicidades** para comparar os C175 de mesmo valor de operação de uma mesma nota nos períodos abertos, por chave e estabelecimento. Filtre por período ou CNPJ, confira origem, combinação fiscal e valores, e marque apenas os registros indevidos. Use **Selecionar por origem** para marcar registros de uma origem, como Arquivo Excel, em todas as páginas do filtro. Grupos que ficariam sem registro são preservados na seleção em lote. **Revisar exclusão** mostra os selecionados e **Confirmar exclusão** exclui os C175 marcados, mantendo pelo menos um detalhamento por grupo de mesmo valor e por nota. A ação pode ser desfeita.'),
      p('Em **NFC-e (C175)**, escolha o leiaute **Somente C175** ou **C100 + C175 na mesma linha**. No leiaute completo, mapeie o cabeçalho e o detalhamento na mesma folha. O Editor agrupa as linhas pela chave da NFC-e, pelo estabelecimento e pelo período, e inclui ou atualiza um único C100 por grupo. Dados de cabeçalho conflitantes deixam a NFC-e pendente. Confira a prévia e confirme as inclusões e alterações.'),
      p('Para exclusões em lote, em **NFC-e (C175)** abra **Importar planilha própria** e escolha **Excluir C175 em lote**. Mapeie CNPJ, período, chave da NFC-e, CFOP, CST e alíquotas de PIS e Cofins e valor da operação do registro atual. Alíquotas vazias em colunas mapeadas equivalem a zero. Se necessário, mapeie outros campos para distinguir combinações iguais. A prévia recusa registros ambíguos, não encontrados ou repetidos na planilha. Revise os detalhamentos, marque a confirmação e clique em **Confirmar exclusão**. Somente os C175 aptos são excluídos, mantendo o C100. O relatório Excel lista as exclusões e as pendências. A operação pode ser desfeita.'),
      p('Nos dois leiautes de NFC-e, linhas com os mesmos CFOP, CST e alíquotas de PIS e Cofins na mesma nota somam valores, bases, quantidades e descontos em um único C175. A prévia mostra as linhas do grupo e seus totais e pede confirmação para gravá-los. Se já existir um C175 com a mesma combinação, os totais enviados substituem os campos correspondentes. Quando a combinação fiscal muda, um único registro existente e um único grupo da planilha ainda sem correspondência na mesma NFC-e são vinculados para alteração, com confirmação na prévia. Havendo vários candidatos, a importação aponta pendência para evitar duplicidades. Contas ou informações complementares divergentes deixam o grupo pendente.'),
      p('No leiaute **Somente C175**, use uma linha por detalhamento. Informe CNPJ do estabelecimento, período e chave de acesso como texto para localizar o C100 já escriturado (modelo 65). A combinação de CFOP, CST e alíquotas de PIS/Pasep e Cofins identifica o C175, inclusive quando as alíquotas são por unidade. Para alterar um grupo, repita sua combinação na planilha e preencha os campos que deseja atualizar. Campos vazios preservam os valores existentes. Confira a prévia e, ao concluir, use **Baixar relatório Excel**.'),
      p('Em **Energia (C500)**, use uma linha por documento. Informe o estabelecimento e o período em todas as folhas. Identifique o documento pela chave de acesso como texto, ou por participante, modelo, série, subsérie e número. O Editor ignora um apóstrofo no início da chave de acesso. Na folha **Principal**, mapeie C501 (PIS/Pasep) e C505 (Cofins) na mesma linha do C500. O valor dos itens (VL_ITEM) dos dois registros é arredondado para duas casas decimais. Se os complementos estiverem em folhas separadas, use **Tipo de folha** e mantenha a mesma ordem para os pares novos. Use o CST ou a posição do complemento no documento para identificar uma linha. Para documentos do SPED Fiscal, a planilha preenche C501 e C505 vazios já existentes. Na reimportação, a prévia indica pares totalmente vazios redundantes quando os demais complementos estiverem preenchidos. Se o CST for repetido, clique em **Mostrar posição dos complementos** e mapeie a posição. Os campos que já estão mapeados ficam visíveis. Campos vazios preservam os valores existentes. Na mesma linha do C500, mapeie um par de colunas de número e origem para cada processo C509. Use **Mostrar campos de outro processo** para exibir mais pares. Também é possível usar a folha opcional C509. O processo deve constar no 1010 ou 1020. Ao concluir, use **Baixar relatório Excel**.'),
      p('Em **Fretes (D100)**, use uma linha por frete na folha principal. Informe estabelecimento, período e a chave do CT-e como texto. Quando o documento puder ser escriturado sem chave, identifique-o por emitente, modelo, série, subsérie, número e participante na emissão por terceiros. Na importação, o valor total do documento (VL_DOC) e o valor dos itens (VL_ITEM) do D101 e do D105 são arredondados para duas casas decimais. Campos vazios ou sem mapeamento preservam os valores existentes.'),
      p('Na folha **Principal**, mapeie **D101** (PIS/Pasep) e **D105** (Cofins) na mesma linha do D100. Se os complementos estiverem em folhas separadas, use **Tipo de folha** e repita a identificação do D100 nessas folhas. Na mesma linha do D100, mapeie um par de colunas de número e origem para cada processo **D111**. Use **Mostrar campos de outro processo** para exibir mais pares. Também é possível usar uma folha separada. D101 e D105 são identificados pelo indicador da natureza do frete. Ao importar tributos de um D100 vindo do SPED Fiscal, o editor preenche os complementos vazios existentes. Caso restem complementos fiscais totalmente vazios de importações anteriores e os pares preenchidos estejam completos, a prévia indica a remoção dos vazios redundantes. Para um frete novo regular, informe os dois complementos por natureza. A ordem das linhas nas folhas pode ser diferente. Naturezas sem par ou ambíguas geram pendência. Em D111, informe o número e a origem do processo referenciado no 1010 ou 1020. Confira a prévia e o relatório Excel após importar.'),
      p('Em **Outras operações (F100)**, use uma linha por operação. Para alterar, mapeie **Identificador do editor** a partir de um Excel exportado na mesma sessão. Um identificador vazio ou sem correspondência no estabelecimento e período propõe um F100 novo, se os dados estiverem aptos. Confirme as inclusões na prévia. Mapeie número e origem do processo F111 na mesma linha do F100. Para vários processos, mapeie um par de colunas para cada um. O processo deve constar no 1010 ou 1020 correspondente. Pares incompletos e destinos fora da escrituração aberta geram pendência. **Ignorar todas** se aplica aos vínculos de cadastro que podem ser ignorados. Nas alterações, campos vazios preservam os dados existentes.'),
      p('Em **Imobilizado: aquisição (F130)**, use uma linha por lançamento. Um **Identificador do editor** localizado no estabelecimento e período propõe alteração. Vazio ou sem correspondência, propõe inclusão mediante confirmação na prévia. Mapeie o número e a origem de cada processo F139 na mesma linha do F130. O processo deve constar no 1010 ou 1020. O mês da aquisição aceita MMAAAA ou MM/AAAA. Em inclusões, a prévia pode calcular a base total e os créditos a partir do valor de aquisição, da parcela sem crédito, da periodicidade e das alíquotas. Para outra periodicidade, informe a base mensal. Em alterações, campos vazios preservam os valores existentes e valores dependentes incompatíveis geram pendência.'),
      p('Em **Imobilizado: depreciação (F120)**, use uma linha por lançamento. Um **Identificador do editor** localizado no estabelecimento e período propõe alteração. Um identificador vazio ou sem correspondência propõe inclusão mediante confirmação na prévia. Mapeie o número e a origem de cada processo F129 na mesma linha do F120. O processo deve constar no 1010 ou 1020. O encargo de depreciação (VL_OPER_DEP) e as bases de PIS e Cofins (VL_BC_PIS e VL_BC_COFINS) são arredondados a duas casas decimais antes de validar. A prévia verifica as bases e os créditos informados. Em lançamentos novos com CST de crédito, pode calcular bases e valores deixados em branco a partir do encargo, da parcela sem crédito e das alíquotas. Nas alterações, campos vazios preservam os valores existentes. Se os valores ficarem incompatíveis, informe também os campos dependentes.'),
      p('Ao concluir a importação da planilha própria, confira os totais e clique em **Baixar relatório Excel** para ver as alterações, inclusões, pendências de cadastro e linhas recusadas com o motivo.'),
      p('Em **Documentos** ou **Cadastros**, clique em **Exportar Excel** para obter a planilha com todas as colunas do tipo de linha selecionado, inclusive as ocultas na tela. Edite os campos permitidos sem alterar os títulos, o identificador ou a revisão do registro. Use **Importar de Excel** no mesmo tipo de linha e na mesma sessão do editor. As linhas removidas da planilha não excluem registros.'),
      p('Para incluir uma nota, preencha **Novas notas** e informe o mesmo grupo nos itens da aba **Novos itens**. Para acrescentar um item a uma nota existente, deixe o grupo vazio e indique estabelecimento, período e chave da nota ou número, série e CPF/CNPJ do participante. Para incluir um participante ou produto, use **Novos cadastros** no tipo correspondente.'),
      p('Preencha períodos como AAAA-MM e datas como AAAA-MM-DD nas abas de inclusão. Mantenha como texto os códigos, chaves e documentos com zeros à esquerda ou mais de 15 dígitos. Revise as alterações e avisos antes de aplicar. Se houver erros, corrija a planilha e importe de novo. Exporte novamente antes de continuar editando dados já alterados no editor.'),
      p(
        'Para incluir documentos que não estão no arquivo, use **Importar documentos** na aba Documentos. Aceita o **pacote de importação em JSON** (arrastado, ou colado e conferido com "Conferir o JSON colado") ou **arquivos .xml de NF-e** (vários de uma vez).',
      ),
      sub('Nada entra sem conferência'),
      lista(
        'Cada documento é conferido; os erros aparecem documento a documento ("nº 3: ...").',
        'Antes de importar, o editor ensaia a importação e diz quantos documentos vão entrar e por que os outros ficariam de fora: CNPJ de outra empresa, mês não carregado, documento que já existe (mesma chave, ou mesmo modelo, série, número e participante).',
        'Cada documento vai para o mês da sua data, na escrituração do mesmo CNPJ.',
        'O botão Importar só fica ativo quando não há erro. Depois, aparece o resultado por mês, os ignorados e os avisos (os que valem para o pacote inteiro aparecem como "geral"). Itens ou créditos com tributação pendente são contados: veja os avisos e defina por regra.',
      ),
      sub('XML de NF-e'),
      lista(
        'É preciso ter pelo menos um mês carregado (para saber o CNPJ da empresa). Com mais de uma empresa carregada, escolha o CNPJ.',
        'XML em que a empresa não é emitente nem destinatária é recusado.',
        '**Nota de entrada emitida por terceiros:** o PIS/COFINS do XML é o do fornecedor, não o seu crédito. Os itens entram com **CST 98, base e alíquota zeradas**. Crie uma [regra](#regras) para definir CST de crédito, alíquotas e base desses itens.',
        '**CFOP de entrada:** o editor só converte o CFOP do fornecedor quando o par é inequívoco (industrialização por encomenda, combustíveis, remessas e retornos). Em vendas em que a entrada depende do uso (insumo ou revenda, como 5101 a 5106 e 5401 a 5405) e em CFOP sem par conhecido, o item entra com **1949/2949 provisório** (não gera crédito) e uma pendência explica as opções, por exemplo 1101 (insumo) ou 1102 (revenda). Para evitar isso, escolha antes, em "Compras em XML de NF-e: finalidade", **insumo (industrialização ou prestação de serviço)** ou **revenda (comercialização)**: vale para os XML escolhidos em seguida. Sem escolher, defina o CFOP certo depois, por regra.',
        '**Data de entrada:** a do XML é a data de emissão; o editor usa essa data e avisa. Confira a data em que a mercadoria entrou, porque é ela que define o mês da escrituração.',
      ),
      sub('Nota de serviço e bem do imobilizado'),
      p('O pacote de importação aceita também estes dois tipos (na grade, ver [Notas de serviço](#servicos) e [Imobilizado](#imobilizado)):'),
      lista(
        '**Nota de serviço**: cria a nota (A100) com os itens (A170), o participante e o item de serviço (0200, tipo 09, com o código da lista de serviços da LC 116). Participante é obrigatório no serviço contratado; o CST tem de combinar com a operação; CST de crédito exige a natureza da base do crédito, que (assim como a origem do crédito) só vale no serviço contratado; alíquotas com até 2 casas. O mês vem do período informado; sem ele, da data de execução; sem ela, da emissão. Nota repetida é recusada. Serviço importado do exterior gera aviso: o Guia exige o registro A120, que a importação não cria.',
        '**Bem do imobilizado**: cria um F120 (crédito sobre depreciação) ou um F130 (crédito sobre aquisição). O período é obrigatório, porque o bem não tem data de documento. As bases seguem a regra do Guia. Bem idêntico no mesmo mês é recusado.',
        '**Sem alíquota, nada é suposto:** documento, item ou crédito importado com CST de crédito (50 a 66) ou de receita tributada (01/02) e sem alíquota entra com alíquota e valor zerados, fica pendente de tributação e o resultado da importação diz quantas linhas vieram assim. Defina a alíquota por [regra](#regras); enquanto isso, a Conferência acusa CST_ALIQUOTA_ZERO.',
      ),
      sub('Planilha, PDF e outros formatos: a skill'),
      p(
        'A skill ainda não gera notas de serviço nem bens do imobilizado. Para converter o que o cliente mandou (planilhas em qualquer layout, XML de NF-e e CT-e, PDF de notas, faturas de energia, lançamentos sem nota) no pacote JSON, use a skill **sped-importar-documentos** no Claude Code, na máquina de quem faz o trabalho. Ela lê os arquivos, pergunta o que não dá para deduzir (CST, alíquotas, base do crédito), nunca inventa tributação, valida o pacote e relata o que ficou de fora. Os arquivos do cliente não saem da máquina.',
      ),
    ],
  },

  // ------------------------------------------------------------------ apuração
  {
    id: 'apuracao',
    titulo: 'Apuração: o que o sistema recalcula',
    grupo: 'apuracao',
    resumo: 'Recalcular apuração refaz o bloco M e o bloco 1; quadro do antes e depois por mês, PIS e COFINS.',
    blocos: [
      p('**Exportar Excel** baixa o resumo mensal de PIS/Pasep ou COFINS, conforme o tributo selecionado. A planilha inclui os valores originais e atuais, as variações, o saldo credor e os avisos sobre valores desatualizados ou meses não recalculados.'),
      p('Se houver tributação pendente de registros importados do SPED Fiscal, use os botões do aviso em **Recálculo Apuração** ou **Mensagens** para abrir somente os registros que precisam de preenchimento. Complete a tributação na grade, volte a Apuração e recalcule. Quando um erro indicar operações editáveis, como itens de crédito com CFOP sem natureza, o botão **Ver Itens de Nota (C170)** ou o botão da grade correspondente mostra os registros atingidos naquele mês.'),
      p(
        'Em **Apuração**, o botão **Recalcular apuração** fica na subaba **Recálculo Apuração**, junto do seletor PIS/Pasep e Cofins, dos resultados por mês e da exportação para Excel. Se faltar alguma escolha, o botão abre **Critérios da apuração**. O botão de baixar recalcula antes de gerar o arquivo, se precisar.',
      ),
      p('A subaba **Mensagens** reúne erros, avisos, pendências e as ações para resolvê-los. Em **Configurações → Rateio (0111)**, consulte a receita bruta de cada mês em reais e veja se o registro é original, foi ajustado ou está ausente.'),
      p('Em **Recálculo Apuração**, os cartões, a tabela mensal e o Excel separam **A recolher não cumulativo** e **A recolher cumulativo**, com a variação de cada regime em relação ao original. Quando a tabela não cabe na tela, use a barra de rolagem ou **Rolar para baixo**. O cabeçalho fica visível e, no fim da lista, o botão permite **Voltar ao início**.'),
      p('Clique no valor da **Variação** em um cartão ou na tabela para abrir a composição daquele mês e tributo. O relatório compara o Bloco M original com o atual e mostra os componentes do total. Para crédito e contribuição, também compara bases e valores por tipo e alíquota.'),
      p('A biblioteca guarda a referência de apuração original para manter a comparação ao reabrir. Ao incluir crédito de serviço, com os demais dados de crédito iguais aos originais, o editor confere o crédito anterior à inclusão. Se a conferência falhar, o Bloco M fica como estava e a aba Mensagens informa o motivo.'),
      p('Os cartões mostram somente o mês selecionado. Por padrão, aparece o mês mais recente. Clique em outro mês na tabela para trocar o resumo. A seleção continua ao alternar entre PIS/Pasep e Cofins. **Exportar Excel** inclui todos os meses da tabela.'),
      sub('Créditos por Natureza'),
      p('Na subaba **Créditos por Natureza**, escolha o mês e o tributo e clique no código da tabela 4.3.7 para abrir o detalhamento por CST. A base exibida é a parcela usada para apurar o crédito no M105 ou M505. Quando um crédito do M100 ou M500 tem vários detalhes, seu valor é distribuído pelas bases escrituradas (ou pelas quantidades, se for crédito por unidade) com arredondamento em centavos.'),
      p('Os acréscimos e reduções do M110 ou M510 entram com seus sinais. O ajuste é associado à natureza ou ao CST quando o registro de crédito tem um único vínculo correspondente. Ajuste sem CST identificado aparece no detalhe da natureza. Créditos e ajustes sem natureza identificada aparecem em linha separada e entram no total. Crédito ajustado é o crédito apurado mais o ajuste líquido.'),
      sub('O que é refeito'),
      lista(
        'Créditos: M100/M105 (PIS) e M500/M505 (COFINS), a partir dos documentos: itens de nota (C170), energia (C501/C505), fretes (D101/D105 e D501/D505), F100, F120, F130 e A170.',
        'Ajustes de estorno ligados a notas: M110/M115 e M510/M515 (ver [Estornos automáticos](#apuracao-estornos)).',
        'Contribuições M210/M610, totais M200/M600 e valor a recolher M205/M605. O cálculo inclui as vendas por NFC-e (C175) e os serviços de transporte do resumo diário (D200, com D201 para PIS e D205 para Cofins), usando as bases e alíquotas percentuais escrituradas. No regime misto com CST 01, o editor identifica a contribuição cumulativa pelas alíquotas básicas de 0,65% e 3% e usa os créditos somente na parcela não cumulativa.',
        'Receitas não tributadas M400/M410 e M800/M810 (ver [Natureza da receita](#apuracao-natureza)).',
        'Saldos de crédito 1100/1500 (ver [Saldo credor](#apuracao-saldo)) e a receita bruta do 0111 (ver [Registro 0111](#apuracao-0111)).',
        'Junto, sempre: totais dos documentos, cadastros (0150, 0190, 0200, 0400, 0500) e contadores (x990 e 9900).',
      ),
      p(
        'A base do crédito de cada item de nota vem do **CFOP**, pela tabela oficial de CFOP que geram crédito. Item com CST de crédito num CFOP fora da tabela impede o recálculo do mês (ver [Quando o recálculo é recusado](#apuracao-recusa)).',
      ),
      sub('Ler o antes e o depois'),
      lista(
        'Escolha **PIS/Pasep** ou **COFINS** no alto.',
        'Os cartões mostram os valores do mês selecionado: Crédito disponível, **Débito Apurado**, valores **A recolher**, **Créditos descontados de meses anteriores**, **Saldo Credor do Mês** e **Saldo Credor Total**. Os descontos anteriores vêm do Bloco M. O saldo total soma os saldos finais dos registros 1100 (PIS/Pasep) ou 1500 (Cofins) na escrituração selecionada, incluindo o próprio mês quando escriturado.',
        'A tabela mensal e o Excel apresentam o **Débito** e sua variação. Na tabela, o verde indica mais crédito, menos débito ou menos a recolher. O vermelho sinaliza a variação contrária. Use **detalhar** para ver créditos e débitos por tipo.',
        '"Antes" é sempre o arquivo como veio, não o último recálculo.',
      ),
      p(
        'Com notas de serviço (A170) ou bens do imobilizado (F120/F130) carregados, a aba mostra o quadro **Parte da apuração ainda não foi conferida contra arquivo real.**, com a contagem por registro e a orientação de conferir no PVA os créditos (M100/M105 e M500/M505) e, no serviço prestado, a receita (M210/M610).',
      ),
      p(
        'Abaixo do botão aparecem os avisos do recálculo, agrupados por tipo e com os meses em que ocorreram (ver [Avisos](#avisos)). Partes apuradas só pela regra do Guia, ainda sem conferência contra arquivo real, vêm marcadas num aviso de informação.',
      ),
    ],
  },
  {
    id: 'apuracao-preserva',
    titulo: 'O que a apuração mantém como veio',
    grupo: 'apuracao',
    resumo: 'Ajustes manuais, retenções e deduções do M200/M600, saldos de período futuro e registros desconhecidos ficam como estão.',
    blocos: [
      lista(
        '**Ajustes manuais** de crédito (M110/M510 que não são estorno de nota) são mantidos. Um crédito que ficou sem base no mês, mas tem ajuste manual, continua existindo.',
        '**Retenções na fonte e outras deduções** informadas no M200/M600 são dados de entrada: ficam como estão e são descontadas antes dos créditos. Se forem maiores que a contribuição do mês, o editor avisa.',
        'Contribuição que ficou sem receita no mês, mas tem ajustes ou diferimentos, é mantida.',
        'Registro 1100/1500 de período posterior ao da escrituração fica como está.',
        'Registro que não está no leiaute conhecido é mantido como veio.',
      ),
      alerta(
        'Um mês que você não editou e não recalculou sai **byte a byte igual** ao arquivo que entrou (só sem a assinatura digital). Depois de recalcular, um mês sem edição ainda pode mudar no bloco M e no bloco 1, por causa do saldo credor que vem dos meses anteriores ou das opções da apuração; a [Conferência](#conferencia) mostra essas mudanças.',
        'info',
      ),
    ],
  },
  {
    id: 'apuracao-estornos',
    titulo: 'Estornos automáticos',
    grupo: 'apuracao',
    resumo: 'Estornos de crédito ligados a notas de saída são aprendidos do arquivo original e refeitos no recálculo.',
    blocos: [
      p(
        'Ao abrir o arquivo, o editor reconhece os ajustes de redução de crédito (M110/M510) ligados a notas de saída com itens CST 49 e tributo destacado, como baixa por perda (CFOP 5927) ou devolução de compra (CFOP 5201): o ajuste cujo número de documento é de uma nota do arquivo e cujo valor bate com o tributo desses itens.',
      ),
      lista(
        'Esses ajustes passam a acompanhar a nota: se você editar a nota, o estorno é refeito no recálculo. Os demais ajustes ficam como estão.',
        'O editor aprende, por CFOP, como o arquivo distribui o estorno entre os tipos de crédito e usa essa regra no recálculo. A regra aprendida vale só para a empresa (CNPJ) de onde veio.',
        'Se há mais de uma nota com o mesmo número e data, o editor não liga o ajuste a nenhuma delas: o ajuste fica como está e avisa.',
        'Notas que pela regra teriam estorno, mas não têm ajuste no original, **continuam sem ajuste**: o editor não inventa dado e só avisa ("Notas que talvez devessem ter estorno de crédito"). Se o estorno deveria existir, inclua o ajuste no PVA ou confira com quem fez a escrituração.',
        'Estorno que iria para um tipo de crédito que não existe no mês não é gerado, com aviso.',
      ),
    ],
  },
  {
    id: 'apuracao-natureza',
    titulo: 'Natureza da receita e pendências',
    grupo: 'apuracao',
    resumo: 'Receita não tributada precisa de natureza (M410/M810); o que o editor não sabe vira pendência para você informar.',
    blocos: [
      p(
        'Em **Receitas Não Tributadas**, escolha o mês para ver os totais de PIS/Pasep (M400) e Cofins (M800), lado a lado e separados por CST. Clique no CST para abrir os registros M410 e M810 com código de natureza, descrição curta e valor. O total vem do registro pai e o detalhe mostra os valores de cada registro filho. Quando a descrição do código não estiver disponível, o editor exibe a descrição complementar informada no arquivo, se houver.',
      ),
      p('Escolha **PIS/Pasep · M400 e M410** ou **Cofins · M800 e M810**. Use **Incluir registro**, **Editar** ou **Excluir** na grade de receitas por CST. Clique no CST do registro principal para incluir, editar ou excluir as naturezas vinculadas. A exclusão do principal também exclui seus detalhes. A edição de uma natureza atualiza o total do principal. A tela acompanha o recálculo do Bloco M e preserva os CSTs mantidos manualmente.'),
      p('Use **Atualizar** para somar as receitas dos documentos pelo CST do período e da contribuição selecionados. Confira o valor atual, o novo valor e a diferença antes de confirmar. CSTs com vínculo ambíguo ou sem receita identificada ficam pendentes. A atualização grava o total do registro principal. Confira o detalhamento por natureza se a soma divergir.'),
      p('No formulário, clique em **Conta contábil** e busque por código ou nome no Plano de Contas (0500) da escrituração selecionada. A conta escolhida aparece na revisão antes de gravar.'),
      p(
        'Receitas não tributadas (CST 04 a 09) vão para o M400/M410 (PIS) e M800/M810 (COFINS), com a natureza da receita das tabelas 4.3.10 a 4.3.16 da EFD-Contribuições. O editor aprende a natureza de cada receita com o arquivo original.',
      ),
      p(
        'Quando aparece receita que ele não sabe classificar (por exemplo, depois de mudar o CST de itens de saída), ela entra numa natureza provisória e aparece no quadro **Natureza da receita pendente** da aba Apuração, com mês, CST, receita e valor.',
      ),
      passos(
        'Digite o código da natureza da receita na linha da pendência.',
        'Clique em **Atribuir**: o código vale para PIS e COFINS e para todos os meses carregados do mesmo CNPJ, e a apuração é recalculada.',
      ),
      p('Quando a divisão por natureza do original pode ser explicada de mais de um jeito, o editor não adivinha: mantém a divisão original enquanto a receita desses CST não mudar e avisa; se mudar, a diferença vira pendência.'),
      alerta('A natureza atribuída à mão vale só enquanto a aba estiver aberta. Ao carregar de novo, atribua de novo.', 'info'),
    ],
  },
  {
    id: 'regime-0110',
    titulo: 'Regime de Apuração (0110)',
    grupo: 'apuracao',
    resumo: 'Edição dos dados do 0110 por período, com revisão antes de gravar.',
    blocos: [
      p('Em **Configurações → Regime de Apuração (0110)**, selecione um período com registro 0110. Confira a incidência tributária, o método de apropriação de créditos comuns, o tipo de contribuição e o critério do regime cumulativo. Os campos que deixarem de se aplicar ao regime ficam em branco na revisão.'),
      p('Use **Revisar alteração** e depois **Confirmar gravação** para editar o 0110 apenas no período selecionado. A gravação entra no histórico de desfazer e deixa a apuração desatualizada. Confira o 0111 e a compatibilidade da escrituração com o regime escolhido.'),
    ],
  },
  {
    id: 'apuracao-criterios',
    titulo: 'Critérios da apuração',
    grupo: 'apuracao',
    resumo: 'Saldo credor, ordem de uso dos créditos, 0111 e crédito guardado: escolhas obrigatórias por empresa, sem padrão, antes de recalcular ou baixar.',
    conferirAoIntegrar:
      'Textos das perguntas e consequências vêm de CRITERIOS (src/core/apuracao/criterios.ts). A coluna "Quando costuma fazer sentido" (ORIENTACAO_CRITERIOS) foi escrita aqui e precisa de revisão fiscal antes de ir para os contadores.',
    blocos: [
      p(
        'Algumas escolhas da apuração dependem do caso, e **o editor não tem padrão para nenhuma delas**: o que fazer com o saldo credor, a ordem de uso dos créditos, o registro 0111 e o crédito que o arquivo original guardava. Quem faz o trabalho responde na rotina **Critérios da apuração**, por empresa (CNPJ), sem nada pré-marcado. Para cada opção a tela mostra a consequência fiscal e, à parte, **o que o arquivo original indica (informação, não é aplicado)**. O editor não recomenda nenhuma opção.',
      ),
      sub('Quando a rotina aparece'),
      lista(
        'Enquanto faltar escolha, **Recalcular apuração** e **Gerar SPED** abrem a rotina no lugar de recalcular. Mês não alterado baixa como veio, sem precisar dos critérios.',
        'O selo **critérios da apuração pendentes** na barra superior e o botão **Responder os critérios** em **Mensagens** levam a **Configurações → Critérios da apuração**. Confirme as escolhas nessa subaba para continuar o recálculo ou download que ficou pendente.',
        'Critério que não se aplica à empresa aparece como "não se aplica", com o motivo: o do 0111 quando nenhum mês tem o registro 0111; o do crédito guardado quando o arquivo original não guardou crédito havendo contribuição a recolher.',
        '**Confirmar critérios** só fica ativo com todas as perguntas que se aplicam respondidas; só ele grava as escolhas.',
        'Com várias empresas carregadas, as escolhas são por CNPJ; a caixa **Usar as mesmas escolhas para todas as N empresas carregadas** repete as mesmas respostas.',
      ),
      sub('As perguntas, as respostas e o que muda no arquivo'),
      p('As consequências abaixo são as da própria tela. A coluna da direita descreve situações em que cada resposta costuma ser usada; a decisão é de quem faz o trabalho.'),
      ...CRITERIOS.flatMap((c) => [
        p(`**${c.pergunta}** ${c.explicacao}`),
        tabela(
          ['Resposta', 'O que acontece', 'Quando costuma fazer sentido'],
          ...c.opcoes.map((o) => [
            o.rotulo,
            o.consequencia,
            ORIENTACAO_CRITERIOS[c.id].quando[String(o.valor)] ?? '',
          ]),
        ),
        p(`**O que muda no arquivo:** ${ORIENTACAO_CRITERIOS[c.id].registros}`),
      ]),
      sub('Onde as escolhas aparecem e como reaproveitar'),
      lista(
        'Em Configurações, na subaba Critérios da apuração (resumo com "alterar") e na Conferência ("Critérios da apuração usados neste trabalho").',
        'O .zip baixado leva `criterios-usados.txt` com as escolhas, a data e os meses; ao baixar um mês só, o aviso do download oferece "baixar também os critérios usados (.txt)".',
        '**Exportar escolhas** salva um JSON; **Importar escolhas** preenche a tela com ele, e nada vale até você conferir e clicar em Confirmar critérios. Se o arquivo for de uma empresa só e ela for outra, as escolhas servem de ponto de partida para todas, com aviso.',
        '**Lembrar estas escolhas para esta empresa** (opcional) guarda as respostas neste navegador; da próxima vez elas aparecem preenchidas para confirmar, nunca valem sozinhas.',
      ),
    ],
  },
  {
    id: 'apuracao-0111',
    titulo: 'Registro 0111 (receita bruta do rateio)',
    grupo: 'apuracao',
    resumo: 'Na empresa com rateio proporcional, você escolhe manter o 0111 ou ajustá-lo pela variação da receita editada.',
    blocos: [
      p('Em **Configurações → Rateio (0111)**, o editor abre um período com 0111, se houver. Escolha o período e use **Editar valores** para informar as quatro parcelas de receita bruta. Se faltar 0111 e houver um único 0110 com rateio proporcional, clique em **Incluir 0111** e preencha as parcelas. O editor soma as parcelas. O resumo mostra as quatro parcelas e a receita bruta total de cada período. Use **Revisar inclusão** ou **Revisar alteração** para conferir os valores e **Confirmar gravação** para atualizar o 0111 desse período.'),
      p('**Recalcular 0111** apresenta uma proposta por período com as receitas brutas dos itens C170 e A170 e das NFC-e (C100 modelo 65) pelos valores de operação (VL_OPR) dos respectivos C175, agrupadas por CFOP, CST e regime quando identificáveis. Para o modelo 65, o cálculo usa os C175 vinculados e informa a falta ou inconsistência desses registros na revisão. As operações inequivocamente sem receita ficam fora da soma, incluindo devoluções de compra, transferências, baixa de estoque, remessas para industrialização, depósito, demonstração e conserto, bonificações, doações, brindes e respectivos retornos. As saídas exclusivamente sem receita geram proposta de receita zero. Operações de classificação incerta, como CFOP 5.949 ou remessa com fim específico de exportação, exigem conferência. Confira a cobertura da receita bruta, especialmente se houver outras fontes. Períodos com classificação incerta ficam fora da gravação. A revisão lista todas as notas pendentes do período com número, série, estabelecimento, data e motivo. Use **Localizar nota** para conferir os documentos e corrigir antes de recalcular novamente. A confirmação grava apenas o 0111 dos períodos aptos. Para recalcular o Bloco M, use **Recalcular apuração** em **Apuração**.'),
      p(
        'Na empresa que apropria créditos comuns por **rateio proporcional**, o 0111 traz a receita bruta do mês (tributada no mercado interno, não tributada, exportação e cumulativa). Os créditos comuns (CST 53 a 56 e 63 a 66) são divididos entre os tipos 1xx, 2xx e 3xx na proporção dessas receitas.',
      ),
      p(
        'Se você muda a tributação de saídas, a receita de cada tipo muda. O que fazer com o 0111 é um dos [critérios da apuração](#apuracao-criterios): manter o 0111 como está no arquivo, ou ajustá-lo pela variação da receita editada.',
      ),
      lista(
        'Ajustando, o editor parte do último 0111 confirmado e aplica apenas a variação posterior da receita dos documentos, tipo por tipo. Se ainda não houve confirmação, usa a referência original. A referência e os valores são guardados por período, inclusive ao reabrir e desfazer. Em escrituração antiga sem referência, um 0111 diferente do original e do ajuste calculado é preservado como referência na primeira apuração. O editor avisa ("Receita bruta do 0111 ajustada") com os valores de antes e depois.',
        'Mantendo, se a receita dos documentos mudou, o editor avisa que o rateio está usando a proporção antiga (o 0111 pode ser editado no PVA).',
      ),
    ],
  },
  {
    id: 'apuracao-saldo',
    titulo: 'Saldo credor, ordem de uso e crédito guardado',
    grupo: 'apuracao',
    resumo: 'Levar o saldo credor adiante ou não, que crédito usar primeiro e o crédito que o original guardava: critérios da apuração.',
    blocos: [
      sub('Consultar e manter registros no Controle Saldo Credor'),
      p('Na aba **Controle Saldo Credor**, escolha o mês da escrituração e o tributo **PIS/Pasep (1100)** ou **Cofins (1500)**. **Saldo Anterior** é o valor do crédito menos o utilizado em meses anteriores. Quando o crédito é do próprio mês, o valor aparece em **Utilizado no mês** na grade e em **Desconto no mês da escrituração** no formulário. Para créditos de origem anterior, o formulário distingue descontos anteriores do desconto deste mês.'),
      p('Use **Incluir** ou **Editar** para abrir os campos do 1100 ou 1500 na ordem do leiaute. O total do crédito, o saldo disponível e o saldo para períodos futuros são calculados automaticamente. Use **Excluir registro** dentro da edição e confirme a exclusão.'),
      p('Em **Importar planilha própria**, selecione o mês e o tributo no Editor, escolha a folha do Excel e mapeie uma linha por crédito. O período de apuração, a origem, o CNPJ do cedente quando aplicável e o tipo do crédito identificam o registro existente. Em registros existentes, campos vazios preservam os valores gravados. Os totais são calculados automaticamente. Revise as inclusões, alterações e pendências antes de confirmar as linhas aptas.'),
      p('As mudanças confirmadas podem ser desfeitas e ficam salvas com a escrituração. Ao recalcular uma empresa com edição manual de saldo, o editor começa pelo primeiro mês aberto com essa edição. Os meses anteriores servem de referência para o encadeamento. Nos meses recalculados, os créditos do próprio mês podem ser refeitos pelo Bloco M. Para um crédito manual de origem anterior, o editor preserva os valores de origem e ajusta o desconto deste mês e o saldo final.'),
      p(
        'Quando o crédito do mês é maior que a contribuição, sobra **saldo credor**, controlado nos registros 1100 (PIS) e 1500 (COFINS). Três [critérios da apuração](#apuracao-criterios) tratam disso:',
      ),
      lista(
        '**Saldo credor**: levar para os meses seguintes (descontar nos meses seguintes carregados do mesmo CNPJ) ou registrar só no próprio mês.',
        '**Ordem de uso do crédito**: primeiro os créditos de meses anteriores, primeiro os do próprio mês, ou primeiro os do grupo 100 (receita tributada) de todos os meses, preservando os dos grupos 200/300 (ressarcíveis ou compensáveis). O que o arquivo original fez aparece como informação.',
        '**Prioridade dos tipos de crédito**: adicione e ordene os códigos para usar dentro de cada conjunto da estratégia. Para o mesmo tipo, o saldo mais antigo vem primeiro. Os demais tipos vêm depois em ordem de código. A lista vazia mantém a ordem original do critério.',
        '**Crédito guardado no original**: quando o original deixou crédito sem descontar havendo contribuição a recolher (reserva para ressarcimento ou compensação), manter a mesma proporção guardada ou descontar o máximo possível. O aviso "Crédito que o arquivo original guardava passou a ser descontado" leva de volta a esse critério.',
      ),
      alerta(
        'O controle do saldo de créditos entre meses (1100/1500) foi feito conforme o Guia Prático e **ainda não foi conferido contra um arquivo real que o contenha**; o próprio sistema mostra esse aviso na aba Apuração ("Apurado por regra do guia, ainda não conferido contra arquivo real"). Confira o saldo levado de um mês para o outro com atenção.',
      ),
      sub('Avisos do saldo'),
      lista(
        'Com meses faltando no meio (por exemplo, janeiro e março sem fevereiro), o saldo é levado mesmo assim e o editor avisa: carregue o mês que falta.',
        'O mesmo período carregado duas vezes para o mesmo CNPJ também gera aviso.',
        'Registrando só no próprio mês, o saldo trazido de meses anteriores (1100/1500) fica como veio. Se ele não bater com o que o mês anterior carregado deixou depois de recalculado, o mês é recalculado mesmo assim, mas sai um **erro** com os valores (o mês estaria usando crédito que não existe, ou deixando de usar crédito que existe) e a orientação de levar o saldo para os meses seguintes e recalcular.',
      ),
    ],
  },
  {
    id: 'apuracao-recusa',
    titulo: 'Quando o recálculo é recusado',
    grupo: 'apuracao',
    resumo: 'Perfis que o motor não sabe apurar ficam com o bloco M como veio; o mês aparece como "não recalculado".',
    blocos: [
      p(
        'O editor prefere **não recalcular** a gerar uma apuração errada. Quando o mês tem algo que o motor não sabe apurar, o bloco M desse mês fica exatamente como veio no arquivo, a tabela marca o mês como **não recalculado** e um quadro vermelho diz o motivo. Ao baixar, o aviso do download repete quais meses saíram assim. **Para esses meses, ajuste a apuração no PVA depois de importar o arquivo.**',
      ),
      sub('Motivos'),
      lista(
        'Falta escolher algum [critério da apuração](#apuracao-criterios) da empresa.',
        'Regime exclusivamente cumulativo. No regime misto, o CST 02 é apurado quando a mesma alíquota tem um único enquadramento (02 ou 52) no M210/M610 original. A divisão original da base no M105/M505 pode ser mantida quando os dados de crédito e estorno estão iguais e, no rateio proporcional, os valores do 0111 continuam os mesmos.',
        'Rateio proporcional sem o registro 0111, ou arquivo sem o 0110.',
        'Apropriação direta com créditos comuns a mais de um tipo de receita (CST 53 a 56 e 63 a 66).',
        'Registros que o motor não apura: outras vendas e aquisições consolidadas (C180, C190, C380, C395, C400, C490, C600, C800, C860), outros resumos de transporte e comunicação (D300, D350, D600), estoque de abertura, atividade imobiliária, regime de caixa ou competência do lucro presumido, créditos de sucessão (F150, F200, F500, F510, F550, F560, F800), bloco I, cooperativas (M211/M611), contribuição diferida (M300/M700), PIS sobre folha (M350) e controle de retenções (1300/1700). O recálculo também é recusado se a mesma NFC-e tiver C170 e C175 ou se o D200 precisar de detalhes e não tiver D201 nem D205.',
        'Item com CST de crédito num CFOP que não está na tabela de base do crédito; crédito de frete, energia, serviço, imobilizado ou F100 sem a natureza da base do crédito.',
        'Operações por quantidade (alíquota em reais), CST 03, ou CST 05 com alíquota.',
        'Registros do bloco M com a mesma chave que o motor não sabe separar (por exemplo, receita não tributada do mesmo CST em contas contábeis diferentes). Chave repetida que dá para juntar é consolidada, com aviso.',
        'Tipo de crédito ou de contribuição que o motor não gera a partir dos documentos, ou crédito oriundo de sucessão.',
        'Crédito comum (CST 53 a 56 e 63 a 66) sem receita no 0111 nos tipos a que ele se vincula: o Guia não diz como apropriar e o editor não escolhe sozinho.',
        'Crédito presumido CST 67 sem vínculo inequívoco no Bloco M original. Para CST 60 a 66, o recálculo usa 106, 206 ou 306 conforme a receita. Para CST 67, usa 107, 207 ou 307 somente quando a alíquota e a natureza da base identificam um único vínculo nos registros originais.',
      ),
    ],
  },

  // ------------------------------------------------------------------ entregar
  {
    id: 'desfazer',
    titulo: 'Desfazer e refazer',
    grupo: 'entregar',
    resumo: 'Toda edição, regra e importação se desfaz; o histórico guarda até 200 ações (ou ~150 MB).',
    blocos: [
      lista(
        '**↶ Desfazer** e **↷ Refazer** ficam na barra de cima. Passe o mouse para ver o que vai ser desfeito.',
        'Entram no histórico: edição na célula, ação em lote, aplicação de regra, importação de documentos e reverter/restaurar da Conferência.',
        'O recálculo da apuração **não** entra no histórico: desfazer uma edição deixa a apuração desatualizada até recalcular de novo.',
        'Fazer uma edição nova depois de desfazer apaga o que havia para refazer.',
        'O histórico guarda até **200 ações** ou cerca de **150 MB**; passando disso, as mais antigas são descartadas e a frase ao lado dos botões avisa ("o histórico mais antigo foi descartado...").',
      ),
    ],
  },
  {
    id: 'conferencia',
    titulo: 'Conferência',
    grupo: 'entregar',
    resumo: 'Verificações do editor por mês, lista do que mudou com reverter/restaurar, e download.',
    blocos: [
      p('A Conferência reúne as verificações do editor. Para validar e transmitir a escrituração, siga as etapas em [Gerar SPED e validar no PVA](#baixar-pva).'),
      sub('Verificações do editor'),
      lista(
        'Com até 12 meses carregados a verificação roda sozinha; acima disso, clique em **Verificar os N meses**.',
        'Cada mês tem um cartão: clique em "detalhar". As ocorrências vêm agrupadas em Erros, Alertas e Informações, e por tipo de problema (até 50 exemplos por tipo).',
        'Em todos os registros: participante, item, unidade, natureza da operação e conta sem cadastro; número fora do formato do SPED; CST de crédito em nota de saída e CST de receita em nota de entrada; CST de crédito (50 a 66) ou de receita tributada (01/02) com base zero em operação com valor, ou com base preenchida e alíquota zero; CFOP que não combina com entrada/saída; CFOP de crédito sem base de crédito configurada.',
        'Só nos registros incluídos ou editados (o que veio do arquivo já passou pelo PVA): campo obrigatório vazio (o COD_PART pode ficar vazio na NFC-e modelo 65 com C175, qualquer que seja a origem); valor de PIS/COFINS diferente de base × alíquota; chave de documento eletrônico inválida; e as datas, como o Guia exige: a data do documento ou a de entrada/saída precisa estar no período (nenhuma das duas é erro; só a de entrada depois do fim do período é alerta), nota de entrada sem data de entrada é erro e data de entrada antes da emissão é erro.',
        'Os [critérios da apuração](#apuracao-criterios) usados aparecem no alto, em "Critérios da apuração usados neste trabalho".',
        '"Perfil do arquivo" lista os avisos da leitura (versão de leiaute, retificadora, regime, assinatura descartada).',
      ),
      sub('O que mudou'),
      lista(
        'A lista "O que mudou neste mês" mostra cada registro editado (campo, valor antes → depois), incluído ou excluído; inclusões e exclusões vêm primeiro. Até 300 por mês.',
        '**reverter** volta os campos ao valor do arquivo (ou tira o registro incluído); **restaurar** recoloca um excluído no lugar original. Se o registro de cima também foi excluído, restaure primeiro o de cima ou use Desfazer.',
        'A caixa "Mostrar também as mudanças automáticas" inclui o que o editor acertou sozinho: totais, cadastros, contadores e bloco M.',
      ),
      sub('Baixar daqui'),
      p('O botão do alto baixa todos os meses; "Baixar este mês", em cada cartão, baixa só aquele (ver [Baixar e levar ao PVA](#baixar-pva)).'),
    ],
  },
  {
    id: 'baixar-pva',
    titulo: 'Baixar e levar ao PVA',
    grupo: 'entregar',
    resumo: 'Gerar SPED recalcula se preciso e gera .txt (um mês) ou .zip; depois importar, validar e transmitir no PVA.',
    blocos: [
      passos(
        'Clique em **Gerar SPED** na árvore fiscal. Na subtela, confira as **Linhas originais** (total informado no 9999 original) e as **Linhas atuais** (registros antes da geração). Marque os períodos e confirme em **Gerar SPED**. O botão abre a subtela na escrituração em trabalho, mesmo com um único período. Se houve edição depois do último recálculo, o editor recalcula a apuração antes de gerar os arquivos. Se o recálculo falhar, nada é baixado e a mensagem diz por quê.',
        'Um mês selecionado sai como `EFD_CONTRIB_<CNPJ>_<período>_ajustado.txt`; dois ou mais saem juntos num .zip.',
        'Leia o aviso do topo: quantos arquivos, se a apuração foi recalculada, se algum mês saiu com o bloco M sem recalcular e se algum caractere fora do padrão do arquivo (ISO-8859-1) virou "?" (confira descrições e nomes com acento ou símbolo estranho).',
        'No PVA da EFD-Contribuições, importe cada arquivo.',
        'Valide no PVA e corrija o que ele apontar (no PVA ou no editor, baixando de novo).',
        'Para os meses marcados como não recalculados, ajuste a apuração no PVA.',
        'Assine e transmita pelo PVA, como sempre.',
      ),
      alerta('Baixe os arquivos corrigidos para manter uma cópia fora do navegador. A sessão fica guardada neste navegador; remova os dados do site nas configurações do navegador para apagá-la.'),
    ],
  },

  // ------------------------------------------------------------------ referência
  {
    id: 'avisos',
    titulo: 'Avisos: o que cada um quer dizer',
    grupo: 'referencia',
    resumo: 'Glossário dos códigos de aviso da leitura, da edição, da apuração e da conferência.',
    blocos: [
      p('Os avisos trazem um código entre parênteses. Procure o código aqui (ou use a busca do manual).'),
      sub('Leitura do arquivo'),
      tabela(
        ['Código', 'O que quer dizer'],
        ['ASSINATURA', 'O arquivo estava assinado (já transmitido); a assinatura foi descartada e o PVA assina de novo.'],
        ['VERSAO_LEIAUTE', 'Versão de leiaute diferente da 006, que é a que o editor segue. Confira no PVA.'],
        ['RETIFICADORA', 'Escrituração retificadora.'],
        ['SEM_0110', 'Arquivo sem o registro 0110 (regime de apuração).'],
        ['REGIME_CUMULATIVO', 'Regime cumulativo: não há créditos; regras de crédito não se aplicam.'],
        ['REGIME_MISTO', 'Regimes não cumulativo e cumulativo no mesmo arquivo.'],
        ['RATEIO_PROPORCIONAL', 'Créditos apropriados por rateio proporcional da receita bruta (0111).'],
        ['ALIQ_UNIDADE', 'Apuração por alíquotas por unidade de medida.'],
        ['SEM_9999', 'Arquivo sem o registro de encerramento 9999: pode estar cortado.'],
        ['LINHA_INVALIDA', 'Linha que não começa e termina com "|".'],
        ['REG_DESCONHECIDO', 'Registro fora do leiaute conhecido; mantido como veio.'],
        ['QTD_CAMPOS', 'Registro com quantidade de campos diferente do leiaute.'],
        ['HIERARQUIA', 'Registro que apareceu sem o registro pai.'],
        ['APURACAO_ORIGINAL', 'Não foi possível guardar a apuração original do arquivo; o "antes" da aba Apuração pode faltar.'],
      ),
      sub('Edição e cadastros'),
      tabela(
        ['Código', 'O que quer dizer'],
        ['CADASTRO_AUSENTE', 'Código usado nos documentos sem cadastro no estabelecimento.'],
        ['CONTA_SEM_0500', 'Conta contábil usada nos documentos que não está no plano de contas (0500). Cadastre no PVA.'],
      ),
      sub('Apuração'),
      tabela(
        ['Código', 'O que quer dizer'],
        ['CRITERIOS_PENDENTES', 'Falta escolher critério da apuração da empresa: o bloco M ficou como estava. Ver [Critérios da apuração](#apuracao-criterios).'],
        ['APURACAO_REGISTRO_NAO_SUPORTADO', 'O arquivo tem registro que o motor não apura; bloco M mantido como veio. Ver [recusa](#apuracao-recusa).'],
        ['APURACAO_REGIME_NAO_SUPORTADO', 'Regime cumulativo ou misto; bloco M mantido.'],
        ['APURACAO_SEM_0110', 'Sem 0110; bloco M mantido.'],
        ['APURACAO_SEM_0111', 'Rateio proporcional sem 0111; bloco M mantido.'],
        ['APURACAO_CFOP_SEM_NAT_BC', 'Item com CST de crédito em CFOP sem natureza vinculada. Use **Ver Itens de Nota (C170)** para localizar os registros e revisar a classificação.'],
        ['APURACAO_SEM_NAT_BC', 'Crédito de frete, energia ou F100 sem natureza da base do crédito; bloco M mantido.'],
        ['APURACAO_QUANTIDADE', 'Operação por quantidade (alíquota em reais); bloco M mantido.'],
        ['APURACAO_CST_03', 'Operação com CST 03; bloco M mantido.'],
        ['APURACAO_CST_05', 'Operação com CST 05 com alíquota; bloco M mantido.'],
        ['APURACAO_APROPRIACAO_DIRETA', 'Apropriação direta com créditos comuns; bloco M mantido.'],
        ['APURACAO_CREDITO_SUCESSAO', 'Crédito oriundo de sucessão; bloco M mantido.'],
        ['APURACAO_TIPO_CREDITO', 'Tipo de crédito que o motor não gera a partir dos documentos; bloco M mantido.'],
        ['APURACAO_COD_CONT', 'Tipo de contribuição que o motor não gera a partir dos documentos; bloco M mantido.'],
        ['APURACAO_MISTO_ALIQUOTA', 'Regime misto com receita tributada sem enquadramento seguro. O aviso informa o registro, o CST e a alíquota que precisam ser conferidos.'],
        ['APURACAO_MISTO_BASE_COMPARTILHADA', 'A divisão original da base no M105/M505 não pode ser reaproveitada após a mudança dos dados de crédito, estorno ou rateio. Confira a divisão no PVA.'],
        ['APURACAO_MISTO_BASE_PRESERVADA', 'A divisão original da base entre regimes foi mantida. O uso do crédito acompanha a contribuição não cumulativa recalculada.'],
        ['APURACAO_CHAVE_REPETIDA', 'Recálculo recusado: o bloco M tem registros que pelo Guia são diferentes, mas que o motor não sabe separar (M410/M810 da mesma natureza com conta ou descrição diferentes; M400/M800 do mesmo CST com contas diferentes; M210/M610 que diferem só na alíquota em reais). O bloco M fica como veio: ajuste no PVA.'],
        ['APURACAO_RATEIO_SEM_RECEITA', 'Crédito comum (CST 53 a 56, 63 a 66) sem receita no 0111 nos tipos a que ele se vincula; o editor não escolhe sozinho e mantém o bloco M. Confira o 0111 ou o CST dos documentos.'],
        ['APURACAO_PRESUMIDO_AMBIGUO', 'O CST 67 não tem vínculo inequívoco com a receita no Bloco M original.'],
        ['APURACAO_ERRO', 'Erro inesperado no recálculo: o bloco M pode estar inconsistente. Não baixe sem entender.'],
        ['APURACAO_INDISPONIVEL', 'O motor de apuração não estava disponível; bloco M ficou como no original.'],
        ['SPED_FISCAL_TRIBUTACAO_PENDENTE', 'Há itens, fretes ou contas de energia, água e gás importados do SPED Fiscal com PIS ou Cofins incompletos. Preencha a tributação antes de recalcular.'],
        ['APURACAO_ORIGINAL_INDISPONIVEL', 'A sessão foi salva numa versão que não guardava a referência original e já passou por edição ou recálculo. O editor mantém o bloco M. Confira no PVA ou recomece a partir do TXT original.'],
        ['APURACAO_CREDITO_NAO_CONCILIADO', 'Ao incluir crédito de serviço, o editor verificou que o crédito anterior à inclusão não pode ser conciliado com o original. O bloco M é mantido para conferência no PVA.'],
        ['APURACAO_SEM_ORIGINAL', 'O aprendizado (estornos, natureza da receita) foi feito sobre o arquivo já editado, não sobre o original.'],
        ['APURACAO_NAO_CONFERIDA', 'Partes apuradas só pela regra do Guia, ainda sem conferência contra arquivo real. Confira com atenção.'],
        ['ESTORNO_AUSENTE', 'Notas que teriam estorno pela regra do arquivo, mas não têm no original; mantidas sem. Ver [estornos](#apuracao-estornos).'],
        ['ESTORNO_SEM_CREDITO', 'Estorno não gerado: não há crédito no mês para abater.'],
        ['ESTORNO_AMBIGUO', 'Ajuste de estorno que o editor não ligou a nenhuma nota, porque há mais de uma nota com o mesmo número e data; o ajuste fica como está e essas notas não recebem estorno automático.'],
        ['CREDITO_RETIDO', 'O original guardava parte do crédito; agora ele é descontado. Ver o critério do [crédito guardado](#apuracao-saldo).'],
        ['CREDITO_SO_COM_AJUSTE', 'Crédito sem base no mês, mantido por ter ajuste manual.'],
        ['CREDITO_NEGATIVO', 'Ajustes de redução maiores que o crédito do mês.'],
        ['CREDITO_ALIQ_DIFERENCIADA_NOVO', 'Crédito classificado como de alíquota diferenciada (x02), que o original não tinha. Se for aquisição de embalagens para revenda, o tipo certo é x05, que o editor não gera: confira antes de transmitir.'],
        ['CONTRIBUICAO_SO_COM_AJUSTE', 'Contribuição sem receita no mês, mantida por ter ajustes ou diferimentos.'],
        ['CST01_ALIQ_DIFERENTE', 'Operações CST 01 (alíquota básica) com alíquota diferente da básica.'],
        ['RETENCAO_MAIOR_QUE_CONTRIBUICAO', 'Retenções e deduções do M200/M600 maiores que a contribuição do mês.'],
        ['RECEITA_0900_PENDENTE', 'O 0900 foi preservado porque a origem ou classificação da receita precisa de revisão. Confira os valores na subaba Composição Receita (0900).'],
        ['NATUREZA_RECEITA_PENDENTE', 'Receita não tributada sem natureza conhecida. Ver [natureza da receita](#apuracao-natureza).'],
        ['NATUREZA_RECEITA_AMBIGUA', 'A divisão por natureza da receita do original tem mais de uma explicação; o editor não aprendeu regra. Enquanto a receita desses CST não mudar, a divisão original fica; se mudar, a diferença vira pendência.'],
        ['0111_AJUSTADO', 'Receita bruta do 0111 ajustada pela variação da receita editada, com os valores de antes e depois. Ver [0111](#apuracao-0111).'],
        ['0111_DESATUALIZADO', 'Com a opção de manter o 0111, a receita dos documentos mudou e o 0111 não acompanhou: o rateio dos créditos comuns está usando a proporção antiga.'],
        ['RECEITA_NT_MANUAL', 'O recálculo preservou o detalhamento manual de um CST. Confira os valores se os documentos de origem mudaram.'],
        ['CHAVE_REPETIDA_CONSOLIDADA', 'O bloco M do arquivo trazia registros com a mesma chave, o que o leiaute não admite (M210/M610 do mesmo tipo de contribuição e alíquota; M100/M500 do mesmo tipo de crédito e alíquota; M105/M505 repetido; M400/M800 do mesmo CST e conta; M410/M810 com a chave inteira repetida). O recálculo juntou cada grupo num registro só. Confira.'],
        ['LACUNA_DE_MESES', 'Saldo credor encadeado com meses faltando no meio.'],
        ['PERIODO_REPETIDO', 'O mesmo período do mesmo CNPJ carregado mais de uma vez.'],
        ['SALDO_CREDOR_DIVERGENTE', 'Erro (o mês é recalculado, mas o resultado está errado): registrando o saldo credor só no próprio mês, o saldo de crédito que este mês traz (1100/1500) não bate com o que sobra do mês anterior recalculado. Escolha levar o saldo para os meses seguintes e recalcule.'],
        ['SALDO_CREDOR_NAO_LEVADO', 'O mês anterior recalculado termina com saldo de um crédito que este mês não traz no 1100/1500. Mesma orientação: levar o saldo para os meses seguintes.'],
        ['SALDO_PERIODO_FUTURO', '1100/1500 de período posterior ao da escrituração; mantido.'],
        ['SALDO_TRANSF_OUTROS', 'Saldo com crédito transferido ou outras utilizações, que o saldo levado ao mês seguinte não desconta. Confira.'],
        ['M205_SEM_COD_REC', 'Valor a recolher criado sem código de receita: informe no PVA.'],
        ['M205_VARIOS', 'Valor a recolher com vários códigos de receita: confira a divisão.'],
      ),
      sub('Conferência'),
      tabela(
        ['Código', 'O que quer dizer'],
        ['REF_0150', 'Participante sem cadastro (0150).'],
        ['REF_0190', 'Unidade sem cadastro (0190).'],
        ['REF_0200', 'Item sem cadastro (0200).'],
        ['REF_0400', 'Natureza da operação sem cadastro (0400).'],
        ['REF_0500', 'Conta contábil fora do plano de contas (0500).'],
        ['OBRIGATORIO', 'Campo obrigatório vazio.'],
        ['VALOR_TRIBUTO', 'Valor de PIS/COFINS diferente de base × alíquota.'],
        ['CST_CREDITO_SAIDA', 'CST de crédito em nota de saída.'],
        ['CST_RECEITA_ENTRADA', 'CST de receita em nota de entrada.'],
        ['CFOP_OPERACAO', 'CFOP que não combina com entrada/saída da nota.'],
        ['CFOP_SEM_NAT_BC', 'Item com CST de crédito num CFOP sem base de crédito configurada (o recálculo vai recusar o mês).'],
        ['CHAVE_DV', 'Chave de documento eletrônico (NF-e, CT-e, conta de energia) inválida: dígito verificador ou tamanho.'],
        ['DATA_PERIODO', 'Nenhuma das datas (documento, entrada/saída) está no período da escrituração (erro), ou só a data de entrada/saída passa do fim do período (alerta).'],
        ['DATA_ENTRADA_OBRIGATORIA', 'Nota de entrada sem a data de entrada (DT_E_S).'],
        ['DATA_ENTRADA_ANTES_EMISSAO', 'Data de entrada/saída anterior à data de emissão.'],
        ['NAT_BC_CRED_AUSENTE', 'Item de serviço (A170) ou bem do imobilizado (F120/F130) com CST de crédito sem a natureza da base do crédito (NAT_BC_CRED). Sem ela o crédito não pode ser apurado.'],
        ['IMOBILIZADO_BASE', 'Bem do imobilizado (F120/F130) editado com base fora da regra do Guia (encargo ou aquisição menos a parcela sem crédito, e no F130 a base do mês pelas parcelas). Ver [Imobilizado](#imobilizado).'],
        ['CST_ALIQUOTA_ZERO', 'CST de crédito (50 a 66) ou de receita tributada (01/02) com base preenchida e alíquota zero: não gera crédito nem débito. Vale para itens de nota, F100, fretes, energia, serviços e imobilizado; costuma aparecer depois de importar documento sem alíquota. Defina a alíquota por regra.'],
        ['CST_CREDITO_BASE_ZERO', 'CST de crédito (50 a 66) com base de cálculo zero numa operação com valor: não gera crédito.'],
        ['CST_RECEITA_BASE_ZERO', 'CST de receita tributada (01/02) com base de cálculo zero numa operação com valor: não gera débito.'],
        ['NUMERO_INVALIDO', 'Campo numérico com texto fora do formato do SPED (vírgula decimal, sem separador de milhar).'],
        ['VERIFICACAO_FALHOU', 'A verificação do mês não pôde ser feita.'],
      ),
    ],
  },
  {
    id: 'perguntas',
    titulo: 'Perguntas frequentes',
    grupo: 'referencia',
    resumo: 'Fechar a aba, arquivo igual, mais de uma empresa, regras em outro cliente, onde ajustar o que o editor não faz.',
    blocos: [
      sub('Fechei a aba sem baixar. Perdi?'),
      p('Não. Os arquivos e as edições ficam guardados neste navegador, nesta máquina: abra o site de novo e escolha a empresa e os períodos na lista. Só o histórico de desfazer se perde. Em outro navegador ou computador os arquivos não aparecem. Para apagar, use **Excluir períodos selecionados** ou **Excluir empresa** (ver [Privacidade](#privacidade)).'),
      sub('Não editei nada. O arquivo baixado é igual ao original?'),
      p('Sem recalcular, sai byte a byte igual (só sem a assinatura digital). Depois de recalcular, veja [o que a apuração mantém](#apuracao-preserva).'),
      sub('Posso usar a mesma regra em outro cliente?'),
      p('Pode: exporte as regras, carregue os arquivos do outro cliente e importe. Confira a prévia: o filtro pega as linhas que atendem a ele lá.'),
      sub('O tour ou o manual diz uma coisa e a tela mostra outra'),
      p('Avise quem mantém o sistema: tour e manual têm de ser atualizados junto com a tela (ver [Tour guiado e este manual](#sobre-ajuda)).'),
      sub('O PVA recusou o arquivo'),
      p('Corrija no PVA, ou volte ao editor, corrija e baixe de novo. A [Conferência](#conferencia) costuma apontar a causa antes.'),
    ],
  },
  {
    id: 'limites',
    titulo: 'Limites conhecidos',
    grupo: 'referencia',
    resumo: 'Memória, perfis de arquivo, PVA como validador final, natureza da receita só na sessão.',
    blocos: [
      lista(
        '**Memória:** ~9,5 MB por mês; acima de 24 meses o navegador fica lento. Um ano por vez é o recomendado.',
        '**Perfil:** a apuração é recalculada para o regime não cumulativo e para o regime misto nas condições suportadas. Outros perfis carregam e podem ser editados com o bloco M original (ver [recusa](#apuracao-recusa)).',
        '**Leiaute:** o editor segue a versão 006 do leiaute (Guia Prático 1.35).',
        '**Caracteres:** o arquivo é gravado em ISO-8859-1; caractere fora disso sai como "?" e o aviso do download conta quantos.',
        '**Histórico:** até 200 ações ou ~150 MB para desfazer.',
        '**Natureza da receita** atribuída à mão e o histórico de desfazer valem só enquanto a aba estiver aberta.',
        '**O PVA é quem valida.**',
      ),
    ],
  },
  {
    id: 'sobre-ajuda',
    titulo: 'Tour guiado e este manual',
    grupo: 'referencia',
    resumo: 'Como reabrir o tour, o convite "O sistema mudou" e o compromisso de manter tour e manual em dia.',
    blocos: [
      lista(
        'O **tour guiado** abre sozinho na primeira visita. Para rever, abra **Ajuda → Tour guiado** e clique em **Iniciar tour**. Teclas: → ou Enter avança, ← volta, Esc fecha.',
        'Sem arquivo carregado, o tour explica cada passo em modo demonstrativo, sem destacar a tela.',
        'Quando o sistema muda, quem já viu o tour recebe um convite discreto, **"O sistema mudou: ver o que há de novo"**, que mostra só os passos novos.',
        'Este **Manual** fica em **Ajuda → Manual**: índice ao lado, busca no texto e um endereço para cada seção.',
      ),
      p('Tour e manual são atualizados junto com qualquer mudança de tela, rótulo, fluxo, opção ou comportamento fiscal. Se encontrar diferença, avise.'),
    ],
  },
];

/** Seções com comportamento em mudança: conferir no código ao integrar. */
export const SECOES_A_CONFERIR = SECOES.filter((s) => s.conferirAoIntegrar).map((s) => ({ id: s.id, titulo: s.titulo, oQue: s.conferirAoIntegrar! }));

// ---------------------------------------------------------------------------
// Cobertura: o que o sistema expõe → onde o manual fala disso.
// Os `Record<...>` fazem o `tsc` falhar quando aparece um tipo de linha, ação,
// modo de base ou opção de apuração novo sem lugar no manual. `documentacao.test.ts`
// confere que a seção existe e que o termo aparece no texto dela.
// ---------------------------------------------------------------------------

export interface Mencao {
  secao: string;
  /** Texto que precisa aparecer na seção (o rótulo que o usuário vê). */
  termo: string;
}

export const COBERTURA: {
  /** Abas do App.tsx (por id), lidas do código-fonte pelo teste. */
  abas: Record<string, Mencao>;
  /**
   * Tipos de linha: o teste percorre `TIPOS_LINHA_TODOS` do motor, e o `Record` faz o tsc acusar
   * tipo novo sem seção. O termo é o rótulo que a TELA mostra (`ROTULO_TIPO` de src/ui/formato.ts), que tem de aparecer na seção.
   */
  tiposLinha: Record<TipoLinhaTodos, Mencao>;
  acoes: Record<Acao['tipo'], Mencao>;
  modosBase: Record<ModoBaseForm, Mencao>;
  configApuracao: Record<keyof ConfigApuracao, Mencao>;
  /** Os critérios da apuração e os valores de resposta, lidos de `CRITERIOS` (src/core/apuracao/criterios.ts). */
  criterios: Record<IdCriterio, { secao: string; valores: string[] }>;
  /** Todo código de aviso conhecido → seção que o explica (o código precisa aparecer no texto). */
  avisos: Record<string, string>;
} = {
  abas: {
    documentos: { secao: 'grades', termo: 'Documentos' },
    cadastros: { secao: 'cadastros', termo: 'Cadastros' },
    regras: { secao: 'regras', termo: 'Regras' },
    apuracao: { secao: 'apuracao', termo: 'Apuração' },
    configuracoes: { secao: 'regime-0110', termo: 'Configurações' },
    'saldos-credores': { secao: 'apuracao-saldo', termo: 'Controle Saldo Credor' },
    conferencia: { secao: 'conferencia', termo: 'Conferência' },
    manual: { secao: 'sobre-ajuda', termo: 'Ajuda' },
    'bloco-m': { secao: 'apuracao', termo: 'Recálculo Apuração' },
    mensagens: { secao: 'apuracao', termo: 'Mensagens' },
    criterios: { secao: 'apuracao', termo: 'Critérios da apuração' },
    rateio: { secao: 'apuracao-0111', termo: 'Rateio (0111)' },
    'creditos-natureza': { secao: 'apuracao', termo: 'Créditos por Natureza' },
    'receitas-nao-tributadas': { secao: 'apuracao-natureza', termo: 'Receitas Não Tributadas' },
  },
  tiposLinha: Object.fromEntries(
    (
      [
        ['item', 'grades'],
        ['nota', 'grades'],
        ['nfce', 'grades'],
        ['frete', 'grades'],
        ['energia', 'grades'],
        ['f100', 'grades'],
        ['servico', 'servicos'],
        ['imobDepreciacao', 'imobilizado'],
        ['imobAquisicao', 'imobilizado'],
        ['participante', 'cadastros'],
        ['produto', 'cadastros'],
        ['conta', 'cadastros'],
        ['unidade', 'cadastros'],
      ] satisfies [TipoLinhaTodos, string][]
    ).map(([t, secao]) => [t, { secao, termo: ROTULO_TIPO[t] }]),
  ) as Record<TipoLinhaTodos, Mencao>,
  acoes: {
    tributacao: { secao: 'edicao-lote', termo: 'Alterar tributação' },
    definirCampo: { secao: 'edicao-lote', termo: 'Definir campo' },
    excluir: { secao: 'edicao-lote', termo: 'Excluir' },
  },
  modosBase: {
    manter: { secao: 'edicao-lote', termo: 'Não alterar a base' },
    'valor-item': { secao: 'edicao-lote', termo: 'Valor do item' },
    'valor-item-menos-desconto': { secao: 'edicao-lote', termo: 'Valor do item menos o desconto' },
    'valor-item-menos-desconto-menos-icms': { secao: 'edicao-lote', termo: 'Valor do item menos desconto e ICMS' },
    zero: { secao: 'edicao-lote', termo: 'Zero' },
    fixo: { secao: 'edicao-lote', termo: 'Valor fixo (digitar)' },
  },
  configApuracao: {
    saldoCredor: { secao: 'apuracao-saldo', termo: 'Saldo credor' },
    ordemUsoCredito: { secao: 'apuracao-saldo', termo: 'Ordem de uso do crédito' },
    prioridadeTiposCredito: { secao: 'apuracao-saldo', termo: 'Prioridade dos tipos de crédito' },
    preservarRetencaoCredito: { secao: 'apuracao-saldo', termo: 'Crédito guardado no original' },
    cfopNatBc: { secao: 'apuracao', termo: 'CFOP' },
    estornos: { secao: 'apuracao-estornos', termo: 'estorno' },
    receitaBruta0111: { secao: 'apuracao-0111', termo: 'variação da receita editada' },
    naturezasReceita: { secao: 'apuracao-natureza', termo: 'natureza da receita' },
    criteriosPorCnpj: { secao: 'apuracao-criterios', termo: 'por empresa (CNPJ)' },
  },
  // lidos do catálogo do motor: critério ou valor novo exige ORIENTACAO_CRITERIOS (o teste confere)
  criterios: Object.fromEntries(
    CRITERIOS.map((c) => [c.id, { secao: 'apuracao-criterios', valores: c.opcoes.map((o) => String(o.valor)) }]),
  ) as Record<IdCriterio, { secao: string; valores: string[] }>,
  avisos: Object.fromEntries(
    [
      'ASSINATURA', 'VERSAO_LEIAUTE', 'RETIFICADORA', 'SEM_0110', 'REGIME_CUMULATIVO', 'REGIME_MISTO', 'RATEIO_PROPORCIONAL',
      'ALIQ_UNIDADE', 'SEM_9999', 'LINHA_INVALIDA', 'REG_DESCONHECIDO', 'QTD_CAMPOS', 'HIERARQUIA', 'APURACAO_ORIGINAL',
      'CADASTRO_AUSENTE', 'CONTA_SEM_0500',
      'CRITERIOS_PENDENTES', 'APURACAO_REGISTRO_NAO_SUPORTADO', 'APURACAO_REGIME_NAO_SUPORTADO', 'APURACAO_SEM_0110', 'APURACAO_SEM_0111',
      'APURACAO_CFOP_SEM_NAT_BC', 'APURACAO_SEM_NAT_BC', 'APURACAO_QUANTIDADE', 'APURACAO_CST_03', 'APURACAO_CST_05',
      'APURACAO_APROPRIACAO_DIRETA', 'APURACAO_CREDITO_SUCESSAO', 'APURACAO_TIPO_CREDITO', 'APURACAO_COD_CONT', 'APURACAO_RATEIO_SEM_RECEITA', 'APURACAO_PRESUMIDO_AMBIGUO', 'APURACAO_CHAVE_REPETIDA', 'CHAVE_REPETIDA_CONSOLIDADA', 'RECEITA_NT_MANUAL',
      'APURACAO_MISTO_ALIQUOTA', 'APURACAO_MISTO_BASE_COMPARTILHADA', 'APURACAO_MISTO_BASE_PRESERVADA',
      'APURACAO_ERRO', 'APURACAO_INDISPONIVEL', 'APURACAO_SEM_ORIGINAL', 'APURACAO_ORIGINAL_INDISPONIVEL', 'SPED_FISCAL_TRIBUTACAO_PENDENTE', 'APURACAO_CREDITO_NAO_CONCILIADO', 'APURACAO_NAO_CONFERIDA',
      'ESTORNO_AUSENTE', 'ESTORNO_SEM_CREDITO', 'ESTORNO_AMBIGUO', 'NATUREZA_RECEITA_AMBIGUA', '0111_DESATUALIZADO',
      'SALDO_CREDOR_DIVERGENTE', 'SALDO_CREDOR_NAO_LEVADO', 'CREDITO_RETIDO', 'CREDITO_SO_COM_AJUSTE', 'CREDITO_NEGATIVO', 'CREDITO_ALIQ_DIFERENCIADA_NOVO',
      'CONTRIBUICAO_SO_COM_AJUSTE', 'CST01_ALIQ_DIFERENTE', 'RETENCAO_MAIOR_QUE_CONTRIBUICAO',
      'RECEITA_0900_PENDENTE', 'NATUREZA_RECEITA_PENDENTE', '0111_AJUSTADO', 'LACUNA_DE_MESES', 'PERIODO_REPETIDO', 'SALDO_PERIODO_FUTURO',
      'SALDO_TRANSF_OUTROS', 'M205_SEM_COD_REC', 'M205_VARIOS',
      'NAT_BC_CRED_AUSENTE', 'IMOBILIZADO_BASE', 'CST_ALIQUOTA_ZERO', 'DATA_ENTRADA_OBRIGATORIA', 'DATA_ENTRADA_ANTES_EMISSAO', 'CST_CREDITO_BASE_ZERO', 'CST_RECEITA_BASE_ZERO', 'NUMERO_INVALIDO',
      'REF_0150', 'REF_0190', 'REF_0200', 'REF_0400', 'REF_0500', 'OBRIGATORIO', 'VALOR_TRIBUTO', 'CST_CREDITO_SAIDA',
      'CST_RECEITA_ENTRADA', 'CFOP_OPERACAO', 'CFOP_SEM_NAT_BC', 'CHAVE_DV', 'DATA_PERIODO', 'VERIFICACAO_FALHOU',
    ].map((c) => [c, 'avisos']),
  ),
};

/** Texto puro da seção (sem marcação), para a busca e para os testes. */
export function textoDaSecao(s: Secao): string {
  const partes: string[] = [s.titulo, s.resumo];
  for (const b of s.blocos) {
    if (b.tipo === 'p' || b.tipo === 'subtitulo' || b.tipo === 'alerta') partes.push(b.texto);
    else if (b.tipo === 'lista' || b.tipo === 'passos') partes.push(...b.itens);
    else partes.push(...b.cabecalho, ...b.linhas.flat());
  }
  return partes.join('\n').replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\(#[^)]+\)/g, '$1');
}
