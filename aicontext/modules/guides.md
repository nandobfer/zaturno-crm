# Guias de primeiros passos (ZC-24)

Guia por **padrão de rota** autenticada (`/{empresa}/dashboard`, `/administracao/integracoes/{id}`…), falado pelo
**agente assistente** (nome configurado em `ai_feature_settings`, uso `assistant`; marca `AssistantMark`), com realce dos
elementos da tela sem escurecer nem bloquear nada. Código em `src/features/guides/`, card da integração em
`src/features/integrations/components/guides/`, rotas em `src/app/api/guides/**` e `src/app/api/integrations/guides/**`.

## Regras de negócio

- **Um guia por tela**: índice único parcial `{ rota }` com `arquivado: false`. Arquivar libera a tela; desarquivar
  com a tela ocupada → 409 `GUIDE_ROUTE_TAKEN`. Guia novo nasce **inativo**, com rascunho de 1 passo.
- **Aparece uma vez por pessoa** (qualquer empresa, qualquer dispositivo): `guide_views { userId, guideId, versaoVista }`.
  Abre sozinho quando não há registro, ou quando a versão ativa tem `reexibir` e é **maior** que a vista
  (`shouldAutoShow`). Reativar uma versão antiga nunca reexibe. "Já viu" é gravado ao abrir o painel de fato
  (`POST /api/guides/{id}/aberto`), não em prefetch. Não existe "Não mostrar de novo".
- **O guia é uma sessão do assistente** (`assistant_sessions.tipo = "guia"`, `guiaId`, índice único parcial
  `{ userId, guiaId }`): título = título do guia, selo "Guia" na lista, não renomeável. Excluir a sessão não reexibe o
  guia (o "já viu" fica fora da sessão). Sessões de guia inativo ou arquivado saem da lista. Abrir pela lista leva à
  tela do guia (slug atual; tela global → caminho direto; tela de empresa fora de um CRM → aviso) e abre no 1º passo
  da versão ativa (`GET /api/guides/{id}`).
- **Fecha só por X, Esc ou Concluir** — nunca por clique fora (decisão do dono). Botão de ação navega **sem fechar**:
  o destino com guia ativo assume no passo 1; sem guia, o atual continua no mesmo passo. Navegando com o guia aberto
  para uma tela cujo guia a pessoa ainda não viu, o painel troca para ele.
- **Pular quando o elemento não está na tela** (`pularSemAlvo`): o passo some e o progresso ("2 de 5") conta só os
  exibidos (abas do dashboard que dependem do perfil). Sem a opção, o passo fica só com o texto.
- **Elemento ausente**: depois da espera curta (~2,5 s, `MutationObserver`), se a pessoa tem a permissão do elemento e
  o passo não pula, o navegador avisa `POST /api/guides/{id}/alvos-ausentes` (uma vez por versão e elemento por aba;
  só elementos da versão ativa contam; relatos simultâneos somam numa entrada só). O editor mostra o selo âmbar
  "Elemento não encontrado" e o aviso com os passos. A espera vale por tela e o painel só abre (e grava "já viu")
  com o status do assistente carregado.
- **Guia aberto fora da sua tela** (a pessoa navegou com ele aberto para uma tela sem guia novo): os passos exibidos
  ficam como estavam na tela do guia (o "pular" não é refeito) e os passos com elemento daquela tela mostram só o
  texto; nada é dado como ausente, exceto elementos da moldura (menu, botão do assistente).
- **Editor e mudanças do servidor**: o formulário só recomeça ao trocar de guia. Mudança só de revisão (ligar o
  guia) não mexe no que está sendo editado; conteúdo novo no servidor acompanha o formulário sem edição pendente e,
  com edição pendente, vira o aviso "Este guia mudou enquanto você editava" com "Carregar o que está salvo".
- **Versões imutáveis** (`guide_versions`, `{ guideId, versao }` único), rascunho **no servidor** com revisão otimista
  (`rev`; divergente → 409 `VERSION_CONFLICT`). Publicar conteúdo igual ao vigente → 400 `GUIDE_UNCHANGED`.
  "Tornar ativa" **reativa a própria versão** (sem criar outra), auditada de/para. Ativar exige versão publicada
  (400 `GUIDE_NOT_PUBLISHED`). Guia arquivado só aceita desarquivar.
- **Validação na publicação e no rascunho**: todo elemento destacado existe no catálogo e vale para a tela do guia ou
  para a moldura (menu, botão do assistente) → senão 400 `GUIDE_TARGET_OUTSIDE_ROUTE`; todo destino de botão é tela do
  catálogo.

## Conteúdo (`guideContentSchema`, o mesmo na API e no formulário)

Título do guia ≤ 80; 1–15 passos; por passo: título ≤ 60, texto ≤ 280 (aceita `{{agente}}`), 0–5 elementos sem
repetição (a ordem é a do realce: "1", "2"), `pularSemAlvo`, 0–3 botões (rótulo ≤ 40, destino = padrão do catálogo,
complemento de query `?a=b` ≤ 120). Notas da versão ≤ 500.

## Catálogos (fonte única)

- **Rotas** (`catalog/routes.ts`): toda tela logada com o shell e o FAB do assistente (`/{empresa}/…`, `/inicio`,
  `/perfil`, `/assinar`, `/administracao/**`). Fora: públicas, entrada, `/aprender`, redirecionamentos e catch-alls.
  `matchGuideRoute(pathname)` (`utils/route-match.ts`): 1º segmento não reservado vira `{empresa}`, estático vence
  dinâmico. Um teste compara o catálogo com os `page.tsx` reais.
- **Abas com caminho próprio** (`catalog/tab-routes.ts`, ZC-27): cada tela converte as abas em segmentos do caminho
  (`/{empresa}/configuracoes/whatsapp`, `/{empresa}/configuracoes/whatsapp/templates`), e `TAB_ROUTE_GROUPS` declara,
  por página `[aba]`/`[secao]`, o `base`, o `reserva` (o guia da tela) e as abas. `TAB_GUIDE_ROUTES` entra no catálogo
  como **uma rota por aba**; `guideRouteChain(padrao)` devolve `[aba, tela]` para o guia da tela valer de reserva em
  todas as abas dela, e `screenKeyOf(pathname)` corta os segmentos de aba para o `AppShell` não remontar a página ao
  trocar de aba. `isOnGuideRoute(pathname, rota)` decide se o guia aberto é desta tela. Detalhes das telas convertidas
  em [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
  **O catálogo é lido pelo servidor** (`schemas.ts` → `routes.ts` → `tab-routes.ts`), então as listas de abas que
  ele importa moram em **módulos puros** (`*-filters.ts`, `constants.ts`, `utils/*-tabs.ts`), nunca em arquivo
  `"use client"`: o export de um módulo de cliente vira referência de cliente e o build falha em "Collecting page
  data" (`urlFilterCodecs.string is not a function`). O teste
  `__tests__/app/client-bundle-boundary.test.ts` barra módulo `"use client"` na cadeia.
- **Elementos destacáveis** (`catalog/targets.ts`): `{ id, rota | shell, caminho legível, permissoes?, abridor? }`,
  no DOM como `data-guide="<id>"` (`guideTarget(id)`). Os do menu e as abas do dashboard e do cadastro da empresa são
  gerados das mesmas constantes da tela (`COMPANY_NAV`, `ADMIN_NAV`, `TAB_PERMISSION`, `COMPANY_TABS`). O `abridor`
  forma a cadeia item → seção → área do menu → botão do menu no celular. Um teste exige que cada id estático esteja
  marcado no código. ZC-37: `whatsapp.numeros.cadastrar`, `.ativo` e `.detalhes` (Configurações › WhatsApp › Números
  da empresa, sub-aba `numeros` — antes `numero`), `atendimento.nova-conversa.numero` e `campanhas.whatsapp.numero`.
  Guia publicado de Configurações › WhatsApp que cite "Número da empresa" ou a troca de número precisa de versão nova
  (avaliar pela integração Guias; não publicado nesta entrega).

## Realce (`highlight/`)

- `resolveTarget`: elemento visível (área > 0 e sem ancestral `hidden`/`aria-hidden`/`inert`), senão o 1º abridor
  visível da cadeia ("Abra aqui"), senão ausente. Quando o elemento aparece, o realce passa do abridor para ele.
- `HighlightLayer`: portal **`pointer-events: none`**, contorno de 2 px na cor da marca, brilho, pulso discreto e a
  ordem numerada; sem máscara, sem travar o `body`, sem `inert`. Rola suavemente até o 1º elemento (instantâneo com
  movimento reduzido) e mostra uma seta na borda quando ele sai da vista. Camada `z-popover` (`--sp-layer-*`).
- `FloatingSurface` + `panelPlacement`: painel não modal ao lado do elemento sem cobri-lo; elemento pequeno, sem espaço
  ou tela < 768 px → fixo no canto/faixa que não cobre o elemento. No computador, o painel do guia tem a largura e a
  altura máxima da integração Guias (`GET /api/guides/janela`, padrão 440 × 560 px), buscadas junto do status do
  assistente: o guia só abre (e grava "já viu") depois dessa resposta, para nascer no tamanho certo; a conversa aberta pelo campo do
  rodapé ocupa a altura toda. A legenda do agente continua com 360 px.
- `useHighlightTargets` acompanha os alvos em duas tarefas: a **posição** é relida a cada quadro enquanto o realce
  está aberto (pega rolagem, resize, deslocamentos sem mudança no DOM e a rolagem suave) e só atualiza o estado
  quando muda; **qual elemento** realçar é buscado de novo só por mudança estrutural (`observeStructure`:
  `childList` e `hidden`/`aria-hidden`/`inert`/`data-state`/`data-guide`, ignorando as camadas marcadas com
  `data-guide-overlay`), quando o elemento guardado some, e a cada ~0,5 s para alvo ausente ou no abridor. A primeira
  busca é desenhada antes da pintura (contorno e âncora do painel no mesmo quadro do passo).
- **Regra:** nunca observe `style`/`class` da página nem cancele e remarque a medição a cada mudança. As animações
  infinitas do Framer Motion (halo do botão do assistente, pulso do realce) mudam `style` a cada quadro e impediam a
  medição para sempre: o realce não aparecia ou ficava na posição antiga, e o painel ia para o canto.

## Na tela (`components/host/`, montado no `AppShell`)

`AssistantUiProvider` (estado do chat compartilhado: aberto, sessão a abrir, realce do agente, pedido de reabrir guia)
envolve a moldura; `GuideHost` (guia da rota, `GET /api/guides/atual?caminho=&slug=`, nunca lança: sem guia ou erro →
`null`), `GuideSelectionMode` e `AgentHighlight`. O painel do guia tem a marca e o nome do agente, título e texto em
primeira pessoa, progresso, Voltar/Avançar/Concluir, botões de ação e o campo do rodapé: a pergunta vai para a sessão
do guia com `tela.guia` (guia, versão, passo, título e texto do passo) e o painel vira o chat da mesma sessão, com
"Voltar ao guia".

- **Abrir o chat fecha o guia**: botão do assistente, atalho Ctrl/⌘+Shift+A, "Voltar à conversa" ou uma sessão aberta de
  fora (qualquer passagem de `chatOpen` de fechado para aberto) fecham o guia ou a prévia, como o X: o guia não volta
  sozinho naquela rota e o "já viu" continua gravado. Reabrir um guia pela lista de sessões ou pela aba fecha o chat.
- **A sessão do guia entra nas abas do chat** quando o guia abre (`openAssistantTab(sessaoId)`, aba ativa); a prévia
  não cria sessão nem aba. A aba tem o ícone de guia (`Compass`) e o rótulo "Guia: <título>"; o conteúdo é a conversa
  da sessão com a faixa "Guia «…» · **Mostrar o guia na tela**" (`requestGuide`: rota do guia, 1º passo da versão
  ativa) e, sem mensagens, o estado vazio próprio do guia. Guia desativado ou arquivado some da lista e a aba sai.

## Realce pedido pelo agente (só no assistente)

- O navegador manda com cada mensagem `tela: { caminho, alvos: ids visíveis (≤ 100), guia? }` (`currentScreenContext`).
  Nas conversas a tela é **consultada sob demanda** (ZC-91): nada dela vai no contexto do turno. Nas sessões de guia, o
  runner grava no fim da mensagem da pessoa a tela aberta, os elementos visíveis e o guia/passo à vista
  (`screenContextBlock`).
- Ferramentas próprias (`server/screen-tools.ts`): `tela_consultar` (`screenSnapshot`: título, rota, elementos
  visíveis que o perfil vê e o passo do guia; só quando o pedido é sobre a tela) e `tela_destacar` (`alvos` 1–5, `legenda` ≤ 140). O destaque só passa com elemento do catálogo, da tela
  aberta, visível e permitido (`checkHighlight`); senão o erro traz o motivo e o agente explica em texto. Passou:
  auditoria `DestaqueTela`/`DESTACAR` (com a empresa) e a linha NDJSON `client-action`
  `{ kind: "highlight", alvos, legenda }`, **não persistida** (reabrir a conversa não refaz o realce). Seguem a política
  de desligar/confirmar da configuração do assistente.
- No navegador: realce + legenda com "Entendi"; não expira; some com "Entendi", clique ou tecla na tela (fora da
  legenda e do chat do assistente; teclas de navegação como Tab, setas e modificadores não contam), troca de rota ou
  fechamento do chat. No celular o chat em tela cheia é minimizado e a legenda oferece "Voltar à
  conversa". O MCP não realça (cliente sem navegador).

## Integração "Guias" (Administração › Integrações › Guias)

Catálogo `guides`, sem `explore`, com dois campos em "Campos": **Largura da janela do guia** (`janelaLargura`, px,
padrão 440, 320–720) e **Altura da janela do guia** (`janelaAltura`, px, padrão 560, 320–900), lidos por `getGuideWindow`
(nunca lança; fora dos limites é trazido para dentro, ilegível vira o padrão); permissões `integrations.guides.view` e `.edit` (sensível). Card
do módulo `/guias` da biblioteca (`GuidesCard`, com as peças do Zaturno de `components/guides/guides-module.tsx`; filtro Todos/Ativos/Inativos/Arquivados e o guia aberto em `?guia=` na URL): lista com tela, situação,
versão vigente, publicação e o aviso de elemento; **Novo guia** com seletor de telas com busca (telas com guia
desabilitadas); editor (react-hook-form + `guideContentSchema`): passos reordenáveis (dnd-kit), destaques do passo
(**Escolher na tela** — abre a tela real numa aba nova com `?guia-selecao=<nonce>`, só elementos identificados acendem,
o clique é capturado sem disparar o elemento e a lista volta por `BroadcastChannel` `zaturno:guides`, com o evento
`storage` como reserva — ou **Escolher da lista**), botões, Salvar rascunho, Desfazer, **Prévia** (`?guia-previa=<nonce>`:
realces reais, sem marcar "já viu" nem criar sessão), Publicar (nota + "Mostrar de novo para quem já viu"), histórico
com Vigente, "Ver" (modal com "Ver na tela") e **Tornar ativa**, ativo, arquivar (confirmação) e desarquivar. Sem `edit`,
somente leitura. Tempo real `guides-updated { guideId }` em `private-integration-guides`. No celular (ZC-57), cada passo
(`GuideStepFields`, um `<fieldset>` com `min-w-0`) encolhe com a tela, sem cortar a página na lateral.

### Módulo da biblioteca (ZC-76)

Desde a ZC-76 a integração é o módulo `/guias` da `@nandobfer/integracoes` (`v0.9.0`, id `guides`, selo
"Biblioteca"): definição com os campos da janela (`GUIDE_WINDOW`, reexportado por `catalog.ts`), `GUIDE_LIMITS`,
`GUIDE_MESSAGES`, os schemas montados por `guideSchemasFor(catálogo)` (`schemas.ts` é a instância com o catálogo do
Zaturno: mesmos nomes exportados), o serviço de administração e de exibição, as rotas `guides/*` e o card inteiro. O
Zaturno injeta em `services/module.ts`: o armazenamento sobre `guides`/`guide_versions`/`guide_views` (nenhuma
migração), o catálogo de telas e elementos (com as abas por caminho), os guias de fábrica (`ensureFactory`, o aviso
segue na lista e no teste) e o `onOpened`, que abre a conversa do guia no assistente. No card, o Zaturno injeta os
campos de cada passo, a prévia com os destaques legíveis e "Ver na tela", a prévia do rascunho na empresa escolhida
(`OpenOnScreenDialog`) e os textos que citam o assistente. `guide-service.ts` e `guide-runtime-service.ts` são fachadas
do módulo; `guides/empresas` é rota do CRM acrescentada ao adaptador. Painel, realce e player continuam no app.

## API

| Rota | Permissão | Comportamento |
|---|---|---|
| `GET /api/integrations/guides/guias?situacao=` | view | Lista (semeia os guias de fábrica antes; falha vira `aviso` no card) |
| `POST /api/integrations/guides/guias` `{rota, titulo}` | edit | Cria inativo; tela ocupada → 409 `GUIDE_ROUTE_TAKEN` |
| `GET/PATCH /api/integrations/guides/guias/{id}` | view / edit | Detalhe (rascunho, vigente, histórico ≤ 200, ausentes, `rev`); ativo/arquivado com `rev` |
| `PUT/DELETE …/guias/{id}/rascunho` | edit | Salvar rascunho / Desfazer |
| `POST …/guias/{id}/versoes` `{rev, notas, reexibir, conteudo?}` | edit | Publica (400 `GUIDE_UNCHANGED`, 409 `VERSION_CONFLICT`) |
| `GET …/guias/{id}/versoes/{versao}` · `POST …/ativar` `{rev}` | view / edit | Ver versão · Tornar ativa |
| `GET /api/integrations/guides/rotas` · `…/elementos?rota=` · `…/empresas` | view (empresas: edit) | Catálogos e empresas do editor para a prévia e a seleção |
| `GET /api/guides/atual?caminho=&slug=` | logado | Guia ativo da tela e `exibirAgora`; slug sem acesso → 404 genérica |
| `POST /api/guides/{id}/aberto` `{versao, slug?}` | logado | "Já viu" + sessão do guia (`sessaoId`) |
| `GET /api/guides/janela` | logado | Largura e altura do painel do guia (integração Guias) |
| `GET /api/guides/{id}` | logado | Versão ativa para reabrir (404 inativo/arquivado) |
| `POST /api/guides/{id}/alvos-ausentes` `{versao, alvos}` | logado | Aviso de elemento não encontrado |

Rotas próprias em subcaminho (`/api/integrations/[id]` é o detalhe genérico). Não são API por token: fora do OpenAPI.
Auditoria `GuiaPrimeirosPassos` (`CRIAR`, `ATUALIZAR` rascunho, `PUBLICAR`, `ATIVAR`, `DESATIVAR`, `ATIVAR_VERSAO`,
`ARQUIVAR`, `RESTAURAR`) com resumo (versão de/para, título, passos, elementos, `reexibir`, notas), nunca o JSON inteiro.

## MCP e assistente

Domínio `guias` no catálogo único `MCP_TOOLS` (`src/features/mcp/tools/guias.ts`), espelhando as rotas acima:
`guias_listar`, `guias_detalhar`, `guias_versao_detalhar`, `guias_rotas_listar`, `guias_elementos_listar` (leitura,
`view`), `guias_criar`, `guias_editar_rascunho`, `guias_descartar_rascunho`, `guias_publicar` (com `reexibir`),
`guias_ativar_versao`, `guias_alterar_status` (escrita, `edit`) e `guias_arquivar` (destrutiva, confirmação). A
descrição das de escrita repete a regra: publicar só se necessário, nunca por refactor ou layout. Única exceção ao
bloqueio de `/integrations/*` no MCP (Guias não guarda segredo), guardada em `tools-registry.test.ts`.

## Guias de fábrica (`services/guide-factory.ts`, textos em `factory-content.ts`)

Semeadura idempotente antes da 1ª leitura (`GET /api/guides/atual` e lista do card), por instância: guia com `fabrica`
(índice único esparso) criado com a v1 publicada e ativa (`publicadoPor: "sistema"`). Nunca recria um de fábrica
arquivado ou alterado nem semeia tela que já tem guia do dono. Concorrência → erro 11000 ignorado.

- **Dashboard** (`/{empresa}/dashboard`): apresentação (abas), filtros, um passo por aba (todos com "pular"),
  gráficos da aba aberta e "Agora, a sua empresa" com o botão **Ir para o cadastro da empresa**.
- **Cadastro da empresa** (`/{empresa}/empresa`): abas, Dados gerais, Tema, Regionais, Filiais e "Próximos passos"
  realçando **Produtos** e **Configurações** no menu (com o abridor da área), com os botões **Cadastrar produtos**,
  **Conectar o WhatsApp** (`?secao=whatsapp`) e **Configurar o agente** (`?secao=agente`).
  - Decisão do dono (planejamento da ZC-24, 2026-11-23). Pergunta: "O último passo do cadastro realça o quê, se
    WhatsApp e Agente são seções de Configurações, fora da tela do cadastro?" Resposta: "Menu: Produtos e
    Configurações". São dois realces no menu (o item Configurações é o caminho de WhatsApp e de Agente) e três
    botões, um por destino. O critério de aceite "três realçados no mesmo passo" foi ajustado por essa decisão.
- **Clientes** (`/{empresa}/clientes`, ZC-43, pedido do dono — a tela não tinha guia): lista (`clientes.lista`), busca e
  filtros (`clientes.filtros`), **Novo cliente** (`clientes.novo`: PF ou PJ, CNPJ/CPF opcionais, razão social ou
  nome fantasia na PJ, nome completo na PF) e **Importar** (`clientes.importar`: modelo, uma linha por contato e o
  cliente sem documento reconhecido pelo nome). Os passos de botão e filtros pulam sem a permissão.
  Ambiente que já tem guia do dono nessa tela não recebe o de fábrica (regra geral da semeadura).

## Testes

`__tests__/features/guides/*` (catálogos contra os `page.tsx`, serviço de versões, tela/primeira visita/reexibição,
fábrica, rotas com 404 genérica, realce sem bloqueio, guia na tela, seleção e realce do agente),
`__tests__/features/integrations/guides-card.test.tsx` (card do módulo com as peças do Zaturno),
`__tests__/features/integrations/module-routes.test.ts` (rotas pela central, `view`/`edit`),
`__tests__/features/mcp/guides-tools.test.ts` (executor real pela central, origem `mcp`/`assistente` na auditoria), `__tests__/features/assistant/assistant-highlight.test.ts`,
`assistant-guide-session*.test.ts(x)` e o caso ZC-24 de `assistant-runner.test.ts`. Modelos falsos em
`__tests__/helpers/guide-models.ts`.
