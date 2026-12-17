# Módulo: Agente Assistente (ZC-20)

O assistente conversacional do CRM. Abre por um **FAB** em todas as áreas logadas e é configurado em **Integrações ›
Agentes › Agente Assistente**. O **nome de exibição** é configurável e vem como **"Agente Titania"**.
O modelo de referência é o Agente Opex (`~/code/opex`, `src/features/opex-agent`): mesma composição de tela,
sessões, confirmações, MCPs e skills.

Código em `src/features/assistant/`. Rotas em `src/app/api/assistant/**` (chat) e `src/app/api/ai/assistant/**`
(configuração).

## Quem usa e o que pode

- **Qualquer usuário logado** usa o assistente; não existe permissão própria para isso. Quem decide o que ele faz é
  o perfil da pessoa: **cada ferramenta segue as permissões que ela tem na interface**.
- O FAB aparece quando o assistente está disponível, ou seja, ligado e com provedor/modelo utilizáveis. Também
  aparece desligado para quem tem `integrations.ai.edit`, com o aviso para configurar.
- O **botão de configuração** do chat (leva a `/administracao/integracoes/ia/assistente/geral`) só aparece com
  `integrations.ai.edit` (`GET /api/assistant/status` → `canConfigure`). As APIs de configuração exigem
  `integrations.ai.view` para ler e `integrations.ai.edit` para gravar (403).
- O assistente **sempre age como a pessoa real**. O "visualizar como" não vale aqui, porque o principal
  `assistente` lê o perfil da conta da sessão.

## Configuração (uso de IA `assistant`)

Fica em `ai_feature_settings`, com o mesmo fluxo dos demais usos: `saveAiFeature` com auditoria `UsoIA`, evento
`ai-feature-updated` e "Desfazer". O schema `assistantFeatureSchema` (`src/features/ai/schemas.ts`) é o mesmo na
tela e na API.

| Campo | Regra |
|---|---|
| `enabled` | Nasce **desligado**. Para ligar, exige provedor e modelo |
| `displayName` | Obrigatório, até 40 caracteres, padrão "Agente Titania". Mudou: o nome do agente no Engramind acompanha (`syncAssistantAgentName`, depois da resposta); o slug nunca muda |
| `fabColor` | Fundo do FAB (e do disco da marca no chat vazio): `black` (padrão, "Preto") ou `primary` ("Cor primária", gradiente da cor da marca). Configuração salva antes do campo lê o padrão. Escolhido em Geral › Identidade (`OptionTabs`); vai para a tela por `GET /api/assistant/status` → `fabColor`, e salvar a aba atualiza o FAB na hora |
| `avatar` | Identidade do avatar das respostas (ZC-32): `size`, `markWidth`, `gap`, `offsetY`, `background`, `ring` e `opacity`. Card **Avatar das respostas** em Geral, com prévia dos valores não salvos, voltar ao padrão e exportar/importar JSON. Vai para o chat por `GET /api/assistant/status` → `avatar`; mudou, o canal global `private-assistant` avisa todas as sessões |
| `provider`/`model`/`variant`/`temperature`/`maxOutputTokens`/`fallbacks` | Iguais aos demais usos (`fallbacks` = lista ordenada de reservas, ZC-44). Só aceita provedor que executa ferramentas (`supportsTools`), inclusive em cada reserva |
| `title` + `titleInstructions` | Subagente de título e resumo (`provider: null` = usa o principal) |
| `instructions` | Instruções-base, até 8.000 caracteres |
| `toolLoading` | **Entrega das ferramentas** (ZC-88), em Geral › Entrega das ferramentas (`OptionTabs`): `dynamic` (**Sob demanda**, padrão) envia uma lista **fixa** durante a conversa: o núcleo, a busca e a ferramenta-proxy (ZC-91); `full` (**Catálogo completo**) envia todas as ferramentas permitidas em toda etapa, como antes. Configuração salva antes do campo lê o padrão. Serve para medir antes/depois e voltar atrás sem deploy; só pela tela (`agente_assistente_config_ler` mostra, `agente_assistente_config_salvar` não aceita). Ver "Ferramentas sob demanda" |
| `disabledTools` | Guarda as ferramentas **desligadas**, então ferramenta nova nasce ligada. As meta-ferramentas `ferramentas_buscar` e `ferramenta_executar` ficam **sempre ligadas** e **nunca pedem confirmação própria** (interruptores travados; desligar ou pedir confirmação → 400 `ASSISTANT_TOOL_LOCKED`) |
| `confirmationOverrides` | Ajuste de "pede confirmação" por ferramenta que não é irreversível (padrão: não pede). As irreversíveis (`destructive`: excluir, enviar ao cliente, disparar/abortar campanha) **sempre pedem**: o ajuste é ignorado (`toolConfirms`) e gravar `false` nelas → 400 `ASSISTANT_CONFIRMATION_LOCKED`; na tela o interruptor fica travado |

Ferramenta desconhecida em `disabledTools` ou em `confirmationOverrides` → 400 `ASSISTANT_TOOL_NOT_FOUND`. Os nomes
aposentados na ZC-91 (`ferramentas_carregar`, `tela_elementos_listar`) saem da configuração gravada antes de validar
(`normalizeRetiredAssistantTools`, na leitura e na gravação): o nome trocado leva a política salva para o substituto
(`tela_elementos_listar` desligada continua desligada como `tela_consultar`; um ajuste explícito com o nome novo
prevalece) e o só retirado sai; salvar continua funcionando.

### Avatar das respostas (ZC-32)

O avatar à esquerda de toda resposta do agente é o `AssistantAvatar` (`components/chat/AssistantAvatar.tsx`): o `AssistantMark` dentro de um círculo configurável. A configuração fica no card **Avatar das respostas** (Geral › Identidade) e vale para todas as pessoas e empresas.

| Campo | Regra | Padrão (medida do avatar anterior) |
|---|---|---|
| `size` | Diâmetro do círculo, em px (24–64) | **28** (`h-7 w-7`) |
| `markWidth` | Largura da marca, em % do avatar (40–100) | **85** (marca ≈ 24×15 px) |
| `gap` | Distância até o balão, em px (0–16) | **10** (`gap-2.5`) |
| `offsetY` | Deslocamento vertical, em px (−8–8) | **2** (`mt-0.5`) |
| `background` | Fundo do círculo: `soft` ("Primária suave"), `strong` ("Primária"), `surface` ("Superfície") ou `none` ("Sem fundo") | **`soft`** (`bg-primary/20`) |
| `ring` | Contorno: `subtle` ("Suave"), `strong` ("Forte") ou `none` ("Sem contorno") | **`subtle`** (`ring-1 ring-primary/40`) |
| `opacity` | Opacidade do avatar, em % (40–100) | **100** |

- A marca é o Ícone transparente do Tema. `background: strong` usa a versão clara (`tone="negative"`); os demais acompanham o tema (`auto`), como o cabeçalho. A altura da marca vem da largura (`avatarMarkHeight`), nunca é cortada; acima de ~85% as pontas do anel podem passar do disco (a prévia mostra).
- O símbolo tem mínimo de 32 px por legibilidade, mas o avatar é uma **exceção explícita** desta superfície decorativa: `ZaturnoLogo` aceita `minHeight` (padrão 32, preservado em todos os outros usos) e o avatar passa 0. No padrão a marca fica com 15 px; aumentando `size`/`markWidth` ela chega aos 32 px (≈ 56 px com 85%, ou 64 px com 100%).
- A prévia usa os valores **ainda não salvos**. **Voltar ao padrão** restaura os sete campos. **Exportar JSON** mostra o que está no formulário; **Importar JSON** valida com o mesmo schema estrito da API e da tela (`assistantAvatarSchema`): chaves ausentes assumem o padrão, chave desconhecida ou valor fora da faixa é listado por campo e nada muda; um JSON válido entra como alteração pendente (salvar para aplicar).
- O chat lê o avatar pelo `useAssistantStatus` (mesma query do FAB). Salvar com avatar diferente publica `assistant-appearance-updated` no canal privado global `private-assistant` (qualquer usuário autenticado, payload vazio, sem dado de empresa); as sessões com o chat aberto invalidam o status e o avatar muda sem recarregar a página.
- Em `src/features/assistant` não existe mais o ícone `Bot`: o avatar é decorativo (`aria-hidden`) e o nome acessível continua sendo o da mensagem/chat.

Seções da aba (`?secao=geral|ferramentas|mcps|skills|memorias`, componente `AssistantFeatureTab`):

| Seção | Conteúdo |
|---|---|
| **Geral** | Identidade, avatar das respostas, provedor/modelo/lista de reservas, entrega das ferramentas, título e instruções |
| **Ferramentas** | Árvore por domínio, com interruptor e "pede confirmação" por ferramenta. Mostra o risco e as permissões exigidas. **Busca** (ZC-28, `Search` do DS, `data-guide="assistente.ferramentas.busca"`): procura no título, na descrição, no nome e no rótulo do grupo, tolerando erro de digitação (fuse.js, `filterAssistantToolTree` em `tool-tree.ts`); com termo, os grupos com resultado abrem sozinhos e mostram "n encontradas"; sem resultado, "Nenhuma ferramenta encontrada" com "Limpar busca". O termo fica na URL (`?ferramenta=`, pelo `useUrlFilters` das listas, vazio omitido) e sai ao trocar de seção. O "ligar todas" do grupo vale para o grupo inteiro, mesmo com busca (o estado e a contagem `n/total` são do grupo inteiro) |
| **MCPs** | Servidores externos |
| **Skills** | Criar à mão ou instalar do GitHub; ligar e desligar |
| **Memórias** | Global, por empresa e por pessoa |

## Ferramentas: fonte única com o MCP (ZC-19)

- As ferramentas do CRM são **exatamente `MCP_TOOLS`** (`src/features/mcp/tools`), e a execução usa o **mesmo
  `executeTool`** (`src/features/mcp/server/tool-executor.ts`) do servidor MCP. É uma implementação com dois
  clientes; nenhuma definição é duplicada.
- O catálogo do assistente (`server/tool-catalog.ts`) é `MCP_TOOLS` mais as ferramentas próprias:
  - `memorias_consultar`, `memoria_ler`, `memoria_lembrar`;
  - `skill_carregar`, `skill_ler_arquivo`;
  - `tela_consultar`, `tela_destacar`;
  - `ferramentas_buscar`, `ferramenta_executar` (grupo "Descoberta de ferramentas", ZC-88/ZC-91).
- **Schema para o modelo**: o turno (`runner.ts`) sempre entrega **JSON Schema** ao `dynamicTool`, convertido
  antes de chamar o provedor pela regra única do MCP (`toolJsonSchema`; datas como string `date-time`, ver
  `mcp.md`) e guardado por processo (`cachedSchema`, chave `app:<nome>`, `own:<nome>` ou
  `mcp:<servidor>:<sincronização>:<nome>`). Uma ferramenta cujo schema não converte **fica fora do turno** com log de
  erro (nome da ferramenta); o turno segue e a reserva não é gasta. Nenhuma ferramenta derruba o turno inteiro. No
  modo sob demanda a conversão só acontece para o núcleo e para o que a busca ou a proxy tocar; a quebrada fica fora do
  conjunto da proxy (mesmo erro de inexistente).
- **Lista do turno** (`server/turn-tools.ts`): `personCanUse(tool, auth)` (qualquer uma das permissões basta),
  menos as desligadas pelo administrador. Com uma empresa aberta, `auth` é o perfil da empresa (ZC-17). Sem
  nenhuma permissão, sobram só as ferramentas sem dado de negócio: conta, empresas e a documentação do app.
- **Cada chamada**:
  - roda dentro do principal `{ canal: "assistente", sessaoId, ferramenta }` (`runWithAgentPrincipal`);
  - relê o perfil e confere a permissão de novo;
  - chama a rota espelhada, que aplica a ordem da tela: 404 da empresa, termos, empresa pendente, 403, escopo,
    Zod, auditoria e tempo real.
  - Sem a permissão, volta `FORBIDDEN` e o chat diz "Seu perfil não permite fazer isso por aqui."
- **Empresa**: o navegador envia o slug do caminho, e o servidor o resolve. Sem acesso ou inexistente → 404
  genérica. A empresa resolvida vira a padrão do parâmetro `empresa`. Fora de um CRM, vale a regra do MCP: a
  última empresa acessada, a única, ou o assistente pergunta. Nunca se aceita `companyId` do cliente.
- **Confirmação** (cópia do fluxo do Agente Opex):
  1. A ferramenta que pede confirmação **não executa**. Ela grava `assistant_pending_actions` (entrada cifrada,
     24 h) e devolve ao modelo `confirmation_required`.
  2. O chat mostra **Confirmar/Cancelar** com um **resumo montado no servidor a partir da entrada gravada**
     (`confirmation-summary.ts`): o título da ferramenta, o nome do alvo lido pela ferramenta de detalhe do mesmo
     recurso como a pessoa (o produto, a campanha, o cliente, a conversa) e o conteúdo que sai (mensagem, legenda,
     modelo…), sem JSON nem ids. É o que a pessoa confere, não o texto do modelo.
  3. `POST /api/assistant/actions/{id}` reclama a ação atomicamente: uma decisão só, e a segunda → 409
     `ASSISTANT_ACTION_DECIDED`; vencida → 409 `ASSISTANT_ACTION_EXPIRED`; conversa respondendo → 409
     `ASSISTANT_SESSION_BUSY`.
  4. A execução **relê a política atual**: ferramenta desligada depois do pedido → falha sem executar. Ela usa o
     mesmo caminho do turno e injeta `confirmar: true`. Ferramenta de **MCP externo** relê o perfil da pessoa (na
     empresa do pedido) e exige que ele continue na lista do servidor e que a ferramenta continue no servidor; senão,
     `FORBIDDEN`/`NOT_FOUND` sem executar. Falha inesperada na execução (segredo ilegível, banco) grava a ação como
     **não deu certo** — nunca fica presa em "executando".
  5. O modelo nunca vê `confirmar`. A conversa continua num turno novo, com o resultado.
- Nenhuma ferramenta decide ações pendentes nem altera a **política** do assistente. O registro da ZC-19 já deixa
  de fora integrações, `ai/**`, tokens e criação de acesso.
- **Configurar a empresa e os agentes pela conversa (ZC-28):** as ferramentas de escrita das Configurações, do
  cadastro da empresa, do Agente Vendedor (seções, liga/desliga, fichas, documentos, memórias da empresa e, para perfil
  sem restrição de empresa, as globais) e do Classificador chegam de graça pelo `MCP_TOOLS` (lista em `mcp.md`). Do próprio
  assistente, só `agente_assistente_config_ler` e `agente_assistente_config_salvar` (nome de exibição e cor do botão,
  `integrations.ai.edit`); ferramentas desligadas e confirmações são só consulta. As destrutivas (trocar ou remover o
  número do WhatsApp, ligar/desligar agentes, alterar o cadastro da empresa, excluir) sempre pedem confirmação.
- **Segredos**: ferramenta com `segredos` (o token e o App Secret do WhatsApp) grava o passo com o valor trocado por
  "definido" (`maskSecrets` no `runner.ts`) e o resumo da confirmação nunca mostra o valor. A entrada da ação pendente
  já é cifrada.
- **Auditoria**: toda ação grava `origem: { canal: "assistente", sessaoId, ferramenta }`. Na tela de auditoria
  aparece o selo "via Assistente", e a API aceita `origem=assistente`.

## Ferramentas sob demanda (ZC-88, lista fixa com proxy na ZC-91)

Padrão do uso (`toolLoading: "dynamic"`). O padrão completo, independente do assistente e com o checklist para outros
agentes, está em [`use-para-ferramentas-dinamicas-de-agentes.md`](../use-para-ferramentas-dinamicas-de-agentes.md); o
núcleo genérico fica em `src/lib/ai/dynamic-tools` e a ponte do assistente em `server/dynamic-tools.ts`.

- **Lista fixa durante a conversa** (cache de prompt): o núcleo — domínio `geral` (conta, empresas, membros e filiais,
  documentação do app), memórias, skills (quando houver alguma ligada) e tela — mais `ferramentas_buscar` e
  `ferramenta_executar`, sempre na mesma ordem. Nenhuma ferramenta entra ou sai da lista: sem `prepareStep`/
  `activeTools` e sem conjunto carregado por conversa (o antigo `loadedTools` não é mais usado).
- **Catálogo compacto nas instruções**: os domínios com ferramentas para a pessoa, na ordem fixa de `MCP_DOMAINS`
  (depois os MCPs externos, como `mcp:<slug>`), com o rótulo, uma linha (`MCP_DOMAIN_SUMMARIES`) e a quantidade. Sem
  schema e sem nomes de ferramentas.
- **`ferramentas_buscar`** `{ consulta, dominio? }` → `{ encontradas: [{ nome, titulo, resumo, risco, esquema }],
  aviso? }`: busca tolerante (fuse.js) só entre as ferramentas permitidas no turno, até 6 resultados, cada um com o JSON
  Schema de entrada pela regra única (`toolJsonSchema`, guardado por processo; sem `confirmar`). O domínio da tela aberta
  (ex.: `/acme/clientes` → `clientes`) sobe na ordem, calculado no servidor e sem avisar o modelo. A resposta é montada
  antes de serializar (nunca corta um esquema no meio): o 1º resultado vem inteiro se couber no teto real (~29 mil
  caracteres), os seguintes até 24 mil; o que não cabe mais sai com o aviso "ficaram de fora". Esquema que nem sozinho
  cabe vem `null` com o aviso de ler por partes: `ferramentas_buscar({ nome, parte? })` devolve o esquema daquela
  ferramenta inteiro ou em partes válidas (`parte`/`totalPartes`).
- **`ferramenta_executar`** `{ nome, entrada }`: procura a ferramenta no conjunto permitido do turno (perfil com a
  empresa aberta, desligadas, MCP externo liberado). Inexistente, proibida, desligada ou com schema quebrado: **o mesmo
  erro** `TOOL_UNAVAILABLE: ferramenta não encontrada ou indisponível para você.` A entrada é validada pelo Zod da
  ferramenta: inválida volta `{ erro: "INVALID_INPUT", campos: [{ campo, mensagem }], esquema }` para o modelo corrigir
  (MCP externo: só exige objeto; o servidor externo valida). Válida, executa pelo **mesmo caminho** das chamadas nativas
  (`runTurnTool`): confirmação com a ferramenta e os argumentos reais, `tool.run`, arquivo e códigos de erro; a conexão
  de MCP externo só abre na chamada.
- **Para a pessoa e para a auditoria aparece só a ferramenta real**: o passo grava o nome, o grupo, o rótulo
  ("Consultando clientes") e a entrada mascarada (`maskSecrets`) da ferramenta real, nunca "ferramenta_executar"; nome
  que não resolve fica com "Procurando o recurso certo" e sem a entrada. A ação pendente e a auditoria usam o nome
  real, então a execução confirmada (`POST /api/assistant/actions/{id}`) não muda.
- **Métricas** (só números e códigos): log `[assistant] métricas do turno` e `assistant_messages.toolStats`, fora do
  DTO — por etapa (`etapasDetalhe`, contado do início da chamada ao provedor: primeiro trecho do provedor, primeiro texto, duração, tokens de entrada, lidos do
  cache, de raciocínio e de saída) e por turno (`preparoMs`, `corteHistorico`, `instrucoesMudaram`,
  `ferramentasMudaram`, `motivosMudanca`, `buscas`, `execucoes`, `execucoesInvalidas`, `chamadasMcpExterno`). Vale nos
  dois modos. Relatório (p50/p90 do primeiro trecho, cache na 1ª etapa e nas seguintes, etapas e tokens por etapa,
  antes/ZC-88/ZC-91, o cache por turno medido na ZC-91, o consumo casado pela referência do turno (`turnRef`) e a linha de
  base sem referência só como agregado da janela, sem atribuição a sessão):
  `npx tsx scripts/assistant-tool-loading-report.ts`. Auditoria de uma conversa (a tela filtra só
  pelo canal e não mostra a conversa): `npx tsx scripts/assistant-audit-by-session.ts --sessao <id>` (filtros
  `--empresa <slug>` ou `--empresa-id <id>`, `--entidade`, `--desde`; `--conversas N` lista os ids das conversas recentes).

## MCPs externos

- Ficam em `assistant_mcp_servers`: nome, slug (`mcp_<slug>_<ferramenta>` no modelo), URL, transporte **HTTP ou
  SSE** (sem stdio, por causa da Vercel), cabeçalhos **cifrados** (o valor nunca volta em resposta, log ou
  auditoria), ajuste de confirmação, **perfis que usam** (vazio = ninguém), ferramentas sincronizadas e último erro.
- A URL precisa ser `https` pública (SSRF, `mcpUrlProblem` + `mcpHostProblem`):
  - o texto é conferido: localhost e `*.localhost`, `*.local`/`*.internal`/`*.lan`, IPv4 privado, CGNAT, link-local
    (metadados), reservados e multicast, e IPv6 `::`, `::1`, mapeado/compatível (`::ffff:…`, vale o IPv4 de dentro),
    NAT64, 6to4, ULA, link-local e multicast;
  - o servidor resolve o nome (todas as respostas do DNS) e recusa se **algum** endereço for interno — ao salvar e
    **antes de cada conexão** (testar e turno);
  - limitação: entre a resolução e a conexão o DNS pode mudar (rebinding); a conferência a cada conexão reduz a
    janela, mas a conexão do `@ai-sdk/mcp` não fixa o IP.
  - Em desenvolvimento, `http://localhost` é aceito.
- No turno, entram só os servidores ligados com algum perfil da pessoa. As ferramentas externas **não seguem as
  permissões do CRM**, por isso existe a lista de perfis.
- O risco vem das anotações: `readOnlyHint` = leitura, `destructiveHint: false` = altera, sem anotação =
  irreversível. Só as de leitura não pedem confirmação.
- Conexão: 10 s. Cliente `@ai-sdk/mcp`.
  - Modo sob demanda (ZC-88/ZC-91): as ferramentas entram na busca pela lista sincronizada no banco (`server.tools`,
    de onde vem o esquema devolvido) e a conexão **só abre na primeira chamada** (pela proxy) a uma ferramenta daquele servidor (uma por servidor no turno; fecha no fim).
    Servidor fora do ar: a chamada volta `MCP_UNAVAILABLE` (mensagem humana) e o turno segue. O cancelamento do turno
    ("Parar" ou teto) chega à conexão e à chamada; depois do fim do turno nada executa e a conexão que abrir tarde é
    fechada na hora.
  - Modo `full`: conecta em todos no início do turno; servidor com falha fica de fora do turno, só com log.
- APIs:
  - `GET/POST /api/ai/assistant/mcp-servers`;
  - `PUT/DELETE /api/ai/assistant/mcp-servers/{id}`;
  - `POST …/{id}/refresh` (testar e sincronizar as ferramentas).
  - Evento `assistant-catalog-updated` em `private-integration-ai`.

## Skills (só no assistente)

- Ficam em `assistant_skills`, no formato SKILL.md (frontmatter `name` + `description` e o corpo), criadas à mão
  ou instaladas de um **repositório público do GitHub** (`dono/repo[/pasta]` ou a URL; só arquivos de texto, até
  1 MB e 50 arquivos). Editar uma skill instalada mantém os arquivos de apoio.
- No turno, entram as ligadas: o bloco "Skills disponíveis" (nome e descrição) mais `skill_carregar` e
  `skill_ler_arquivo`.
- APIs:
  - `GET/POST /api/ai/assistant/skills`;
  - `PUT/PATCH/DELETE /api/ai/assistant/skills/{id}`;
  - `POST /api/ai/assistant/skills/install`.

## Memórias no Engramind

- O agente é `zaturno/agente-assistente`, com token próprio (`assistantAgentToken`, gravado só pela configuração
  automática).
- Canais (`src/features/engramind/constants.ts`):

| Canal | Slug |
|---|---|
| Global | `zaturno/assistente/global` |
| Empresa | `zaturno/assistente/empresas/<companyId>` |
| Pessoa | `zaturno/assistente/usuarios/<userId>` (independente de empresa) |

- As assinaturas são o global (exata) e os dois prefixos, em modo `inject`. Essa rede fica separada da do Agente
  Vendedor (`zaturno/empresas/*`).
- **Leitura do turno**: global + pessoa + empresa aberta, pelo contexto do Engramind com cache
  (`getMemoryContext(..., { agent: "assistente" })`). Com o Engramind fora do ar, o turno segue com o cache ou sem
  memórias.
- `assertAssistantChannelSelection` recusa seleção vazia, canal de outra empresa e canal de outra pessoa.
- **O assistente grava só no canal da pessoa** (`memoria_lembrar`): até 20 ativas (arquiva a mais antiga) e 5 por
  resposta. Com o Engramind fora do ar, a gravação vai para a fila de pendências.
- A tela do administrador (seção **Memórias**: escopo Globais / Por empresa / Por pessoa, com os seletores de empresa e
  de pessoa pelo nome) mostra o **universo do agente** do escopo escolhido (ZC-36; `AgentMemoryUniverseCard` compacto,
  ver `engramind.md`): criar, editar, ativar/desativar, fixar e excluir, até 50 ativas por escopo (pessoa: 20), com o
  503 acionável. Proxy: `/api/ai/agent-memory/assistente/global|empresa/{companyId}|usuario/{userId}/…`
  (`integrations.ai.view` para ler, `.edit` para gravar, os dois com acesso a todas as empresas). Nenhum id aparece: o
  canal mostra o nome do assistente e o da empresa ou da pessoa. Auditoria `MemoriaAgente`.
- As rotas `GET/POST /api/ai/assistant/memories?escopo=…` e `PATCH/DELETE …/{id}?escopo=…` continuam para as
  ferramentas (MCP e assistente).

## Conversas e turno

Coleções em `src/lib/db/models/Assistant.ts`. São pessoais e globais: toda leitura filtra por `userId`, e a
conversa de outra pessoa → 404.

- **`assistant_sessions`**: título, resumo, `titleSource`, `status` (`idle | running | awaiting_confirmation |
  error`), `turnStartedAt`, `turnHeartbeatAt` (batimento do turno), `stopRequestedAt` ("Parar" pedido), arquivada,
  contadores, `historyCut` (corte do histórico) e `promptState` (hashes das instruções e o bloco de memórias congelado),
  os dois só servidor. A empresa aberta no início fica gravada só como informação.
- **`assistant_messages`**: partes (texto e passos), `modelMessages` (a mensagem da pessoa gravada exatamente como foi
  ao modelo, com a nota do turno) e `toolStats` (métricas do turno, só servidor). O `seq` é único por conversa.

O turno usa a AI SDK `streamText`, como o runner do Opex, e **roda solto no processo** (ZC-55), independente da
conexão de quem pediu:

- `POST /api/assistant/sessions/{id}/messages` (e `POST /api/assistant/actions/{id}`, a continuação depois de
  Confirmar/Cancelar) reserva a conversa, lê o perfil de quem conversa ainda na requisição e dispara o turno pelo
  helper único `launchDetachedTurn` (`server/turn-hub.ts`). A resposta é só uma **assinatura** do stream **NDJSON**
  do turno. Linhas: `user-message`, `turn-start`, `text-delta`, `step-start`, `step-end`, `turn-end`, `session`,
  `client-action` e `ping`.
- **Fechar o chat, trocar de página, recarregar, fechar a aba ou perder a conexão não interrompe a resposta**: o turno
  termina no servidor e o resultado fica gravado na conversa. Desmontar o chat só solta a leitura.
- Exige processo contínuo (VPS com Docker, constituição 5.0.0). Num deploy na Vercel (não suportado; o `vercel.json`
  é legado) a função pode ser encerrada com a conexão, e o turno solto junto com ela.
- **Hub em memória** (`turn-hub.ts`), um registro por conversa: guarda o "Parar", as linhas já emitidas (textos
  seguidos viram uma linha só) e quem está assinando. O realce na tela (`client-action`) vai só para quem está
  conectado no momento e não é reenviado. No fim, o turno grava no banco, emite `turn-end` e `session`, fecha as
  assinaturas e sai do hub.
- **Reconexão**: `GET /api/assistant/sessions/{id}/stream` reenvia o estado acumulado a partir do `turn-start` e segue
  ao vivo. Turno rodando em outra instância: a conexão fica viva com `ping`, consulta o banco a cada 2 s e fecha com a
  `session` quando a conversa sai de "respondendo". Sem turno, fecha na hora, vazio. O chat (`AssistantChat`) reconecta
  sozinho, uma vez por turno, sempre que a conversa aberta está `running` — vale para toda forma de abrir o chat
  (FAB, aba, guia, recarga) e para o turno iniciado em outra aba. A resposta volta a aparecer do ponto em que estava,
  sem duplicar texto; se já terminou, aparece pronta.
- **Parar** é o **único** jeito de interromper: `POST /api/assistant/sessions/{id}/stop` grava `stopRequestedAt`
  (lido pelo batimento em qualquer instância) e aborta o turno deste processo. O parcial é gravado como `interrupted`
  e o turno fecha depois de uma folga de 3 s, mesmo que o provedor ignore o abort. Sem turno em andamento, não faz
  nada.
- **Teto técnico** de 240 s: grava `timeout`, como antes.
- **Ping** a cada 15 s em todo stream do turno: evita o corte de proxies por inatividade (60 s).
- As reservas (`fallbacks`) são tentadas na ordem da lista, só as que executam ferramentas e sem repetir o
  principal nem outro item; cada uma só assume antes de qualquer texto ou ferramenta emitidos.
- **Custo**: com o Vercel AI Gateway, o custo real informado pelo provedor (somado das etapas do stream) vai para
  `costUsd` do registro de consumo; sem custo informado (ou com falha), fica `null`.
- Um turno por conversa (reivindicação atômica). Ocupada → 409 `ASSISTANT_SESSION_BUSY`.
- **Batimento e turno órfão**: o turno grava `turnHeartbeatAt` a cada 5 s. Uma conversa `running` sem batimento há
  30 s (reinício do processo no meio do turno) — ou, em registro sem batimento, mais velha que teto + 60 s — é
  **reconciliada** como erro ("A resposta anterior não terminou") e a pessoa pode reenviar.
- **Histórico em blocos (ZC-91, cache de prompt)**: o que vai ao modelo só cresce no fim; nada é reescrito no banco.
  - **Contexto gravado como enviado**: a nota "(Contexto do turno: agora é …)" é gravada no fim da mensagem da pessoa
    (também nas continuações de Confirmar/Cancelar) e chega igual nos turnos seguintes. Nas conversas a nota **não** leva
    a tela; nas sessões de guia (`tipo: "guia"`) leva o bloco do guia e da tela (`screenContextBlock`).
  - **Corte com histerese** (`planHistoryCut`): passou de 400 mil caracteres, a janela volta para ~50% do orçamento e o
    corte (`historyCut`: início da janela, ponto de compactação, cópia do resumo da conversa naquele momento e quantas
    mensagens foram omitidas) fica gravado até o orçamento encher de novo. O corte só anda para a frente; o turno
    anterior e o atual ficam sempre. O par de resumo no topo ("(Contexto: N mensagens antigas… Resumo até aqui: …)") só
    muda no corte; o resumo da lista de conversas continua mudando a cada turno.
  - **Compactação no corte** (`compactToolResults`, aplicada na leitura): os resultados de ferramentas antes dos 2
    últimos turnos viram "resultado de <ferramenta> omitido; consulte de novo se precisar"; ficam inteiros os do turno
    atual e do anterior, os da busca de ferramentas e os pequenos (< 300 caracteres).
  - **Raciocínio passado** (`withReasoningPolicy`): reenviado igual quando a chamada vai ao mesmo provedor que o gerou
    (a última etapa do turno anterior já o levava, então o prefixo continua igual); tirado na Anthropic e quando o
    provedor mudou.
- **Instruções estáveis (ZC-91)**: nome, instruções do administrador, regras fixas (linguagem, tela e o ritmo da
  conversa — cumprimento em até 2 frases sem ferramenta, lista grande vira filtro ou relatório, documentação lida uma
  vez por turno), pessoa e empresa, memórias, skills e o catálogo de domínios. O bloco de memórias fica **congelado na
  conversa** e só é relido no 1º turno, no corte do histórico ou na troca de empresa (a memória gravada no meio da
  conversa já está no histórico). Só uma leitura boa (ao vivo ou do cache do Engramind) é congelada: falha sem cache
  mantém o bloco anterior da mesma empresa (ou nenhum) e o turno seguinte tenta de novo (`memoryOk: false`). Cada componente tem o hash gravado em `promptState`; o que mudou vai para
  `motivosMudanca`.
- **Título** automático a cada turno (`titler.ts`), com reserva "Conversa de dd/MM". A saída do modelo não é cortada:
  o tamanho pedido fica no prompt; passou do teto de proteção (200 no título, 2.000 no resumo), o título é recusado
  (vale o de reserva) e o resumo é descartado.
- Consumo em `ai_usage_logs`: `assistant` e `assistant-title`, ambos com a empresa do turno quando ela existe.
- **Usuário final da IA (ZC-84)**: o turno e o título enviam a empresa do turno (`identity.companyId`, a da tela de
  onde a mensagem saiu, não a da criação da conversa) como usuário final (`safety_identifier` nos provedores
  customizados com o identificador ligado; ver `ai.md`, "Usuário final"). Turno sem empresa (painel da plataforma) não
  informa e fica com o id de reserva do provedor.
- Tempo real: `assistant-session-updated` e `assistant-session-deleted` `{ id }` no canal da pessoa
  (`private-user-{id}`). A outra aba recarrega a conversa e, se ela estiver respondendo, reconecta ao stream.
- APIs:
  - `GET/POST /api/assistant/sessions`;
  - `GET/PATCH/DELETE /api/assistant/sessions/{id}`;
  - `GET /api/assistant/sessions/{id}/stream` (reconexão) e `POST /api/assistant/sessions/{id}/stop` (Parar);
  - `GET /api/assistant/status`.

## Sem termos técnicos

- O DTO de mensagem e o stream **não levam** nome de ferramenta, entrada, resultado, duração, modelo, tokens nem o
  texto do erro (`toMessageDto`/`toPublicPart`). O passo chega como **rótulo humano** do domínio ("Consultando
  clientes", "Atualizando a agenda", `friendly.ts`) e estado.
- A mensagem da pessoa leva `clientMessageId`: identificador opaco gerado no navegador (`crypto.randomUUID`, formato
  `[A-Za-z0-9_-]{8,64}`), enviado no `POST …/messages`, gravado em `assistant_messages.clientMessageId` e devolvido no
  DTO e na linha `user-message`. Não aparece na tela e não é termo técnico; serve só para casar o balão otimista.
- Erros viram frases por código, por exemplo `FORBIDDEN` → "Seu perfil não permite fazer isso por aqui." e falha
  do provedor → "Não consegui responder agora…". O detalhe vai só para o log do servidor.
- O prompt traz a regra de linguagem da tela (`ASSISTANT_LANGUAGE_RULES`) e **proíbe a recusa inventada**: nunca
  dizer que não pode fazer o que a ferramenta permite, nem criar condição para isso.

## FAB e chat

- O **FAB** (`AssistantFab`) é montado no `AppShell`, portanto aparece nos CRMs, no início, no perfil e na
  administração.
  - Nasce no canto inferior direito e é **arrastável** (Framer Motion `drag`, limitado à janela e com retorno
    suave). Clique e arraste se distinguem por 6 px.
  - A posição fica neste navegador, em `localStorage` `zaturno:assistant-fab:v1` (`{ right, bottom }`; inválida
    volta ao padrão) e é limitada de novo quando a janela muda.
  - Teclado: setas movem 16 px; Enter/Espaço ou **Ctrl/⌘+Shift+A** abrem. Foco visível e `aria-label` "Abrir o
    {nome}".
  - Camada `sticky`: abaixo do menu lateral, dos diálogos e dos popovers.
  - **Ícone: a marca do Zaturno**, o Ícone transparente configurado em Integrações › Tema (`AssistantMark`, de
    fábrica sem envio), na versão clara, sobre o fundo configurado em `fabColor` (preto, com um contorno claro
    sutil para não sumir no tema Escuro, ou o gradiente da cor primária; classes em `components/fab-color.ts`);
    decorativo (`aria-hidden`). O halo, o brilho e o anel de foco seguem sempre a cor primária.
  - **Animação** (Framer Motion, só transform/opacity): em repouso, halo pulsando (3,5 s) e o planeta "orbitando"
    (±6°, 6 s); passar o mouse aumenta 4% e acende um brilho; arrastar aumenta 8% com brilho mais forte; abrir faz
    o aceno do ícone e para o halo. O halo e o brilho são filhos `absolute` e não mudam o retângulo do botão; a
    posição salva ao soltar é medida pelo centro (a escala do arraste não a desloca). Com movimento reduzido: sem
    mola, halo, órbita, aceno nem escala.
  - Ponto pulsante enquanto alguma conversa responde ou espera confirmação.
- O **chat** (`AssistantSurface` + `AssistantPanel`, cópia do `AgentChatPanel`/`OpexFab`):
  - no desktop, popover ancorado no FAB (720×680). **Expandir** ocupa a janela com 24 px de folga e cobre o FAB,
    esteja o FAB onde estiver: os deslocamentos vêm de `maximizedPanelOffsets` (`fab-position.ts`) e o colisor do
    Radix fica desligado nesse modo, então o cabeçalho (com **Recolher**) nunca sai pelo topo. Sem expandir, a
    altura e a largura ficam limitadas ao espaço disponível a partir do FAB (`--radix-popover-content-available-*`),
    mesmo com o FAB arrastado para o meio da tela. No celular (< 768 px), tela cheia;
  - marca do Zaturno no lugar do robô: no cabeçalho, o Ícone transparente solto (`AssistantMark tone="auto"`, 32 px,
    no tom do tema); no chat vazio, num disco de 64 px com a mesma cor do FAB (miniatura do botão). O avatar das
    respostas é o `AssistantAvatar` configurável (ver "Avatar das respostas"), com a marca em **todos** os estados
    (streaming, concluída, interrompida e com erro), nunca o ícone genérico;
  - cabeçalho com **Ver conversas**, **Nova conversa**, **Configurar** (só com permissão), **Expandir/Recolher**
    e **Fechar**;
  - abas das conversas abertas, lembradas no navegador (`localStorage`, compartilhado por todas as abas do navegador
    com o chat aberto); fechar a aba não exclui a conversa. `openAssistantTab(id)` (`useAssistantTabs.ts`) abre uma
    aba de fora do painel (ex.: a sessão do guia, com o chat fechado) e as instâncias montadas recebem na hora;
  - **limpeza das abas** (conversa excluída aqui ou em outra aba, guia desativado/arquivado): uma aba cuja conversa
    não está na lista em cache **só sai depois de uma busca nova da lista** (`verify` da `AssistantPanel`: busca direta
    no servidor por `fetchAssistantSessions`, fora da query, para um cancelamento do cache por renomear/arquivar/excluir
    não devolver a lista velha como resposta; uma vez por id) confirmar que ela não existe; se a busca falhar, nenhuma
    aba sai. Excluir pela lista fecha a aba da conversa no sucesso do DELETE (`onDeleted`), sem depender da limpeza, e
    a exclusão rebusca a lista ao terminar (`onSettled`), para uma busca que correu junto com o DELETE não repor a
    conversa excluída. A lista em cache nunca fecha aba
    sozinha: com o chat aberto em outra aba do navegador, a outra aba não conhece a conversa recém-criada aqui e, antes
    da correção (ZC-55 reaberta), fechava a aba nova e voltava para a anterior;
  - lista com busca (fuse.js), arquivadas, renomear e excluir com confirmação; "Nova conversa" não perde a
    anterior. A confirmação (e qualquer diálogo de `src/components/ui`) abre por cima do chat: fundo em `z-blanket`,
    conteúdo em `z-modal` (mesma camada do chat, portal montado depois);
  - mensagens com Markdown, "Pensando…", passos amigáveis, Confirmar/Cancelar e "Tentar novamente";
  - **passos numa linha única** (ZC-25, `AssistantActivityLine` + `groupAssistantParts` em `activity.ts`): passos
    seguidos sem confirmação viram uma linha só, nunca um card por ferramenta. A consolidação é só de renderização
    (as `parts` gravadas não mudam), então o histórico aparece igual. A linha mostra:
    - ícone do passo atual (girando em andamento, ✓ concluído, ✗ em falha) e o **rótulo humano do passo atual**, que
      troca a cada ferramenta com Framer Motion (`AnimatePresence mode="wait"`, opacidade + 5 px, 160 ms; com
      movimento reduzido, troca direta);
    - "· N ações" a partir de 2 passos no bloco (total, inclusive o em andamento);
    - quando um passo termina e o turno segue, o rótulo vira **"Pensando…"** com os pontos pulsantes no lugar do
      ícone, sem o indicador separado embaixo. O "Pensando…" separado continua antes do primeiro passo e depois de
      um texto ou de uma confirmação;
    - a frase amigável da **falha mais recente do bloco**, na mesma linha do passo (cortada com reticências se não
      couber, com a frase inteira no `title`), que continua visível depois que outros passos dão certo (também no
      histórico);
    - concluído: o último passo com ✓ e o contador (ex.: "Consultando sua conta · 9 ações");
    - uma única região `aria-live="polite"` por bloco ("Executando ações…", "Ações concluídas", "Uma ação não deu
      certo"); o rótulo animado é `aria-live="off"`, para o leitor de tela não anunciar cada ferramenta;
  - passo que **pede confirmação** nunca entra na linha: continua em card (`AssistantStepCard`) com o resumo e
    Confirmar/Cancelar, e quebra o bloco (os passos seguintes abrem outra linha);
  - **arquivo gerado** (relatório em PDF, ZC-30; planilha XLSX ou CSV, ZC-89): o passo continua na linha de atividade
    e, logo depois dela, aparece o cartão `AssistantFileCard` (ícone, nome, tamanho, páginas só no PDF, o tipo —
    "PDF", "Planilha XLSX" ou "CSV", pela extensão do nome, com o ícone de planilha nos dois últimos — e **Baixar**). O cartão vem de
    `AssistantStepPart.arquivo` (`{ id, nome, tamanho, paginas, empresa }`, gravado na parte e enviado no `step-end`),
    nunca de link no texto: o modelo recebe o resultado sem a URL e com a instrução de não escrever link. Baixar pede a
    URL assinada à rota autenticada da empresa na hora do clique (`useReportDownload`, `GET /{slug}/reports/{id}/download`,
    comum aos formatos, uma URL nova a cada clique; recusa nunca reabre a anterior e 403 vira "Seu perfil não permite
    mais baixar este arquivo."), então funciona ao reabrir a
    conversa; falha vira toast. Ver `reports.md`;
  - a mensagem enviada aparece **uma vez só**: o balão otimista sai quando chega a gravada com o mesmo
    `clientMessageId`, venha ela pelo tempo real (`assistant-session-updated` recarrega a conversa logo depois de
    gravar) ou pela linha `user-message` (`buildChatItems`). A chave do balão é o `clientMessageId`, então a troca
    não remonta nem repete a animação. Falha no envio continua revertendo o otimista com toast;
  - composer com Enter/Shift+Enter e Parar.

## Guias e realce na tela (ZC-24)

- **Estado de interface compartilhado**: `AssistantUiProvider` (no `AppShell`) guarda o chat aberto, a conversa a abrir,
  o realce pedido pelo agente e o pedido de reabrir um guia; o `AssistantFabButton` consome o provider (sem ele,
  estado local como antes).
- **Sessão de guia**: `assistant_sessions.tipo` (`conversa` | `guia`; sem o campo = conversa) e `guiaId`, uma por
  pessoa e guia. Na lista: selo "Guia", título do guia, sem renomear; só enquanto o guia está ativo e não arquivado.
  Abrir reabre o guia na tela (não o chat). O DTO leva `tipo` e `guia: { id, rota }`. Quando o guia abre, a sessão
  também entra nas **abas** do chat (ativa), com ícone de guia, a faixa "Mostrar o guia na tela" e um estado vazio
  próprio (`AssistantGuideTab.tsx`).
- **Abrir o chat fecha o guia**: botão, atalho, "Voltar à conversa" ou sessão aberta de fora fecham o guia que estiver
  na tela (`useGuideHost` reage à passagem de `chatOpen` para aberto).
- **Tela sob demanda (ZC-91)**: o corpo da mensagem continua aceitando `tela: { caminho, alvos (≤ 100), guia? }` (as
  ferramentas de tela leem dela), mas nas **conversas** a tela, os elementos e o domínio da tela **não** vão mais no
  contexto do turno: o agente consulta com `tela_consultar` só quando o pedido é sobre a tela ("aqui", "nesta tela",
  "onde fica", "não acho o botão") e nunca comenta a tela por iniciativa própria. Nas **sessões de guia** o bloco do
  guia e da tela (`screenContextBlock`) continua indo, gravado com cada mensagem da pessoa.
- **Ferramentas próprias** `tela_consultar` (título da tela, elementos destacáveis visíveis que o perfil vê e o passo
  do guia, se houver; substitui `tela_elementos_listar`) e `tela_destacar` (só no assistente, sem permissão própria;
  filtradas pela permissão de cada elemento), passo "Olhando a sua tela"/"Mostrando na tela", regra
  `ASSISTANT_SCREEN_RULES` nas instruções. O destaque sai como linha NDJSON `client-action` (não gravada) e o navegador mostra o realce com a
  legenda e "Entendi"; no celular, minimiza o chat. Regras completas em `modules/guides.md`.

## Documentação do app no assistente

`list_app_docs`, `read_app_doc` e `search_app_docs` (as do MCP) valem para todos. Leem `aicontext/` a partir de
`process.cwd()`:

- na imagem Docker, pela cópia do `Dockerfile`;
- na Vercel, por `outputFileTracingIncludes` também para as rotas do turno e da confirmação.

## Fora desta entrega

- Anexos no chat.
- Retenção automática de conversas (a rotina de arquivar/expurgar do Opex).
- A pessoa ver e apagar o que o assistente lembrou sobre ela em "Meu perfil": hoje isso fica na aba do
  administrador.

## Abas com caminho próprio (ZC-27)

A aba **Agente Assistente** em Integrações › Agentes fica em `/administracao/integracoes/ia/assistente`, e as seções dela (**Geral, Ferramentas, MCPs, Skills, Memórias**) no caminho (`/administracao/integracoes/ia/assistente/<secao>`, ZC-27); o endereço antigo `?secao=` redireciona. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
