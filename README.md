# Editor SPED Contribuições

Editor de arquivos da EFD-Contribuições (SPED PIS/COFINS) que roda inteiro no navegador.
Serve para fazer, em lote e em vários meses de uma vez, a edição que hoje é feita documento
a documento dentro do PVA: alterar a tributação de itens, excluir e incluir itens e notas.
O arquivo gerado vai para o PVA apenas para validar e transmitir.

**Nada sai da máquina.** Os arquivos são lidos e guardados localmente pelo navegador (IndexedDB);
não existe servidor nem upload. A sessão continua disponível ao fechar e reabrir o navegador.

## Como usar

1. Adicione os arquivos `.txt` da EFD-Contribuições; eles ficam separados por empresa e período neste navegador.
2. Escolha uma empresa, marque os períodos que vai trabalhar e clique em **Abrir períodos**. A biblioteca também permite excluir períodos selecionados ou todos os períodos de uma empresa, após confirmação.
3. Nas grades (itens, notas, fretes, energia, outras operações), filtre, selecione e edite.
   Uma edição aplicada vale para todos os meses carregados que atendem ao filtro.
4. Confira a aba **Apuração**: ela mostra, mês a mês, o antes e o depois de crédito,
   débito e valor a recolher.
5. Baixe os arquivos corrigidos (um `.zip` com todos os meses abertos) e importe no PVA.

### Tour guiado e Manual

Na primeira visita, um **tour guiado** mostra o caminho de ponta a ponta (carregar, filtrar,
selecionar, alterar com prévia, salvar como regra, recalcular, conferir, baixar); o botão
**Tour guiado** reabre. A aba **Manual** explica cada tela, opção e aviso, com busca.
Os dois ficam em `src/ui/ajuda/`.

**Regra do projeto:** toda mudança de tela, rótulo, fluxo, opção ou comportamento fiscal atualiza
o tour (`passosTour.ts`, subindo a versão) e o manual (`conteudoManual.ts`) na mesma alteração.
O `npm test` falha quando eles ficam para trás. Detalhes e checklist em [`AGENTS.md`](AGENTS.md).

### Incluir documentos que não estão no arquivo

Use **Incluir** em Documentos para lançar notas fiscais de mercadorias, itens, notas de serviço e operações F100, ou em Cadastros para incluir participantes e produtos. O formulário permite selecionar cadastros existentes ou criar os necessários antes de confirmar.

Em **Cadastros → Participantes (0150)**, use **Importar planilha própria** para mapear seu Excel e incluir ou atualizar cadastros por CNPJ do estabelecimento, período e código do participante.

Em **Cadastros → Produtos e serviços (0200)**, use **Importar planilha própria** com uma linha por item. Informe o CNPJ do estabelecimento, o período e o código do item. Se informar unidade de inventário, use o código do 0190 do mesmo estabelecimento e período.

Em **Cadastros → Unidades Medida (0190)**, inclua unidades manualmente, exporte ou importe pelo Excel e importe unidades do SPED Fiscal por estabelecimento e período. Em **Importar planilha própria**, mapeie CNPJ, período, código e descrição. Para duplicidades no mesmo destino, prevalece a primeira ocorrência válida.

Em **Cadastros → Plano de Contas (0500)**, **Importar planilha própria** usa o CNPJ de um estabelecimento e o período para localizar a escrituração. Dentro dela, a identificação da conta usa código, data de inclusão ou alteração e referencial, quando houver.

Em **Cadastros → Plano de Contas (0500)**, inclua contas manualmente, exporte ou importe pelo Excel e importe o 0500 de arquivos do SPED Fiscal com período e estabelecimento compatíveis.

Em **Cadastros**, **Importar do SPED Fiscal** inclui os códigos de participantes (0150) e itens (0200) que faltam no mesmo período e estabelecimento. A coluna **Origem** mostra como o cadastro entrou. Após confirmar, use **Baixar relatório Excel** para obter a lista de inclusões.

Em **Documentos → NFC-e (C175)**, inclua registros analíticos de uma NFC-e que já esteja aberta no C100, modelo 65. Exporte todas as colunas para Excel e reimporte alterações ou preencha a folha **Novos C175** para inclusões. Em **Importar planilha própria**, escolha **Somente C175** para detalhar notas já escrituradas ou **C100 + C175 na mesma linha** para incluir ou alterar também o cabeçalho. Mapeie uma linha por C175. Use CNPJ, período e chave da NFC-e como texto para localizar o C100, e CFOP, CST e alíquotas para identificar o detalhamento.

Em **Itens de Nota (C170)**, **Importar planilha própria** pode mapear automaticamente os campos pelos cabeçalhos de um Excel externo e permite editar e incluir C100/C170 no mesmo lote. As situações 02, 04 e 05 incluem somente o C100. Na prévia, corrija cadastros pendentes ou autorize a importação dos itens aptos com essas pendências, inclusive COD_ITEM vazio ou sem cadastro, que fica destacado em vermelho até a correção. Ao concluir, baixe o relatório de alterações, inclusões, recusas e cadastros pendentes.

Em **Serviços (A100)**, o mesmo botão importa A100, A170 e, quando houver, A110, A111 e A120 na mesma linha da folha **Principal**. Use um par de número e origem para cada processo A111. Informe cada complemento uma vez por nota. Se o arquivo tiver folhas separadas para os complementos, use **Tipo de folha**.

Em **Energia (C500)**, use **Importar planilha própria** e mapeie C500, C501 (PIS/Pasep) e C505 (Cofins) na mesma linha da folha **Principal**. Mapeie um par de colunas de número e origem para cada processo C509 na mesma linha, quando houver. Use **Tipo de folha** para complementos em folhas separadas, mantendo os pares novos na mesma ordem. A chave de acesso deve ser texto no Excel. O valor dos itens do C501 e do C505 é arredondado para duas casas decimais.

Em **Fretes (D100)**, **Importar planilha própria** permite mapear D100, D101 e D105 na mesma linha da folha **Principal**. Mapeie um par de colunas de número e origem para cada processo D111 na mesma linha, quando houver. Use **Tipo de folha** se os complementos estiverem em folhas separadas. O valor total do D100 e o valor dos itens do D101 e do D105 são arredondados para duas casas decimais. Confira na prévia o pareamento de D101 e D105 por natureza do frete, independentemente da ordem na planilha.

Em **Outras operações (F100)**, use uma linha por operação e o Identificador do editor para alterações. Um identificador vazio ou sem correspondência propõe inclusão, que precisa de confirmação na prévia. Informe os números e as origens dos processos F111 na mesma linha do F100.

O mesmo fluxo está disponível em **Imobilizado: depreciação (F120)**, com uma linha por lançamento e pares de número e origem para os processos F129 na mesma linha. Em **Imobilizado: aquisição (F130)**, use uma linha por aquisição e mapeie nela os pares de número e origem dos processos F139. Nos dois registros, a prévia propõe alteração quando localiza o identificador no estabelecimento e período, e inclusão quando ele está vazio ou sem correspondência.

Na planilha própria de **Itens de Nota (C170)**, notas canceladas (02 e 03) ou inutilizadas (05) são escrituradas como C100 sem filhos. A prévia pede confirmação para converter uma nota existente.

Em **Notas (C100)** ou **Itens de Nota (C170)**, use **Importar do SPED Fiscal** para trazer C100/C170 do TXT ICMS/IPI sem duplicar notas. Em **Fretes (D100)**, o mesmo botão importa CT-e contratados (D100) e deixa D101/D105 pendentes de preenchimento. Em **Energia (C500)**, importa contas de entrada (C500) e deixa C501/C505 para preenchimento. O editor inclui os cadastros 0150 e 0200 faltantes por código no estabelecimento e período, e marca em vermelho as linhas com pendência. Selecione um ou mais TXT. A prévia avisa quais arquivos não correspondem a um período e estabelecimento em aberto. Use **Baixar relatório Excel** junto ao arquivo desejado para obter os registros incluídos e as recusas com motivo, sem duplicatas. Dados incompletos de PIS ou Cofins impedem o recálculo até o preenchimento.

Nas abas **Documentos** e **Cadastros**, use **Exportar Excel** e **Importar de Excel** para editar a planilha e aplicar as mudanças com prévia. A planilha inclui todas as colunas do tipo selecionado, inclusive as ocultas na tela. O arquivo de Documentos traz abas para incluir notas e itens. O de Cadastros traz uma aba para novos participantes ou produtos, conforme o tipo selecionado. Para editar linhas existentes, mantenha a sessão aberta entre a exportação e a importação.

O editor importa um JSON no formato "pacote de importação"
(contrato em `src/core/importacao.tipos.ts`, JSON Schema em `public/sped-import.schema.json`).
Para transformar o que o cliente mandou (planilha, XML de NF-e, PDF) nesse formato, use a skill
`skill/sped-importar-documentos` dentro do Claude Code, na máquina de quem vai fazer o trabalho.

## Pedir uma alteração no sistema

Não é preciso saber programar. Abra a pasta do projeto no Codex ou no Claude Code e escreva o que
você quer, com as suas palavras. A IA atualiza o projeto, faz a alteração, testa, envia e avisa
quando estiver no ar; as regras que ela segue estão no [`AGENTS.md`](AGENTS.md). Nunca coloque
arquivos de cliente nas mensagens nem peça para enviá-los: o repositório é público.

## Rodar localmente

```bash
npm install
npm run dev
```

## Publicar (de graça)

O build gera um site estático em `dist/`, com caminhos relativos: funciona em qualquer
hospedagem, inclusive em subpasta.

```bash
npm run build
```

Depois publique a pasta `dist/` em GitHub Pages, Cloudflare Pages, Netlify ou qualquer
servidor de arquivos. Também funciona abrindo o `index.html` a partir de um servidor local
simples (`npx serve dist`).

## Limites conhecidos

- **Memória**: cada mês ocupa cerca de 9,5 MB. Doze meses usam ~115 MB, sem problema.
  Sessenta meses chegam a ~570 MB, o que funciona em um computador com folga de memória,
  mas deixa o navegador lento. O recomendado é trabalhar um ano por vez.
- **Perfil de arquivo suportado**: escrituração do regime não cumulativo ou do regime misto
  com receitas nas alíquotas básicas do CST 01 ou com enquadramento inequívoco de CST 02
  no bloco M original. A divisão da base de crédito entre regimes pode ser mantida quando
  os dados de crédito, estorno e rateio aplicável continuam iguais. Inclui documentos
  informados item a item (C100/C170), vendas por NFC-e (C175), fretes (D100), serviços de transporte
  do resumo diário (D200/D201/D205), energia (C500) e outras operações (F100).
  Arquivos com outros registros que afetam a apuração e ainda não são suportados são
  carregados e podem ser editados, mas a apuração do bloco M não é recalculada: o editor
  avisa e mantém o bloco como veio.
- **O PVA é quem valida.** O editor faz conferências próprias para evitar erro óbvio, mas
  a palavra final sobre o arquivo é sempre do PVA.

## Estrutura

- `src/core/` — leitura e gravação do arquivo, modelo de registros, edição, regras em lote,
  cadastros, contadores, importação e validações.
- `src/core/apuracao/` — recálculo do bloco M (créditos, contribuições, ajustes) e do
  bloco 1 (saldo de créditos entre meses).
- `src/core/leiaute.json` — leiaute dos 203 registros, extraído do Guia Prático v1.35.
- `src/ui/` — interface.
- `skill/` — skill de conversão de documentos do cliente para o formato de importação.
