# Editor SPED Contribuições: instruções do projeto

Este arquivo é a fonte única das regras do projeto, para qualquer pessoa ou ferramenta de IA
(Codex/ChatGPT, Claude, Copilot...). Leia inteiro antes de alterar. O `CLAUDE.md` só aponta para cá:
não duplique regra nos dois.

Editor web estático (Vite + React + TypeScript, sem servidor) dos arquivos da EFD-Contribuições
(PIS/COFINS). Quem usa são contadores, não programadores: tela, manual, mensagens e comentários
em português do Brasil, sem jargão de programação na tela. O PVA continua validando e transmitindo;
não prometa na tela o que só o PVA faz.

## Como trabalhar: a IA faz tudo

Quem pede as alterações são **pessoas iniciantes, não técnicas**: não sabem usar git, terminal nem
programação. Você (a IA) executa tudo do começo ao fim. Não peça para a pessoa rodar comando, editar
arquivo, resolver conflito ou entender mensagem de erro. Só peça o que só ela pode fazer (entrar na
conta do GitHub, aprovar uma instalação), com um passo a passo simples.

### 1. Antes de alterar: garantir que está atualizado (sempre, a cada pedido novo)

```bash
git status
git fetch origin
git status -sb       # "atrás"/"behind" = está desatualizado
```

- **Atrás, sem alteração local:** `git pull --ff-only` e só então comece.
- **Com alteração local não salva:** não descarte. Veja o que é; `git stash -u`, atualize,
  `git stash pop` e confira que voltou. Não sabe de quem é? Pergunte em linguagem simples.
- **À frente e atrás ao mesmo tempo:** `git pull --rebase`. Conflito: resolva mantendo o trabalho dos
  dois lados; se um exigir desistir do outro, explique a diferença sem jargão e pergunte qual vale.
- **O `package-lock.json` mudou ou não existe `node_modules`:** `npm ci`.
- **Não conseguiu atualizar** (sem internet, sem acesso): pare e avise. Não altere versão antiga.

### 2. Fazer a alteração

- Entenda o pedido pelo que a pessoa quer conseguir. Se houver dúvida que muda o resultado, faça
  **uma** pergunta curta, com opções e a sua recomendação. O resto, decida.
- Mude só o que foi pedido, mais o que as regras deste arquivo exigem (tour, manual, versões, carimbo).
- Antes de pôr a mão, veja em "Qual modelo usar" se o serviço é leve o bastante para um subagente menor.
- **Pedido que muda número fiscal** (base, alíquota, CST, crédito, apuração, saldo): antes de fazer,
  explique em uma frase o que muda no arquivo que vai para a Receita e espere um "sim". Não invente
  regra fiscal: sem fonte (Guia Prático ou a pessoa responsável), não faça.
- Se a ideia for ruim ou confundir quem usa, diga antes, com o motivo e uma alternativa.

### 3. Conferir, enviar e confirmar

1. Rode os comandos de "Antes de todo commit" e corrija o que falhar.
2. Rode `git fetch origin` de novo: se alguém enviou algo nesse meio-tempo, atualize e rode os testes outra vez.
3. Adicione os arquivos **pelo nome** (não use `git add -A` nem `git add .`) e confira a lista: nenhum
   `.txt`, `.zip`, planilha, XML ou PDF de cliente. O repositório é **público**.
4. Faça o commit com mensagem clara em português e envie.
   - Tela, texto, tour, manual, skill: pode ir direto na `main`.
   - **`src/core` (cálculo):** sem teste com arquivo real de cliente, abra um pull request e informe a pendência ao Jonathan. O merge na `main` pode seguir sem essa amostra mediante autorização explícita do responsável, desde que o build, a checagem de tipos e todos os testes disponíveis passem. Registre no PR os testes que ficaram pendentes e o motivo.
5. Acompanhe a publicação no GitHub Actions até terminar. Falhou? Corrija e envie de novo.
6. Diga à pessoa, em poucas linhas e sem jargão: o que mudou, se já está no ar, o link
   (https://jckzti.github.io/editor-sped-contribuicoes/) e o que ela deve olhar para conferir.
   Se a página parecer antiga, peça para recarregar com Ctrl+F5 (Cmd+Shift+R no Mac).

### Nunca

- `git push --force`, `git reset --hard`, apagar branch ou descartar trabalho de outra pessoa.
- Pular, apagar ou afrouxar teste, ou tirar o `npm test` da publicação.
- Dizer que está pronto sem ter rodado os testes e visto a publicação terminar.

### Se a sua ferramenta não roda comandos (ex.: ChatGPT no navegador)

Você não consegue cumprir os passos acima. Diga isso logo no começo e oriente a usar uma ferramenta
que trabalhe na pasta do projeto (Codex ou Claude Code). Não entregue código para a pessoa colar.

## Qual modelo usar (e quando instanciar um subagente menor)

A sessão roda no **Sol**, que é o padrão do projeto. Não mate formiga com bazuca: quando o serviço for
leve, o agente principal **instancia um subagente no modelo menor**, entrega o serviço inteiro a ele e
só confere o resultado. O principal continua custando o preço do Sol, mas a maior parte do gasto
(achar o arquivo, editar, rodar os testes e ler a saída) passa a ser cobrada no preço do menor.

Os nomes abaixo são do Codex, onde o projeto costuma ser editado. Em outra ferramenta, aplique a mesma
ideia com os modelos dela.

| Nível | Modelo no Codex | Custo perto do Sol | Para quê |
|---|---|---|---|
| Leve | `gpt-6-luna` | cerca de 20 vezes menor | Serviço claro, pequeno e mecânico |
| Visual | `gpt-6.1-terra` | metade | Olhar a tela no navegador e conferir como ficou |
| Padrão | `gpt-6.2-sol` | referência | O dia a dia: entender o pedido, decidir, revisar e enviar |
| Pesado | `gpt-6.2-astra` | 4 vezes maior | Só a parte difícil, quando o Sol não der conta |

Conferido em 11/12/2026 na [tabela de créditos da OpenAI](https://help.openai.com/en/articles/20001106-codex-rate-card-2)
e na [documentação de subagentes do Codex](https://learn.chatgpt.com/docs/agent-configuration/subagents).

### Exemplos

- **Leve (Luna):** trocar cor, tamanho, espaçamento, ícone ou alinhamento de botão, etiqueta ou tabela;
  corrigir erro de digitação; trocar um texto da tela em todos os lugares quando o texto novo já está
  decidido; renomear algo sem mudar o comportamento; descobrir em que arquivo fica uma tela ou um botão;
  rodar `typecheck`, `test` e `build` e resumir o que falhou; acompanhar a publicação no GitHub Actions.
- **Visual (Terra):** abrir o sistema no navegador e conferir a tela depois de uma mudança (alinhamento,
  tela estreita, antes e depois); reproduzir um problema de aparência que a pessoa descreveu.
- **Padrão (Sol), sem delegar para baixo:** tela ou fluxo novo; mudança de comportamento; erro que exige
  investigar; escrever o conteúdo do manual e do tour; resolver conflito do git; decidir o que perguntar
  à pessoa; **tudo em `src/core`** e todo pedido que muda número fiscal; a conferência final e o envio.
- **Pesado (Astra), como subagente só da parte difícil:** mudança grande no motor de apuração que mexe em
  vários registros de uma vez; erro que o Sol tentou resolver duas vezes e não conseguiu; segunda opinião
  sobre uma mudança fiscal antes do pull request. Nunca como padrão da sessão.

Na dúvida entre dois níveis, fique no maior: refazer custa mais do que a diferença de preço.

### Como delegar

1. O principal faz o passo 1 (atualizar o projeto), entende o pedido e escolhe o nível.
2. Ao instanciar o subagente, **diga o modelo pelo nome** (por exemplo: "subagente no modelo `gpt-6-luna`,
   esforço `high`"). Sem isso ele herda o modelo do principal e não economiza nada.
3. O subagente não viu a conversa. O pedido a ele leva tudo: o que mudar, em quais arquivos ou telas, as
   regras deste arquivo que valem para o caso (tour, manual, versões, carimbo), os comandos de "Antes de
   todo commit" e o que devolver (arquivos alterados e resultado dos comandos). Ele **não** faz commit
   nem push.
4. O principal lê o `git diff` e o resultado dos testes e é ele quem envia (passo 3). A responsabilidade
   pelo que vai ao ar continua sendo do principal.
5. O subagente errou ou se enrolou: tente uma vez de novo com instrução melhor. Errou de novo, o principal
   faz. Vaivém gasta mais do que economiza.
6. Entregue o serviço inteiro. Delegar só a troca de uma linha e fazer o resto no principal não economiza.

Se a própria sessão foi aberta num modelo menor que o Sol e o pedido não é do nível leve, avise a pessoa
antes de mexer e peça para trocar para o Sol.

### Modelos novos

Modelos novos aparecem com frequência. Em cada família (Luna, Terra, Sol, Astra), use a versão mais nova
que a ferramenta oferecer. Viu uma mais nova que a da tabela? Use-a e atualize a tabela e a data na mesma
alteração. Não chute nome de modelo: confira na lista da ferramenta (no Codex, o seletor de modelo ou o
arquivo `~/.codex/models_cache.json`).

## Antes de todo commit (obrigatório)

Push na `main` **publica o site** para os usuários. Antes de commitar, rode e confira que passaram:

```bash
npm ci               # só na primeira vez na máquina ou quando o package-lock.json mudar
npm run typecheck
npm test
npm run build
```

- Teste falhou: leia a mensagem (ela diz o que fazer) e corrija a causa. Não apague, pule nem afrouxe teste.
- Não conseguiu rodar os comandos no seu ambiente: diga isso claramente a quem pediu e não envie para a `main`.
- A publicação roda os testes e é barrada se algum falhar. Ela não tem o arquivo real de cliente,
  então a prova byte a byte do motor só roda em máquina que tenha a amostra. Se a amostra faltar, siga a regra de autorização explícita acima.
- Trocar um **texto** da tela também conta como mudança de rótulo. Procure o texto antigo no projeto
  inteiro (`git grep`), inclusive versões curtas do mesmo rótulo, e troque em todos os lugares.

## Regra: tour e manual mudam junto com o sistema

Toda mudança de **tela, rótulo, fluxo, opção ou comportamento fiscal** atualiza, **na mesma
alteração**:

1. **Tour** (`src/ui/ajuda/passosTour.ts`): os passos que citam o que mudou. Se o roteiro mudou,
   suba `VERSAO_TOUR` e escreva `NOVIDADES[<versão nova>]` (resumo + ids dos passos): é o que
   aparece no convite "O sistema mudou: ver o que há de novo".
2. **Manual** (`src/ui/ajuda/conteudoManual.ts`): a seção que fala disso, e suba `VERSAO_MANUAL`.
   Aviso novo vai na tabela da seção `avisos` e em `COBERTURA.avisos`; opção, modo de base, tipo de
   linha ou aba nova vai em `COBERTURA`. Escreva só o que você conferiu no código.
3. **Âncoras**: elemento citado pelo tour tem `data-tour="..."`. Não remova nem mova sem ajustar o passo.
4. **README.md** e **`skill/sped-importar-documentos/SKILL.md`**, se mudou o que eles dizem
   (como usar, limites, formato do pacote de importação).
5. Depois de revisar, regrave o carimbo:
   `ATUALIZAR_CARIMBO=1 npx vitest run src/ui/ajuda/documentacao.test.ts`

`npm test` falha quando a documentação fica para trás: âncora do tour que sumiu; aba, tipo de linha,
modo de base, opção de lista, chave de `ConfigApuracao` ou código de aviso sem explicação no manual;
rótulo do manual diferente da tela; roteiro mudado sem subir `VERSAO_TOUR`; superfície da tela mudada
sem revisão. **Não regrave o carimbo para calar o teste sem revisar o texto.** Os códigos de aviso
são lidos de `src/core` nos formatos `codigo: 'X'`, `erro('X', ...)` e `aviso('nivel', 'X', ...)`:
use um deles.

Se **qualquer** texto de `passosTour.ts` mudou (mesmo uma palavra), o item 1 exige subir `VERSAO_TOUR`.

Checklist curto: passo do tour? seção do manual? `data-tour`? versões? README/SKILL? carimbo? `npm test`?

### Mapa: onde mexeu → o que revisar

| Arquivos | Passos do tour | Seções do manual |
|---|---|---|
| `ui/Carregar.tsx`, `ui/useSessao.ts`, `core/leitor.ts`, `core/sessao.ts` | `carregar` | `carregar`, `privacidade`, `limites`, `avisos` |
| `ui/App.tsx` (barra, abas, baixar), `ui/baixar.ts` | `carregar`, `salvar-regra`, `cadastros`, `baixar`, `manual` | `o-que-e`, `baixar-pva`, `desfazer`, `sobre-ajuda` |
| `ui/TelaDocumentos.tsx`, `ui/Grade.tsx`, `ui/ConstrutorFiltros.tsx`, `ui/filtros.ts`, `ui/celulas.ts`, `ui/formato.ts`, `core/linhas.ts` | `tipo-linha`, `filtrar`, `selecionar-tudo`, `salvar-regra` | `grades` |
| `ui/PainelLote.tsx`, `ui/FormulariosAcao.tsx`, `ui/Previa.tsx`, `ui/acoes.ts`, `core/edicao.ts` | `alterar-tributacao`, `previa` | `edicao-lote`, `avisos` |
| `ui/TelaRegras.tsx`, `core/regras.ts` | `salvar-regra` | `regras` |
| Serviços e imobilizado (`core/linhas.ts`, `core/imobilizado.ts`, `ui/formato.ts` `ROTULO_TIPO`) | `tipo-linha` | `servicos`, `imobilizado`, `grades` |
| Cadastros (aba Cadastros, `core/cadastros.ts`) | `cadastros` | `cadastros` |
| `ui/ImportarDocumentos.tsx`, `core/importar.ts`, `core/xmlNfe.ts`, `core/importacao.tipos.ts` | — | `importar` (+ README, SKILL.md) |
| `ui/CriteriosApuracao.tsx`, `ui/criterios.ts`, `core/apuracao/criterios.ts` (catálogo `CRITERIOS`) | `criterios` | `apuracao-criterios`, `apuracao-saldo`, `apuracao-0111` (+ `ORIENTACAO_CRITERIOS`) |
| `ui/TelaApuracaoAba.tsx`, `ui/TelaApuracao.tsx`, `ui/apuracaoUi.ts`, `core/recalcular.ts`, `core/apuracao/**` | `recalcular`, `antes-depois` | `apuracao*`, `avisos` |
| `ui/TelaConferencia.tsx`, `core/validar.ts`, `core/edicao.ts` (diferenças, reverter) | `conferencia` | `conferencia`, `avisos` |
| `core/operacao.ts` (histórico) | — | `desfazer`, `limites` |
| `ui/preferencias.ts`, `ui/ajuda/memoriaTour.ts` (o que vai para o `localStorage`) | — | `privacidade` |

## O que mais saber

- **Dados de cliente nunca saem da máquina nem entram no projeto.** Os `.txt` reais ficam na raiz
  ou em `amostras/`, fora do versionamento (`.gitignore`); os testes que dependem deles são pulados
  quando não existem (`core/amostra.ts`). Não copie trechos reais para testes, fixtures, skill,
  notas ou mensagens. O `localStorage` guarda só preferências, regras salvas e a versão vista do tour.
- **Prova real do motor (não pode regredir):** arquivo não editado sai byte a byte igual
  (`core/leitor.test.ts`, `core/apuracao/apuracao.test.ts`), e desfazer volta byte a byte
  (`core/motor.test.ts`). Toda mudança em `src/core` roda esses testes.
- **O motor recusa em vez de errar:** perfil que ele não sabe apurar mantém o bloco M como veio, com
  aviso de nível erro (`core/apuracao/perfil.ts`). Não troque recusa por palpite.
- **Comandos:** `npm run dev` (http://localhost:5173), `npm test`, `npm run typecheck`, `npm run build`.
  A ajuda tem uma página de teste só em desenvolvimento: `/src/ui/ajuda/demo.html`.
