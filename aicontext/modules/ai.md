# Módulo: Inteligência artificial (integração e usos de IA)

Cópia adaptada do módulo de IA do my-tasks. Tudo que é de IA no CRM passa por aqui: provedores,
modelos, usos (features) e consumo. Nenhuma feature fala com um provedor diretamente.

## Onde fica

- Tela: **Administração › Integrações › Inteligência artificial** (`/administracao/integracoes/ai`;
  o atalho `/administracao/integracoes/ia` redireciona). Abas na URL (`?aba=`, padrão omitido), nesta
  ordem: **Provedores** (primeira e padrão), **Agente Atendente**, **Agente Classificador**, **Resumo**,
  **Transcrição de áudio** e **Leitura de documentos**.
- Provedores são **integrações-filhas** da `ai` no catálogo (`IntegrationDef.parent = "ai"`). A
  **lista padrão** é a mesma em todo o app, nesta ordem: **Google** (`gemini`/`ai_gemini`), **OpenAI**,
  **Anthropic**, **OpenCode Go** (`opencode-go`/`ai_opencode_go`), **DeepSeek**, **Command Code**
  (`command-code`/`ai_command_code`), **Vercel AI Gateway** (`vercel-gateway`/`ai_vercel_gateway`) e **JEV**. A fonte é
  `AI_PROVIDER_IDS`/`AI_PROVIDERS` (`providers.ts`); seletores, catálogo e testes derivam dela, sem
  lista paralela por tela. Só aparecem na aba Provedores (a lista principal de integrações esconde as
  filhas). Cada um tem o **chaveiro** (abaixo), teste de conexão (lista os modelos; o OpenCode Go e o
  Command Code, cujas listas são públicas, antes conferem a chave com um modelo inexistente, sem gastar cota; o
  Vercel AI Gateway, pelos créditos da conta) e debug como as demais integrações.
- O antigo **OpenCode servidor** (`opencode serve`, `ai_opencode`) saiu. A migração
  `ai-opencode-to-go` deixa os usos salvos com ele **sem provedor e desligados** (e limpa o fallback
  que apontasse para ele: o antigo `fallback` único ou o item da lista `fallbacks`), preservando instruções e limites; auditado como `UsoIA`. Também apaga o
  documento da integração `ai_opencode` (com a senha do servidor), auditado sem os valores.
- **OpenCode Go** (`src/lib/ai/opencode-go.ts` + `opencode-go-models.ts`, adaptados do My Tasks):
  inferência pelo gateway `https://opencode.ai/inference/go` com a chave `oc_sk_…` da assinatura.
  Cada modelo é chamado pela API que o catálogo do Go declara (Chat Completions pelo
  `@ai-sdk/openai` `.chat`, Responses, Messages ou Generate Content), base sempre dentro do gateway; o
  esforço de raciocínio (variante) vai pela opção `reasoning` da AI SDK. Catálogo com cache de 2 min
  e prazo de 5 s no caminho da geração (sem catálogo: Chat Completions, com aviso no log). O debug
  registra método, URL e cabeçalhos mascarados, nunca o corpo. Executa as ferramentas do CRM; imagem
  e áudio não são enviados (o turno trata como texto). Custo do Go não é medido (só tokens).
- **Command Code** (`src/lib/ai/command-code.ts` + `command-code-models.ts`, ZC-41): inferência pela
  Provider API `https://api.commandcode.ai/provider/v1` com a chave do Command Code (`Authorization: Bearer`;
  todo plano exceto o Go, que responde 403 `upgrade_required`). Chaveiro com `.env` legado
  `COMMAND_CODE_API_KEY`/`CMD_API_KEY`. Catálogo público `GET /models`; cada modelo é chamado pela rota que
  declara em `supported_endpoints`, na preferência Chat Completions (`@ai-sdk/openai` `.chat`) → Responses →
  Messages (`@ai-sdk/anthropic`, só Claude), sempre na mesma base (a SDK da Anthropic monta
  `${baseURL}/messages`). Catálogo com cache de 2 min e prazo de 5 s na geração (sem catálogo: Chat
  Completions, com aviso no log). O catálogo não informa raciocínio, então a **variante** (esforço
  `low`/`medium`/`high` pela opção `reasoning` da AI SDK) só aparece nos modelos que comprovadamente aceitam:
  Claude (rota Messages) e os de raciocínio da OpenAI (`^(o\d|gpt-[5-9])`); os demais ficam sem variante.
  Executa as ferramentas do CRM; imagem não é enviada (depende do modelo; o turno trata como texto), áudio e
  arquivo são recusados pela API. Mensagens pt-BR para 401, 403 (`upgrade_required`,
  `model_region_unavailable`, demais) e 429. O debug registra método, URL e cabeçalhos mascarados, nunca o
  corpo. **Consumo**: a aba Consumo é a mesma dos demais provedores (só tokens de `ai_usage_logs`; custo não
  informado). O Command Code não tem API de consumo documentada; as rotas `/alpha/billing/*` (não
  documentadas) não são usadas e o gráfico de uso acumulado ficou fora, por decisão do dono (24/11/2026).
  Permissões: as mesmas `integrations.ai.*` dos demais provedores, sem nó próprio.
- **Vercel AI Gateway** (`src/lib/ai/vercel-gateway.ts` + `vercel-gateway-models.ts`, ZC-44, migrado do CRM de
  origem): modelos de vários provedores no formato `provedor/modelo` (ex.: `anthropic/claude-sonnet-4.5`) pelas
  chaves em uso do chaveiro, em rodízio (`.env` legado `AI_GATEWAY_API_KEY`), pelo `@ai-sdk/gateway` (`createGateway({ apiKey })`,
  com o `fetch` de debug `sdkDebugFetch`: método, URL e cabeçalhos mascarados, nunca o corpo). Para os tipos do
  `@ai-sdk/provider` baterem, a AI SDK (`ai` e `@ai-sdk/*`) subiu junto para as versões da origem.
  - **Modelos**: `GET https://ai-gateway.vercel.sh/v1/models`, só os `type: "language"`; grupo = provedor
    dono (`owned_by`); variantes = valores de `reasoning_options[type=effort]` que a AI SDK aceita
    (`none`…`xhigh`; `max` fica de fora). A lista é pública, então o **teste de conexão confere a chave
    por `GET /v1/credits`** antes de listar (401/403 → "recusou a chave", 402 → "sem créditos", 429 → limite;
    REST com o `signal` do teste, porque o `getCredits()` do SDK não aceita sinal). Cache genérico de 2 min.
  - **Raciocínio**: a variante vai pela opção `reasoning` da AI SDK (como no OpenCode Go); o
    `@ai-sdk/gateway` repassa todas as opções da chamada ao Gateway. *Pendência* (herdada da origem): conferir
    com uma chave real que o Gateway aplica o esforço em todos os modelos; se não aplicar, tirar a variante
    (`variantLabel: ""`) e registrar na tarefa.
  - **Capacidades**: ferramentas, foto, áudio e arquivos ligados — quem decide se entende é o modelo
    escolhido (modelo que não entende responde com erro do provedor e aciona o fallback). Sem modelo de
    transcrição dedicada: na Transcrição de áudio só o modo `arquivo` (o modelo lê o arquivo de áudio).
  - **Custo real** de cada chamada: `providerMetadata.gateway.cost` de cada etapa da geração (texto em
    USD), somado e gravado em `costUsd` do registro de consumo (`gatewayCostOf`; ver "Consumo"), também no
    turno do Agente Assistente (lido das etapas do stream).
  - Sem ferramenta MCP nova: provedor, modelo, reservas e créditos ficam só na tela, por decisão do dono
    (ZC-44), como os demais provedores.

### Chaveiro de chaves de API (várias em uso, rodízio — ZC-53)

Modelo portado do Opex (`src/lib/ai/key-rotation.ts`, `src/lib/ai/api-keys.ts`, `ActiveItemRow`), **sem a chave
principal** por decisão do dono: cada chave só tem o estado "Em uso".

- Todos os provedores da lista padrão têm um **chaveiro**: várias chaves nomeadas e **várias em uso** por
  provedor (campo `keyRing` do `apiKey` no catálogo). Ficam em `integration_configs.apiKeys`
  (`{ id: key_…, name, secret cifrado AES-256-GCM, createdAt, updatedAt, createdBy }`) e as **em uso** em
  `integration_configs.selectedApiKeyIds` (única fonte de "em uso"; lida sempre por `selectedApiKeysOf` em
  `config.ts`, na ordem de cadastro, sem ids removidos). O antigo `activeApiKeyId` não é lido nem serve de
  reserva.
- **Regra**: com chaves cadastradas, sempre fica ao menos uma em uso. Tirar de uso a última em uso → 409
  `AI_API_KEY_LAST_ACTIVE`; remover a última em uso com outras cadastradas → 409 `AI_API_KEY_LAST_ACTIVE`;
  remover a **única** chave é permitido (o provedor volta ao `.env`, se houver, ou fica "Não configurado").
  A primeira chave (ou uma nova quando nenhuma está em uso) já entra em uso; as demais entram fora de uso.
- **Rodízio** (`src/lib/ai/api-keys.ts`, só servidor): `getAiProviderKeyPool` = chaves em uso que decifram (a
  que não decifra fica de fora, com log sem o segredo); chaveiro **vazio** → o rodízio é a chave do `.env`
  (`id: null`, consumo em "Sem chave identificada"). `requireAiProviderKeyOrder` gira a lista a cada uso
  (cursor por provedor, em memória do processo: A, B, A…) ou lança "X sem chave de API em uso: …".
  - **Troca em falha**: 401/403 (recusada), 402 (sem saldo) e 429 (limite ou cota) passam para a próxima
    chave; 5xx, rede e cancelamento não trocam. Com uma chave só, a resposta volta sem alteração. Todas
    falhando → `AiKeysExhaustedError` (um `AiProviderError`) com "Todas as chaves em uso do X falharam:
    “A” (HTTP 401, chave recusada), …" e `lastKeyId`; ela aciona a reserva entre provedores/modelos
    (`runWithAiFallback`) como qualquer falha do provedor.
  - Chamadas diretas (listas de modelos, JEV, catálogos e conferências do Go/Command Code, créditos do
    Gateway) usam `fetchWithKeyFailover` (`keys` fixa uma chave só, usado na conferência por chave).
  - SDKs da AI SDK (Google, OpenAI, Anthropic, DeepSeek, Go, Command Code, Gateway; geração e transcrição)
    recebem `createKeyFailoverFetch`: a SDK nasce com a primeira chave e o `fetch` troca o segredo em todos
    os cabeçalhos (`Authorization`, `x-api-key`, `x-goog-api-key`) pelo da chave da vez; `applyKey` põe o
    Bearer do Go/Command Code e `baseFetch` mantém o debug sem corpo. A chave que respondeu segue nos
    próximos passos da geração. Só corpos reenviáveis trocam de chave (string, bytes, `URLSearchParams` e,
    diferente do Opex, `FormData`/`Blob`, para a transcrição da OpenAI).
  - **Consumo**: `PreparedModel.apiKeyId` é um getter lido na hora de gravar o consumo (`generate.ts`,
    `transcribe.ts`); na falha, `lastKeyId` do `AiKeysExhaustedError` (`keysExhaustedFrom`, também dentro de
    `cause`). O JEV atribui à chave que respondeu; a espera de `retry-after` (429/529) só acontece quando a
    resposta volta (uma chave só ou 529); com várias, o 429 passa para a próxima.
- Resolução do valor (`resolveKeyRingSecret` em `config.ts`, usado para "configurado"): primeira chave em
  uso que decifra → se o chaveiro está **vazio**, a variável do `.env` legado → nada. Com chaves cadastradas
  e nenhuma em uso (ou ilegível), o provedor fica sem chave: o `.env` não substitui uma escolha do
  chaveiro. O `secretValues.apiKey` antigo é ignorado. A `version` da integração inclui os ids em uso
  (`ResolvedIntegration.selectedApiKeyIds`), então caches por versão se refazem quando a seleção muda.
- Migrações: `ai-provider-api-keys` — a API key única já salva vira a "Chave principal", em uso
  (`selectedApiKeyIds: [id]`; copia a caixa cifrada, sem decifrar; o legado fica como cópia). Remover essa
  chave ou substituir o segredo dela apaga também o `secretValues.apiKey` legado. `ai-provider-selected-api-keys`
  (logo depois, no boot) — documento com chaveiro e sem `selectedApiKeyIds` ganha `[activeApiKeyId]` (ou `[]`
  se o id não existe mais) e perde o `activeApiKeyId` (`$unset`, `strict: false`). Ambas idempotentes.
  Reverter o deploy depois dela exige regravar `activeApiKeyId` a partir de `selectedApiKeyIds[0]`.
- **Teste do provedor** (`AI_TESTERS`): o fluxo de antes (conferência do Go/Command Code/Gateway e lista de
  modelos) roda com o rodízio; depois, com duas ou mais em uso, `checkEachKey` confere cada chave (lista de
  modelos com ela ou a conferência sem custo) e devolve aviso "N de M chaves aceitas; falhou: “X” (motivo)".
- **Tela**: card **Chaves de API** na aba Configuração do provedor (`ApiKeysCard`, `ApiKeyItem` sobre o
  `ActiveItemRow` de `src/components/crm/active-item-row.tsx`, `InlineRenameField`, `ApiKeyFormDialog`,
  `RemoveApiKeyDialog`), no lugar do campo privado da API key, com o item do Opex no design system:
  - o card inteiro é um botão (`aria-pressed`) que **põe ou tira a chave de uso** ("Usar a chave X" /
    "Tirar a chave X de uso"); a em uso tem borda e fundo da marca, barra lateral e o selo "Em uso" animado;
    sublabel "Segredo definido · criada em dd/MM/yyyy"; contador animado "N de M em uso";
  - ações no hover/foco (sempre visíveis em toque): **Substituir segredo** (diálogo só com o segredo;
    mantém nome, id e consumo), **Renomear em linha** (Enter salva, Esc cancela, mesmo schema da API) e
    **Remover** (confirmação com o texto conforme o caso: única chave, em uso com outras, fora de uso);
  - tirar de uso ou remover a última em uso (havendo outras) avisa por toast sem chamar a API;
  - pôr/tirar de uso é otimista; a falha avisa e o chaveiro é relido (sem restaurar cópia antiga). Pôr e
    tirar compartilham o `scope` do provedor (rodam em série) e todas as mutações releem o chaveiro uma
    única vez, quando a última termina (`mutationKey` comum);
  - chaveiro vazio com chave no `.env` mostra "usando a chave do arquivo .env"; carregamento em skeleton,
    erro com "Tentar novamente"; somente leitura sem `integrations.ai.edit` (card não clicável, sem ações).
- **API** (sessão; rotas internas, fora do OpenAPI): `GET`/`POST /api/ai/providers/{provider}/keys`,
  `PATCH`/`DELETE …/keys/{keyId}` e `PATCH …/keys/{keyId}/selection` (`{ selected: boolean }`; corpo inválido
  → 400 "Informe se a chave fica em uso"). A antiga `POST …/activate` foi removida. Leitura com
  `integrations.ai.view`; o resto com `integrations.ai.edit`. Erros: 404 provedor ou chave desconhecidos, 409
  `AI_API_KEY_NAME_TAKEN`, 409 `AI_API_KEY_LAST_ACTIVE`, 409 `AI_API_KEY_CONFLICT` (o chaveiro mudou entre a
  leitura e a gravação; pôr/tirar de uso é atômico com `$addToSet`/`$pull`, e a remoção só grava se o estado lido
  ainda vale — remoções ou desmarcações simultâneas não deixam chaves cadastradas sem nenhuma em uso), 409 `SECRET_BOX_KEY_MISSING`.
  O PATCH genérico de integrações recusa gravar o `apiKey` desses provedores.
- Efeitos: auditoria `ChaveApiIA` (`{provedor}:{keyId}`; marcar/desmarcar grava `antes`/`depois` com
  `{ name, emUso }`; o segredo só aparece como "(definido)"/"(substituído)"), evento `ai-provider-keys-updated`
  (`{ provider }`) no canal privado global da integração do provedor e, quando o rodízio muda, limpeza do
  catálogo de modelos e novo teste do provedor depois da resposta.
- Sem ferramenta MCP: chaves são credenciais (operações que criam acesso ficam fora do `MCP_TOOLS`) e o dono
  decidiu na ZC-44 que provedores ficam só na tela. Nenhum guia cita o chaveiro (sem versão nova de guia).
- Diferenças do Opex: sem chave principal (sem estrela, "Tornar principal" nem rota `…/primary`); chave do
  `.env` como rodízio de uma chave; `FormData`/`Blob` reenviáveis (transcrição); Vercel AI Gateway no
  rodízio e com os créditos somados; mutações da tela com releitura única em vez do snapshot com reversão.
- **Página do provedor** (`/administracao/integracoes/ai_jev`, `/ai_gemini`…; `AiProviderEditorForm`,
  escolhido pelo `EditorForm` via `aiProviderOfIntegration`): abas na URL (`?aba=`, padrão omitido)
  **Configuração** (padrão: campos, chave e ações), **Modelos** (lista só de leitura com busca
  fuse.js, virtualizada, "Atualizar" com `?fresh=1`; com alterações não salvas pede salvar antes) e
  **Consumo** (abaixo). Trocar de aba com alterações não salvas pede descarte ("Descartar as
  alterações?", `UnsavedChangesDialog`). Todos os provedores
  têm as três abas (`AI_PROVIDER_TABS`). Portada do Smart Desk. Imediatamente à esquerda do título, em todas as
  abas, o botão **Voltar aos provedores** (só ícone `ArrowLeft`, com dica e o mesmo nome acessível,
  `AI_PROVIDERS_BACK_LABEL`) leva à lista de provedores (`/administracao/integracoes/ai`, que abre a aba
  Provedores); é a prop `back` do `DetailHeader`/`PageHeader`, que as demais integrações não usam (ZC-67). Como a
  trilha e o menu, o botão sai sem perguntar sobre alterações não salvas (a página não usa `useUnsavedChangesGuard`).
- **JEV** (`ai_jev`, TypeSafe): modelo de **decisão estruturada** — recebe um estado e perguntas
  tipadas e devolve respostas (sim/não com probabilidade, escolha com confiança, nota numa escala);
  **não gera texto** (`supportsTextGeneration: false`). API key pelo chaveiro (ou
  `JEV_API_KEY`/`TYPESAFE_API_KEY` com o chaveiro vazio). Não aparece no seletor de provedor dos usos (`AI_TEXT_PROVIDER_IDS`; a API recusa)
  e `generateAi` recusa o JEV. É usado como **ferramenta de decisão dos agentes** (abaixo).
- Permissões: `integrations.ai.view/.edit/.explore` para a integração e os provedores (ver
  `permissions.md`).

### Plano de cobrança da chave (ZC-63, portado do Opex OPE-203)

- Cada chave do chaveiro tem um plano em `apiKeys[i].billing` (ausente = **Pago por uso**), lido por `billingOf`
  (`src/features/ai-billing/schemas.ts`, módulo puro; o mesmo `aiKeyBillingSchema` — união `usage | subscription |
  credits` — vale na API e no formulário):
  - **Assinatura**: mensalidade, moeda (US$/R$), dia de renovação (1–31; 31 vira o último dia nos meses curtos) e
    IOF/spread (%) opcional.
  - **Créditos**: valor de face (US$), valor pago e a moeda (0 = concedidos), início (vazio = data em que o plano
    foi salvo, `setAt`), validade e "esgotado em" (opcional).
- Provedores com plano (`AI_BILLING_PROVIDER_IDS`, `src/features/ai/api-keys.ts`): Google, OpenAI, Anthropic,
  OpenCode Go, DeepSeek, Command Code e **Vercel AI Gateway** (créditos e BYOK). O **JEV fica fora** (sempre pago
  por uso): sem ação nem resumo do plano.
- Tela: ação **Plano de cobrança** (ícone `Receipt`) em cada `ApiKeyItem` abre o `ApiKeyBillingDialog`
  (`OptionTabs` Pago por uso | Assinatura | Créditos, troca animada, `FORM_GRID`). O item mostra "Plano: …"
  (`billingSummary`) e os avisos (`billingNotices`).
- API: `PATCH /api/ai/providers/{provider}/keys/{keyId}/billing` (sessão + `integrations.ai.edit`; 400 Zod, 404
  chave desconhecida ou provedor sem plano). `updateAiKeyBilling` (`src/features/ai/server/api-keys.ts`, o único
  caminho que grava no chaveiro) grava `billing` com `setAt` (renovado só quando a modalidade muda), audita
  `ChaveApiIA` com o plano antes/depois (nunca o segredo), não mexe no rodízio (sem reteste nem cache limpo), publica
  `ai-provider-keys-updated` no canal do provedor **e** em `private-integration-ai` (painel de custos). Plano igual
  não grava nem audita.
- DTO da chave: `billing` (sem `setAt`) e `billingNotices` (`src/features/ai-billing/server/key-notices.ts`; falha
  só tira os avisos): créditos vencidos, esgotados, ainda não iniciados ou "O CRM já usou US$ X de US$ Y (custo de
  tabela); restam US$ Z"; na assinatura, "Ciclo atual (desde dd/mm): … rateado(s) em N dia(s) com uso; M dia(s) sem
  uso, ociosidade de … (não atribuída a nenhum agente)"; e chaves da mesma assinatura (mesma conta na API de cota)
  com valores diferentes.

## Código

| Camada | Arquivos |
|---|---|
| Provedores (puro) | `src/lib/ai/providers.ts` — capacidades `supportsTools`, `supportsImage`, `supportsAudio`, `supportsTranscription`, `supportsFiles` (lê PDF e imagem como arquivo: Google, OpenAI, Anthropic e Vercel AI Gateway), `supportsSampling`, o rótulo da variante e a origem do custo (`usageCost`: `tariff`/`reported`/`null`); `AI_TRANSCRIPTION_PROVIDER_IDS`, `AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS` e o catálogo fixo `AI_TRANSCRIPTION_MODELS` |
| Clientes (servidor) | `src/lib/ai/provider-clients.ts` — catálogo de modelos pela REST de cada provedor e o `LanguageModel` da **Vercel AI SDK** (`@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/deepseek`; OpenCode Go em `opencode-go.ts`; Command Code em `command-code.ts`; Vercel AI Gateway em `vercel-gateway.ts`, pelo `@ai-sdk/gateway`), com o rodízio das chaves em uso do chaveiro e troca em falha (`api-keys.ts`) |
| Geração | `src/lib/ai/generate.ts` — `generateAi()` (com ou sem ferramentas; laço de ferramentas com `stopWhen` e `prepareStep`), tempo-limite, `maxRetries`, **fallbacks** (`fallbacks`, `canFallback`, `onFallback`) e o registro de consumo (com o custo informado pelo provedor, `PreparedModel.readCost`); nunca lança (`{ ok: false, error, failure }` com mensagem pt-BR) |
| Fallback (puro) | `src/lib/ai/fallback.ts` — `classifyAiFailure` (provedor / cancelado / resposta inválida) e `runWithAiFallback` (percorre a lista em ordem; `allFailedMessage` quando todos falham) |
| Transcrição | `src/lib/ai/transcribe.ts` — `transcribeAi()` em dois modos: **`dedicado`** (`experimental_transcribe` da AI SDK com `prepareTranscriptionModel`: `openai.transcription` com `language: "pt"`, `google.transcription` com `languageCodes: ["pt-BR"]`) e **`arquivo`** (`generateAi` com o áudio como parte `file`, temperatura 0, instruções fixas `TRANSCRIPTION_FILE_INSTRUCTIONS` — transcrever literalmente em pt-BR, sem resumir/traduzir/comentar, vazio sem fala — e limpeza `cleanTranscript`: espaços, prefixo "Transcrição:" e aspas em volta do texto inteiro). Tempo-limite, sem novas tentativas da SDK, consumo com `feature: "transcription"` (no modo arquivo, registrado pelo `generateAi`); nunca lança |
| Consumo | `src/lib/ai/usage.ts` — `recordAiUsage()`, usado pela geração e pelo JEV (publica `ai-usage-recorded`); `src/lib/ai/usage-events.ts` (puro: evento, tarifa do JEV, retenção); leitura em `src/features/ai/server/usage.ts` |
| Custo de tabela (ZC-63) | `src/lib/ai/pricing/*` — tipos e cálculo puros (`types`, `compute`, `usage`, `deepseek`, `models-dev`, `command-code`, `vercel-gateway`, `jev`, `call` = preço da chamada por etapa), `server.ts` (`createStepPricer`: catálogos com prazo de 8 s, cópia em memória e em `ai_price_catalogs`) e `record.ts` (`callCostFields`, ponto único usado pela geração, pelo assistente e pelo JEV); `src/lib/ai/provider-cost.ts` (leitor do custo nas respostas do OpenCode Go) |
| Custo efetivo (ZC-63) | `src/features/ai-billing/*` — puros: `schemas` (plano), `effective`, `credits`, `cycle`, `money`; servidor: `billing-context` (`buildBillingLookup`), `usage-costs` (`computeAiCosts`/`computeProviderCosts`, agregação única), `fx` (PTAX), `subscription-days` + `quota/*` (APIs de cota do Go e do Command Code), `key-notices`, `testers`; `src/features/ai/costs.ts` (puro: agentes, schema do painel, DTOs) |
| JEV | `src/lib/ai/jev.ts` (servidor: `listJevModels`, `askJevSystemOne` → `POST /v1/systemone`, prazo padrão de **3 s** para a chamada inteira, no **429/529 uma nova tentativa** respeitando `retry-after` se couber no prazo — senão "O JEV está no limite de requisições"/"sobrecarregado" —, corpo em bytes para o debug da integração não registrar o estado da conversa), `src/lib/ai/jev-decisions.ts` (puro: tipos com instruções e critérios estruturados, entrada da ferramenta, **três faixas** `classifyNoul`) e `src/lib/ai/jev-tool.ts` (ferramenta genérica `consultar_jev`) |
| Catálogo | `src/lib/ai/catalog.ts` — situação dos provedores e modelos (cache de 2 min por versão da configuração) |
| Usos | `src/features/ai/server/settings.ts` (`ai_feature_settings`, um documento por uso, validado pelo schema Zod do uso; auditoria `UsoIA`; evento `ai-feature-updated` no canal `private-integration-ai`) |
| Resumo | `src/features/ai/server/summary.ts` + `src/features/ai/summary.ts` (puro) |
| Memórias globais e da empresa | `src/features/ai/server/agent-memory-service.ts` sobre o Engramind (canais `zaturno/vendedor/global` e `zaturno/empresas/<companyId>`; ver `engramind.md`) |
| UI | `src/features/ai/components/**` (`AiEditorForm`, `ProviderModelCard`, `ProviderModelFields` — o seletor de provedor/modelo compartilhado —, `FallbackListSection`, `FeatureFormShell`, abas dos usos, `api-keys/*`); o card das memórias globais é o universo do agente (`AgentMemoryUniverseCard`, ver `engramind.md`) |

## Usos de IA

| Uso | Para quê | Configuração |
|---|---|---|
| **Agente Atendente** (`sales-agent`) | Atende no WhatsApp (ver `sales-agent.md`) | Ligado, provedor/modelo/variante, temperatura, máximo de tokens, lista de reservas (`fallbacks`, só com ferramentas), instruções-base do fluxo, tempo-limite (padrão 30 s), janela de agrupamento (8 s), tamanho máximo da mensagem (700), **retenção dos logs do Simulador** (`simulatorLogDays`, 1–365 dias, padrão 7, ZC-70; vale para todas as empresas e para os próximos turnos, ver `sales-agent.md`, "Simulador"), regras fixas (somente leitura), **memórias globais** |
| **Resumo** (`summary`) | Dá acabamento à necessidade da nota de passagem (as memórias não passam mais por ele: o título vem do Redator do Engramind, ZC-2) | Ligado, provedor/modelo, lista de reservas (`fallbacks`), instruções e tamanho máximo do resumo |
| **Leitura de documentos** (`knowledge-reading`) | Lê os documentos da Base de conhecimento do Agente Atendente (lotes de 10 páginas do PDF e imagens, transcritos em Markdown) e extrai as sugestões de famílias, fichas e atributos (ver `sales-agent.md`, "Base de conhecimento") | Ligado, provedor (só os que leem arquivo, `supportsFiles`; os demais aparecem desabilitados com "não lê PDF nem imagem", também nos fallbacks), modelo, variante, amostragem, lista de reservas (`fallbacks`), instruções-base e **tempo-limite por lote** (30–300 s, padrão 120). **Sem configuração salva, segue o provedor, o modelo e o liga/desliga do Agente Atendente** quando ele lê arquivos (mesmo chaveiro); salvar a aba passa a valer a escolha própria. Indisponível: o envio de documento é recusado (409 `AI_UNAVAILABLE`) |
| **Agente Assistente** (`assistant`, aba `assistente`) | Assistente conversacional do FAB (ver `assistant.md`) | Ligado (nasce desligado), **nome de exibição** (padrão "Agente Titania"), **avatar das respostas** (`avatar`: tamanho, marca, espaçamentos, fundo/contorno e opacidade — regras em `assistant.md`, "Avatar das respostas"), provedor/modelo/variante/amostragem/lista de reservas (`fallbacks`, só com ferramentas), modelo do título, instruções, ferramentas desligadas e ajustes de confirmação; seções Ferramentas, MCPs, Skills e Memórias |
| **Transcrição de áudio** (`transcription`) | Transcreve, em português, os áudios recebidos no Atendimento (ver `conversations.md`); é o texto que o Agente Atendente lê | Ligado, provedor (**OpenAI**, **Gemini** e **Vercel AI Gateway**; os demais aparecem desabilitados com "não transcreve áudio"), modelo, `modo` (definido pelo grupo do modelo), lista de reservas (`fallbacks`, cada item com o próprio `modo`), tempo-limite por tentativa (10–120 s, padrão 60) e idioma fixo pt-BR (só leitura). Sem amostragem nem variante |

- O Agente Atendente só aceita provedor que execute as ferramentas do CRM (`supportsTools`);
  provedor sem a capacidade aparece desabilitado com o motivo. Áudio com transcrição vai ao agente como texto, com
  qualquer modelo; áudio sem transcrição (uso desligado) e foto só vão como arquivo a provedores com
  `supportsAudio`/`supportsImage`; sem a capacidade, o agente responde "Não consegui entender…".
- A Transcrição de áudio é global (vale para todas as empresas) e independe do Agente Atendente.
- **Modos** (`transcriptionModesOf` em `providers.ts`): `dedicado` = modelo de transcrição do
  catálogo fixo `AI_TRANSCRIPTION_MODELS` (`gpt-4o-mini-transcribe`, `gpt-4o-transcribe`,
  `whisper-1`, `gemini-3.5-transcribe`), para provedores com `supportsTranscription`; `arquivo` =
  modelo comum que ouve áudio (`supportsAudio`), recebendo o arquivo. Hoje o **Gemini** tem os dois,
  o **Vercel AI Gateway** só o `arquivo` (`AI_DEDICATED_TRANSCRIPTION_PROVIDER_IDS` = Gemini e OpenAI)
  e a **OpenAI** só o dedicado (`gpt-4o-audio-preview` fica de fora: ligar `supportsAudio` na OpenAI
  também mandaria áudio do Agente Atendente a ela). O schema valida: `dedicado` exige modelo do
  catálogo do provedor; `arquivo` exige provedor que ouve áudio ("… não ouve áudio: escolha um modelo
  de transcrição"). Configuração salva antes dos modos carrega como `dedicado` (o padrão completa os
  campos ao carregar; o schema não tem `.default()`). `availabilityOf` recusa o modo que o provedor
  não oferece.
- **Seletor de modelo** (`ProviderModelCard transcription` + `ModelPicker kind="transcription"` +
  `useTranscriptionModels`/`transcriptionModelOptions`): dois grupos no `SearchPicker` (`groupOf`) —
  **Modelos de transcrição** (fixos) e **Modelos que ouvem áudio** (lista do provedor, com
  "Atualizar"; sem embedding, imagem, vídeo e TTS). Id repetido fica só no primeiro grupo. Escolher
  o modelo grava o `modo`; trocar de provedor volta a `dedicado`. Abaixo do seletor, uma linha
  animada diz como o áudio é transcrito. Falha na lista do provedor mostra um aviso e mantém os
  modelos de transcrição.
- Disponibilidade do uso (`availabilityOf`): ligado, provedor e modelo escolhidos, ferramentas
  quando exigidas, leitura de arquivo quando exigida (`needsFiles`) e provedor configurado. Indisponível = o agente não responde e as conversas
  seguem para os vendedores.
- **Seletor único** (`ProviderModelFields`): abas de provedor da lista padrão (`OptionTabs`; os que não
  servem ao uso ficam desabilitados com o motivo), busca de modelo (`ModelPicker`) e variante. É o
  mesmo no principal, no fallback, na transcrição e nas Decisões com o JEV (só JEV, sem abas).

### Fallbacks de provedor/modelo (lista)

- Cada seletor tem uma **lista ordenada e sem limite** de provedores/modelos de reserva (`fallbacks:
  [{ provider, model, variant }]`, nasce vazia; na transcrição cada item tem o próprio `modo`; nas
  Decisões com o JEV, outros modelos do JEV). Vale para todos os usos com provedor/modelo (Agente
  Atendente, Agente Assistente, Resumo, subagentes do Classificador, Agente Garimpeiro, Transcrição de áudio, Leitura de documentos e
  Decisões com o JEV). Migrado do CRM de origem na ZC-44.
- **Tela** (`FallbackListSection`): título "Provedores de reserva (fallback)" ("Modelos de reserva" no
  JEV) com a explicação; cada item é um cartão tracejado "1º fallback", "2º fallback"… com o MESMO
  seletor e o mesmo filtro do principal (`ProviderModelFields`) e o botão de remover ("Remover 2º
  fallback"); "Adicionar fallback" inclui um item vazio no fim e leva o foco a ele; remover devolve o
  foco ao botão. Lista vazia mostra "Sem fallback: se o principal falhar, o uso falha.". Itens entram e
  saem com Framer Motion (altura e opacidade; só opacidade com movimento reduzido), com chaves estáveis
  (`useStableKeys`) para animar a saída do item removido. Somente leitura: sem adicionar nem remover. A
  ordem da lista é a ordem das tentativas (sem reordenar por arrastar, como na origem).
- **Validação** (`checkFallbacks`, erros no índice do item, `fallbacks.{i}.provider`/`.model`): cada
  item exige provedor e modelo, não repete o principal ("Igual ao provedor e modelo principais") nem
  outro item ("Repetido na lista de fallbacks"), e o provedor atende o que o uso exige (ferramentas no
  Agente Atendente e no Agente Assistente, arquivos na Leitura de documentos, modo de transcrição).
- **Configurações antigas**: o antigo `fallback` (objeto) vira lista de um item; `null` ou ausente, lista
  vazia (`withFallbackList` na leitura e na gravação, também em `jev`). Nada se perde. A migração
  `ai-fallback-list` regrava os documentos de `ai_feature_settings` no formato novo (idempotente).
- **Quando troca**: toda falha do provedor na tentativa anterior — credencial recusada, provedor não
  configurado (sem chave em uso), limite/cota (429), erro do servidor, rede e tempo-limite
  (`classifyAiFailure`, pela classe/nome do erro e pelo sinal de cancelamento). O 1º item é tentado; se
  falhar, o 2º, e assim até a lista acabar. **Não troca** no cancelamento por quem chamou nem em
  resposta inválida (o provedor respondeu, mas sem resultado utilizável: JSON inválido, ferramenta
  inexistente, "O JEV não devolveu respostas") — em qualquer tentativa, isso encerra a cadeia. Itens
  iguais a uma tentativa anterior são pulados. Cada tentativa tem o **próprio tempo-limite** do uso:
  no pior caso o uso leva (1 + N) × o tempo-limite (o texto de ajuda avisa).
- **Mensagens**: sem fallback, a mensagem original é mantida; se todos falharem, `allFailedMessage`:
  "Todos os provedores falharam. OpenAI (principal): …; Anthropic (1º fallback): …; Google (2º
  fallback): …".
- **Agente Atendente**: cada fallback refaz o turno do zero **só se nenhuma ferramenta com efeito rodou**
  (criar/atualizar/remover memória do contato, pedido de cotação; conferido antes de cada troca);
  leituras (busca, preço, estoque) não impedem. A decisão da tentativa anterior é descartada. Anexos
  que o provedor de reserva não lê (imagem/áudio) viram o texto "(anexo não lido pelo modelo de reserva)".
- **Agente Assistente**: as reservas que executam ferramentas entram na ordem da lista (as demais e as
  repetidas ficam de fora) e só assumem antes de qualquer texto ou ferramenta emitidos (ver `assistant.md`).
- **Produtos afins do Classificador**: cada fallback pode ser do outro tipo (texto ↔ JEV)
  (`chooseAffinities`).
- **Disponibilidade**: com o principal indisponível e algum item da lista utilizável, o uso fica
  disponível e o motivo do principal aparece com "(usando o provedor de reserva)".
- Cada troca vai ao log (aviso, com a posição) e ao consumo (`fallback: true`); não há aviso no
  Atendimento.

- O Agente Atendente tem ainda o card **Decisões com o JEV** (`jev: { enabled, model, fallbacks }`, padrão
  desligado; ligado exige o modelo). Ligar sem o provedor JEV configurado responde **409
  `JEV_NOT_CONFIGURED`** (o interruptor também fica desabilitado, com aviso e link para o
  provedor). O JEV decide só quando está seguro (três faixas; ver `sales-agent.md`). Desligado,
  incerto ou com falha, vale o modelo de texto; o JEV nunca afeta a disponibilidade do uso.
- Card **Mensagens de robô** (ZC-69, `robo: { fonte, provider, model, variant, instructions }`, `RobotCheckCard`): quem
  responde "é robô?" antes de o agente atender, sempre numa chamada própria antes de abrir o atendimento. "Quem
  confere" (`OptionTabs`): **JEV** (padrão; usa o modelo e as reservas das Decisões com o JEV — com elas desligadas, o
  card avisa que valem só os sinais do CRM), **O mesmo do agente** (provedor, modelo, variante e reservas do uso) ou
  **Outro provedor** (só provedores de texto; exige provedor e modelo). **Instrução da pergunta** editável (padrão em
  inglês, até 2.000 caracteres); o CRM acrescenta os exemplos e o formato da resposta. Documento salvo antes recebe o
  padrão. Cada empresa liga a confirmação em Assuntos e passagem (ver `sales-agent.md`, "Mensagens de robô"). Consumo
  no uso "sales-agent". Não vai ao MCP (configuração da integração).

### Agente Classificador (interruptor global e três subagentes)

No topo da aba fica o **interruptor global** (uso `classificador`, `ClassificadorGlobalCard`):
- schema `{ enabled }`, sem provedor nem modelo; nasce desligado;
- grava na hora, com resposta otimista; desligar pede confirmação;
- desligado, o Agente Classificador para em todas as empresas e os três subagentes ficam
  indisponíveis com o motivo `CLASSIFICADOR_GLOBAL_OFF_REASON` (`availabilityOf`), mesmo ligados;
- mudar o interruptor avisa, depois da resposta, as empresas com o Classificador ligado e, ao religar,
  reclassifica cada uma (`onClassificadorGlobalChanged`).

Efeitos nas empresas: `classificador.md`. O toast diz "Agente Classificador ligado/desligado em todas as
empresas" (`useSaveAiFeature` aceita `successMessage`).

**API dos usos:** `GET`/`PUT /api/ai/features/{uso}` aceitam qualquer uso de `AI_FEATURE_IDS`
(senão 404 "Uso de IA não encontrado"). O `PUT` valida com o schema do próprio uso
(`aiFeatureSchema`, vindo de `FEATURES`), sem lista paralela na rota. Uso novo só precisa de entrada
em `AI_FEATURE_IDS` e em `FEATURES` (o tipo obriga o schema).

Abaixo dele, uma sub-aba por subagente
(`ClassificadorFeatureTab`, mesmo desenho das abas de Configurações), cada uma com provedor, modelo e
instruções-base:
- `classificador-explanation` (Explicação da classe): só texto;
- `classificador-weights` (Sugestão de pesos e cortes): só texto;
- `classificador-affinities` (Sugestão de produtos afins): texto **ou JEV**. `ProviderModelCard` aceita
  o JEV com `allowJev`, e ligar com o JEV exige o provedor configurado (409 `JEV_NOT_CONFIGURED`).

Regras de uso e dados enviados: `classificador.md`.

### Agente Garimpeiro (ZC-50)

Aba `agente-garimpeiro` (depois do Agente Classificador), uso `garimpeiro` (`garimpeiroFeatureSchema`, `needsTools`):
interruptor global no topo (`GarimpeiroGlobalCard`, grava na hora com resposta otimista; desligar pede confirmação) e
as sub-abas no caminho `configuracao` (modelo com reservas, tempo-limite, instruções, dados obrigatórios e opcionais
arrastáveis, motor de busca, pontuação com o JEV e a rotina espelhada dos Crons), `memorias` (universo global do
agente) e `execucoes` (todas as empresas, filtro por empresa na URL). Ligar com o JEV sem chave → 409
`JEV_NOT_CONFIGURED`; com o motor sem integração → 409 `SEARCH_ENGINE_NOT_CONFIGURED`. Desligado, nenhuma empresa
garimpa (`isGarimpeiroGlobalOn`). `generateAi` aceita `onUsage` para somar os tokens na execução. Regras: `garimpeiro.md`.

### Nome do agente nos dados gravados (ZC-21)

As instruções-base padrão dizem "Você é o **Agente Atendente**…"; as da Leitura de documentos, do
Resumo e o prompt das fichas de conhecimento dizem "agente de **atendimento**". A migração
`agent-rename-atendente` (`src/lib/db/migrations/agent-rename-atendente.ts`, depois da
`sales-agent-instructions-v3`, idempotente) troca nos dados gravados:

- `ai_feature_settings`: "Agente Vendedor" → "Agente Atendente" nas instruções do `sales-agent` e
  "agente de vendas" → "agente de atendimento" nas da `knowledge-reading` e do `summary` (inclusive
  texto editado), com auditoria `UsoIA` (`userId: "system"`, antes/depois das instruções);
- `quotes.envios[].userNome` dos envios do agente (`userId: null`): "Agente Vendedor (nome)" → "Agente Atendente (nome)";
- rótulos salvos das rotinas `agente-vendedor-leitura-documentos` e `agente-vendedor-limpeza-base` na
  integração Crons (voltam ao rótulo do catálogo);
- `engramind_state` (rótulo do passo "agent" da configuração automática) e `engramind_pending_writes`
  (`body.origin.label` das gravações do agente).

Ficam como estão: `audit_logs` (coleção capped: o Mongo recusa atualização que aumente o documento),
`integration_logs` (histórico), as memórias já gravadas no Engramind (o CRM exibe o autor pela
constante) e textos escritos pelas pessoas (descrições de campos personalizados, benefícios dos planos,
configurações das empresas).

## JEV como ferramenta de agentes

- `createJevDecisionTool({ model, state, usage, onDecision })` devolve a ferramenta `consultar_jev`
  (Vercel AI SDK) para qualquer agente. O modelo formula a pergunta (`sim_nao`, `escolha` com
  opções, `nota` com a escala); o **estado é montado pelo CRM** (a mesma lista positiva do agente),
  então o JEV nunca recebe dado fora do contexto do agente.
- **Três faixas** (`JEV_TOOL_THRESHOLDS`: sim ≥ 0,70, não ≤ 0,30; escolha e nota pela confiança ≥
  0,70): resposta segura é **vinculante** (`vinculante: true`); incerta devolve `{ incerto }` e o
  agente decide sozinho. Falha ou tempo-limite não lança: devolve `{ erro }`.
- **Ainda sem uso.** O Agente Atendente não usa a ferramenta: o código consulta o JEV nos pontos fixos
  do turno (ver `sales-agent.md`). Fica pronta para o próximo agente.

## Memórias (global, empresa e contato)

- **Fonte: Engramind** (ZC-2; ver `engramind.md`). Global → canal `zaturno/vendedor/global`; da
  empresa → `zaturno/empresas/<companyId>`; do contato → `zaturno/empresas/<companyId>/contatos/<contactId>`.
  Não há mais `agent_memories`/`contact_memories` no Mongo.
- **Universo do agente** (ZC-36; `AgentMemoryUniverseCard`, ver `engramind.md` › "Universo do agente nas telas do
  CRM"): as memórias aparecem como partículas em anéis em volta do agente (layout fixo aprovado, mais novas por fora,
  agrupadas por similaridade), com o título da memória no Engramind (o do Redator; enquanto não fica pronto, a
  primeira frase). Clicar abre o card com o texto completo e as ações: editar, ativar/desativar, fixar, mover (só
  entre os canais do escopo) e excluir de vez (com confirmação); "Nova memória" grava no canal do escopo. O texto é
  gravado **como escrito** (o uso "Resumo" não formata memórias). Sem `integrations.ai.edit`, só leitura (ações
  desabilitadas e 403 no servidor).
- Autor: a origem da última gravação (`last_origin`): `usuario` (id de quem escreveu → nome) ou
  `agente-vendedor` ("Agente Atendente").
- Até 50 ativas por escopo (global/empresa; `409 MEMORY_LIMIT` ao criar, reativar ou mover para o canal). Excluir
  global/empresa apaga no Engramind (a auditoria `MemoriaAgente` guarda o texto).
- Engramind fora do ar ou integração sem configuração: as telas recebem **503** acionável
  ("Engramind indisponível no momento. Tente novamente em instantes." / "Configure a integração
  Engramind…"), sem fila — a pessoa está na tela.
- Tempo real: além do aviso da própria gravação, o webhook do Engramind avisa as telas quando a
  memória muda fora do CRM (rede no Opex) ou quando o título do Redator fica pronto.
- Globais: aba Agente Atendente da integração. Da empresa: Configurações › Agente Atendente ›
  Memórias. Do contato: criadas só pelo agente (ver `sales-agent.md`).
- Pelo assistente e pelo MCP (ZC-28): as da empresa por `agente_vendedor_memorias_*` (rotas da empresa); as globais por
  `agente_vendedor_memorias_globais_*`, só para perfil **sem restrição de empresa** (`companyAccess: "all"`) e com
  `integrations.ai.view`/`.edit` — com restrição, `FORBIDDEN`. O mesmo serviço, o mesmo limite de 50 e a mesma auditoria.
- O Agente Assistente pode ter **nome e cor do botão** alterados por `agente_assistente_config_salvar` (`saveAiFeature`,
  mesma auditoria e tempo real); o resto do uso `assistant` só pela tela (ver `mcp.md`).

## Consumo

`ai_usage_logs`: uso, empresa (quando houver), provedor, modelo, **chave usada** (`apiKeyId`; `null`
= chave do `.env` ou registro anterior ao chaveiro), **tentativa de fallback** (`fallback`), tokens,
**custo informado pelo provedor** (`costUsd`: Vercel AI Gateway e, desde a ZC-63, OpenCode Go = `cost + allowance`;
`null` = não informado), duração e erro (índice `provider + apiKeyId + createdAt`, migração `ai-usage-key-index`). **Nunca**
guarda o conteúdo enviado ao modelo nem a resposta. Expira em 180 dias. Cada chamada ao JEV gera
uma linha com `provider: "jev"` e a versão que respondeu (nova tentativa no 429/529 incluída na
mesma linha).

Desde a ZC-63 cada linha guarda também:

- `startedAt` (início da chamada: vale para a janela de pico do DeepSeek);
- `tokenDetails` (`noCache`, `cacheRead`, `cacheWrite`, `output`, `reasoning`, de `inputTokenDetails`/
  `outputTokenDetails` da SDK `ai` 7; `null` = o provedor não informou);
- `listCost` — **custo de tabela** (quanto a chamada custaria paga por uso): `usd`, `source`, o preço congelado
  (`price`, com a faixa: pico, fora de pico ou contexto longo), `estimated` e `missingReason` (sem preço, com o
  motivo — nunca zero);
- `billing` do OpenCode Go (`source`, `allowanceUsd`, `listCostUsd`, lidos do corpo da resposta).

### Custo de tabela (ZC-63)

- Calculado ao registrar (`callCostFields`, `src/lib/ai/pricing/record.ts`), na geração (`attemptGenerate`), no
  turno do Agente Assistente, no JEV e na transcrição. **Cada etapa** do laço de ferramentas é cobrada com a própria
  `usage` (`result.steps[i].usage`, a faixa de contexto vale por etapa) e o total vai para o registro; uma etapa
  sem preço deixa a chamada sem preço. A hora de início vale para a chamada inteira. O custo do Go é lido **na
  hora de registrar** (`PreparedModel.readBilling()`), nunca na preparação: depois de um fallback, o registro traz o
  preço do modelo que atendeu. Falha ao calcular vira "sem preço" com o motivo (nunca derruba o uso de IA). Fonte de
  catálogo que falha fica registrada por 90 s (`PRICE_CATALOG_FAILURE_BACKOFF_MS`): nessa janela as chamadas usam a
  última cópia boa ou ficam sem preço, sem nova busca nem espera do prazo de 8 s.
- Faixas: a de contexto sai da entrada; cache lido/escrito sem preço próprio usa o preço de entrada; a saída é
  cobrada pelo total, com o reasoning dentro dela.
- Fontes por provedor:
  - **DeepSeek**: tabela oficial (api-docs.deepseek.com) — `deepseek-flash` e `deepseek-v4-pro`, nomes antigos do
    Flash cobrados como Flash. **Pico** seg–sex, 01:00–04:00 e 06:00–10:00 UTC, pela hora de início; fins de semana e
    os feriados do campo **"Feriados fora de pico"** da integração DeepSeek (`offPeakHolidays`, calendário de Pequim,
    semeado com 2026–2027 e editável) são fora de pico.
  - **OpenCode Go**: o `list_cost` informado na resposta (`opencode-go-response`); o uso extra (`usage.cost`) soma ao
    efetivo.
  - **Command Code**: `pricing` do catálogo público `GET /provider/v1/models?view=client` (com `contextTiers`). A
    lista de modelos usada pela geração continua no catálogo padrão (o `?view=client` não traz a rota de cada
    modelo).
  - **Google, OpenAI, Anthropic**: models.dev (integração "Preços de modelos (models.dev)"; `google` para o Gemini),
    com as faixas `tiers`/`context_over_200k`.
  - **Vercel AI Gateway**: o custo informado em cada etapa (`gateway.cost`, `vercel-gateway-reported`); custo `"0"`
    (BYOK) ou ausente usa o catálogo público `GET https://ai-gateway.vercel.sh/v1/models` (`pricing` em US$ por token,
    convertido para 1M, com as faixas `*_tiers`; `vercel-gateway-catalog`).
  - **JEV**: tarifa de US$ 0,042/1M sobre a entrada; saída gratuita (`jev-tariff`).
  - **Transcrição dedicada** (`gpt-4o-*-transcribe`, `whisper-1`, `gemini-3.5-transcribe`): nenhuma fonte tem preço —
    fica **sem preço, com o motivo** ("Sem tabela de preço de transcrição para este modelo") e entra nos totais
    parciais. O modo arquivo passa pelo `generateAi` e recebe o preço do modelo.
- **Falha sem tokens** (`ok: false` sem tokens): `listCost: null` — sem custo e fora dos totais parciais (o provedor
  não cobra a requisição recusada); conta só em chamadas e falhas. Com tokens, recebe o preço.
- **Histórico**: registros sem `listCost` recebem, na primeira leitura, a estimativa pelo preço atual e pelos tokens
  de entrada e saída (sem separar o cache), gravada uma vez (`estimated: true`, em lotes de 2.000, até 20.000 por
  leitura) e marcada "~ estimado" na tela. Sem migração no boot. No Go (`billing.listCostUsd`) e no Vercel AI Gateway
  (`costUsd` > 0 já informado) o valor vem da própria resposta e não é estimado; Gateway com `0` (BYOK) ou sem custo vai
  pelo catálogo, estimado.

### Custo efetivo (ZC-63)

Derivado na leitura (alterar o plano recalcula tudo; o custo de tabela gravado não muda), por `stepEffectiveCost`
(`src/features/ai-billing/effective.ts`, portado do Opex):

- **Pago por uso**: efetivo = tabela. Chave removida ou sem chave identificada: pago por uso.
- **Créditos**: tabela × (pago ÷ face) (pago em R$ convertido pela PTAX do início). Fora da validade, antes do início
  ou esgotados: tabela, com aviso. Esgotamento: a data manual ou o instante em que o custo de tabela somado da chave
  desde o início passa do valor de face (a chamada que cruza ainda é coberta).
- **Assinatura**: cota do dia × min(1, uso da chamada ÷ uso total do dia) + uso extra do Go; cota do dia =
  mensalidade × (1 + IOF%) ÷ dias do ciclo. Uso total do dia: no Go, o `allowance` contra o custo do dia no Console;
  no Command Code, o custo de tabela contra os créditos do dia (as duas gravadas por dia pela rotina
  `ai-subscription-days` em `ai_subscription_days`; chaves da mesma assinatura viram um grupo e a mensalidade conta
  uma vez); sem API de cota, a soma do custo de tabela do CRM na chave no dia. Dia sem o total da API: efetivo
  **parcial**, com o motivo. Dias sem uso são **ociosidade** (aparecem no plano, não entram em nenhum agente).
- Valores em **US$ e R$** pela PTAX de venda do dia (Brasília, `fx_rates_daily`; sem cotação, o R$ fica
  indisponível, nunca zero). O rateio usa o dia UTC (o mesmo das APIs de cota).
- **Agregação única** (`computeAiCosts`/`computeProviderCosts`, `src/features/ai-billing/server/usage-costs.ts`),
  usada pelo painel, pela aba Consumo e pela ferramenta MCP: o Mongo agrupa em células por hora UTC, provedor,
  modelo, chave, uso, empresa, com/sem preço e estimado; cada célula passa pelo `stepEffectiveCost`. Como o efetivo é
  linear, o resultado é o do cálculo chamada a chamada, exceto: o corte de esgotamento dos créditos tem **precisão de
  1 hora** e o `min(1, …)` do rateio é aplicado por célula.

### Custos por agente (ZC-63)

- Aba **Custos por agente** (`custos`, logo depois de Provedores; `/administracao/integracoes/ai/custos`),
  `AiCostsPanel` em `src/features/ai/components/costs/`: KPIs (custo de tabela, custo efetivo, economia, chamadas,
  média por chamada e por dia com uso, com `AnimatedNumber`), tabela por agente (`AiCostAgentsTable`; clicar no agente
  filtra), custo por dia (`AiCostByDayChart`, barras de tabela e efetivo, `useChartAnimation`) e divisão por
  Provedor | Modelo | Chave/plano | Empresa (`AiCostBreakdown`, `OptionTabs`). Avisos (`CostNotes`): totais parciais
  (`*`) com os modelos sem preço, valores estimados (`~`), R$ indisponível e os avisos do custo efetivo.
- Agentes (`AI_COST_AGENT_FEATURES`, `src/features/ai/costs.ts`): **Agente Atendente** (`sales-agent`,
  `knowledge-reading`), **Agente Assistente** (`assistant`, `assistant-title`), **Agente Garimpeiro**
  (`garimpeiro`), **Agente Classificador** (`classificador*`), **Resumo** (`summary`), **Transcrição**
  (`transcription`) e **Outros usos** (feature desconhecida). O JEV conta na feature que fez a chamada. Por agente:
  tabela, efetivo e economia (US$ e R$), chamadas, falhas e as médias por chamada, por dia corrido e por dia com uso.
- Filtros na URL: período (`usageFrom`/`usageTo`, padrão último mês), `agente` (padrão "todos" omitido) e
  **`empresa`** (`<id>` ou `sem-empresa`; padrão "Todas as empresas" omitido; valor inválido é ignorado). O filtro
  Empresa é uma seleção com busca (`Combobox`, limpável) cujas opções vêm da própria resposta (`companyOptions`): as
  empresas com uso no período e no agente escolhidos — ignorando o próprio filtro de empresa, para a lista não
  encolher —, em ordem alfabética, com "Sem empresa" (chamadas sem `companyId`) por último; a empresa filtrada
  sempre aparece (sem cadastro, "Empresa removida"). Assim quem só tem `integrations.ai.view` (sem `companies.view`)
  também filtra. Clicar numa linha da divisão **Empresa** aplica o filtro (de novo, tira), com a linha destacada.
  Com a empresa filtrada, totais, agentes, gráfico e divisão são só dela, e o efetivo é a **parte da empresa** no
  rateio: o total diário da assinatura e o esgotamento dos créditos são lidos da chave inteira (`billing-context`),
  nunca do recorte; a ociosidade continua fora de qualquer empresa. Estados: carregando, vazio ("Selecione outro
  período, agente ou empresa"), erro com "Tentar novamente" e período inválido (casca `UsagePanel`).
- API: `GET /api/ai/costs?from&to&agent&company` (sessão + `integrations.ai.view`, rota interna, fora do OpenAPI;
  `company` = id de 24 hex ou `none`; 400 período, agente ou "Empresa inválida"). Dado global da integração (todas
  as empresas, ou uma). A resposta traz `companyOptions` (`{ value, label }[]`), calculadas por um `$group` por
  `companyId` em paralelo com a agregação das células (`companyOptionsOf`).
- Tempo real (`useAiCosts`): no canal `private-integration-ai`, `ai-usage-recorded`, `ai-billing-updated` (`{ kind:
  "fx" | "subscription-days" }`) e `ai-provider-keys-updated` releem o painel — no máximo uma vez a cada 5 s — e ao
  (re)assinar o canal.
- Guias: `ia.custos.filtros`, `ia.custos.totais`, `ia.custos.agentes`, `ia.custos.grafico`, `ia.custos.divisao`.
- MCP/assistente: `ia_custos_por_agente` (só leitura, `integrations.ai.view`, ver `mcp.md`). O plano de cobrança
  fica só na tela.

### Aba Consumo do provedor

- Tela: `AiUsageCard` (+ `AiUsageTable`) em `src/features/ai/components/provider/`, montados sobre os
  componentes compartilhados das abas Consumo das integrações
  (`src/features/integrations/components/usage/`, também usados pelo Storage S3 — ver
  `modules/integrations.md`). Período na URL
  (`usageFrom`/`usageTo`, padrão "Último mês", omitido), totais animados (**custo de tabela**, **custo efetivo** e
  **economia** em US$ com o R$ embaixo — ZC-63 —, tokens totais, entrada e saída conhecidas), chamadas e falhas, e as
  tabelas (com as colunas Custo de tabela e Custo efetivo) **Consumo por uso de IA**
  (rótulo de `AI_FEATURE_LABELS`; id desconhecido aparece como está) e **Consumo por empresa**
  (nome da empresa; "Sem empresa" quando o log não tem `companyId`; "Empresa removida" se não
  existir mais), ambas ordenadas por chamadas e com a linha de total. Estados: carregando
  (skeleton), vazio (ação "Último mês"; "Selecione outro período ou outra chave"), erro ("Tentar
  novamente") e período inválido.
- **Filtro por chave de API** (ao lado do período, `UsageKeySelect` no `FilterGroup` "Chave de API";
  `filters` do `UsagePanel`): `usageKey` na URL (padrão "Todas" omitido) com `all`, o id de uma chave
  do chaveiro (as em uso marcadas com "(em uso)"; várias podem estar), `none` ("Sem chave identificada (histórico)": registros anteriores
  ao chaveiro e chamadas com a chave do `.env`) e `removed` ("Chaves removidas"). Recorta o total e as
  duas tabelas pelo mesmo `$match` (`usageKeyMatch` em `src/features/ai/usage-key-filter.ts`). Id que
  não é do chaveiro do provedor volta para "Todas" na tela (`resolveUsageKey`); a rota recusa valor
  fora do padrão.
- API: `GET /api/ai/providers/{provider}/usage?from&to&key` (instantes ISO; o dia final entra
  inteiro), sessão + `integrations.ai.view` (rota interna, fora do OpenAPI). 400 período ou
  chave inválidos, 404 provedor desconhecido. Agregação em `src/features/ai/server/usage.ts` (`getAiUsage`,
  `summarizeAiUsage`), módulo puro em `src/features/ai/usage.ts`. É dado GLOBAL da integração
  (soma de todas as empresas), como as demais telas de integração.
- **Métrica desconhecida não vira zero**: se nenhum registro do grupo informou a métrica, ela é
  `null` ("Não informado"/"—"); registros sem tokens geram a nota "Totais parciais" (e, nos provedores
  com custo, "e N sem custo").
- **Custo de tabela e efetivo** (ZC-63): vêm da agregação única `computeProviderCosts` (mesmo recorte de período e
  chave; campo `cost` do total e de cada linha, `null` sem chamadas com custo); falha nela só tira os custos da aba.
  Com **uma chave filtrada**, o card mostra o **resumo do plano** (`plan`: modalidade e os avisos de `key-notices` —
  rateio e ociosidade da assinatura, créditos usados e restantes). A nota do card diz a origem do preço de cada
  provedor (`costNote`).
- **Custo informado** (anterior à ZC-63, ainda calculado em `costUsd` mas fora da tela; `AiProviderDef.usageCost`, `costExpression`):
  - `tariff` (**JEV**): tarifa conhecida (`JEV_INPUT_PRICE_PER_MILLION_USD` = US$ 0,042 por milhão de
    tokens de entrada; saída gratuita), aplicada na leitura. Texto: "Entrada: US$ 0,042…".
  - `reported` (**Vercel AI Gateway**): o valor cobrado que o próprio Gateway informa em cada chamada
    (preço real do modelo usado, sem tabela no código), gravado em `costUsd`. Várias etapas na mesma
    chamada (laço de ferramentas) são somadas; **uma etapa sem custo deixa o registro inteiro sem
    custo** (nunca zero, nunca subestimado), contado nos totais parciais. BYOK informa `"0"` (custo
    conhecido). Falha não grava custo. Texto: "Custo informado pelo Vercel AI Gateway em cada chamada
    (preço real do modelo usado)."
  - demais provedores (inclusive Command Code e OpenCode Go): custo não informado ("O provedor não informa
    custo: só os tokens são medidos.").
- **Créditos** (só o Vercel AI Gateway, `AiCreditsSummary` no topo da aba): "Saldo de créditos (USD)" e
  "Total já usado (USD)", **somados entre todas as chaves cadastradas** (em uso ou não; chaveiro vazio → a
  do `.env`), cada uma lida na hora (`GET /v1/credits`, com o `signal` da requisição) por
  `getVercelGatewayCreditsTotal`, via `GET /api/ai/providers/{provider}/credits` (sessão +
  `integrations.ai.view`, rota interna, fora do OpenAPI; resposta `{ balance, totalUsed, keys: { total, ok,
  failures: [{ name, message }] } }`; 404 para os outros provedores, 502 `AI_PROVIDER_ERROR` só quando nenhuma
  chave responde). Chave que falha fica fora da soma e o card mostra o aviso "Soma parcial — N de M chaves
  responderam; falhou: “Nome” (motivo)". Duas chaves do mesmo time da Vercel devolvem o mesmo saldo e são
  somadas em dobro (a resposta não permite distinguir; o card avisa). Carregamento em skeleton e falha num aviso próprio com "Tentar novamente", sem derrubar o resto
  da aba; a chave da consulta (`useAiProviderCredits`) fica sob a do consumo, então cada uso registrado (tempo
  real) também relê o saldo.
- **Tempo real**: depois de gravar, `recordAiUsage` publica `ai-usage-recorded` (`{ provider }`) no
  canal privado global da integração do provedor (`private-integration-ai_jev`…, autorizado por
  `integrations.ai.view`) e, desde a ZC-63, também em `private-integration-ai` (painel de custos). O `useAiUsage`
  invalida a consulta no evento, no `ai-provider-keys-updated` (plano alterado), no `ai-billing-updated` e ao
  (re)assinar o canal. Falha de gravação ou de publicação só vira log.

## Abas com caminho próprio (ZC-27)

A página Inteligência artificial tem nove abas no caminho (inclusive `custos`, ZC-63) (`/administracao/integracoes/ai/<aba>`, ZC-27); o Agente Classificador tem os subagentes em `/administracao/integracoes/ai/agente-classificador/<subagente>` e o Agente Assistente tem as seções em `/administracao/integracoes/ai/assistente/<secao>`. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
