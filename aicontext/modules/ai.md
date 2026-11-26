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
  (`command-code`/`ai_command_code`) e **JEV**. A fonte é
  `AI_PROVIDER_IDS`/`AI_PROVIDERS` (`providers.ts`); seletores, catálogo e testes derivam dela, sem
  lista paralela por tela. Só aparecem na aba Provedores (a lista principal de integrações esconde as
  filhas). Cada um tem o **chaveiro** (abaixo), teste de conexão (lista os modelos; o OpenCode Go e o
  Command Code, cujas listas são públicas, antes conferem a chave com um modelo inexistente, sem gastar cota) e debug como as demais integrações.
- O antigo **OpenCode servidor** (`opencode serve`, `ai_opencode`) saiu. A migração
  `ai-opencode-to-go` deixa os usos salvos com ele **sem provedor e desligados** (e limpa o fallback
  que apontasse para ele), preservando instruções e limites; auditado como `UsoIA`. Também apaga o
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

### Chaveiro de chaves de API

- Todos os provedores da lista padrão têm um **chaveiro**: várias chaves nomeadas e **uma em uso**
  por provedor (campo `keyRing` do `apiKey` no catálogo). Ficam em `integration_configs.apiKeys`
  (`{ id: key_…, name, secret cifrado AES-256-GCM, createdAt, updatedAt, createdBy }`) +
  `activeApiKeyId`. Só a chave em uso é usada pela geração, pela lista de modelos, pelo teste e pelo
  JEV (`requireAiProviderKey` em `src/lib/ai/api-keys.ts`, que devolve também o `apiKeyId` para o
  consumo).
- Resolução (`resolveKeyRingSecret` em `config.ts`): chave em uso → se o chaveiro está **vazio**,
  a variável do `.env` legado → nada. Com chaves cadastradas e nenhuma em uso (ou ilegível), o
  provedor fica sem chave: o `.env` não substitui uma escolha do chaveiro. O `secretValues.apiKey`
  antigo é ignorado. A `version` da integração inclui a chave em uso (caches por versão se refazem).
- Migração `ai-provider-api-keys`: a API key única já salva vira a "Chave principal", em uso (copia a
  caixa cifrada, sem decifrar; o legado fica como cópia). Idempotente. Remover essa chave ou
  substituir o segredo dela apaga também o `secretValues.apiKey` legado (mesma caixa cifrada): o
  segredo removido ou trocado não sobrevive no documento.
- **Tela**: card **Chaves de API** na aba Configuração do provedor (`ApiKeysCard`, `ApiKeyItem`,
  `ApiKeyFormDialog`), no lugar do campo privado da API key. Adicionar (nome + segredo; a primeira
  já entra em uso), **Usar esta chave** (otimista: a marca "Em uso" troca na hora; falha avisa e a
  relê), editar (renomear e/ou colar novo segredo; em branco mantém) e remover (com confirmação).
  A em uso só sai quando é a única. Chaveiro vazio com chave no `.env` mostra "usando a chave do
  arquivo .env". O segredo nunca volta à tela. Mutações simultâneas releem o chaveiro uma única vez,
  quando a última termina (`mutationKey` comum). Somente leitura sem `integrations.ai.edit`.
- **API** (sessão; rotas internas, fora do OpenAPI): `GET`/`POST
  /api/ai/providers/{provider}/keys`, `PATCH`/`DELETE …/keys/{keyId}` e `POST …/keys/{keyId}/activate`.
  Leitura com `integrations.ai.view`; o resto com `integrations.ai.edit`. Erros: 404 provedor ou
  chave desconhecidos, 409 `AI_API_KEY_NAME_TAKEN` (nome repetido no provedor), 409
  `AI_API_KEY_ACTIVE` (remover a em uso com outras cadastradas), 409 `SECRET_BOX_KEY_MISSING`. O
  PATCH genérico de integrações recusa gravar o `apiKey` desses provedores.
- Efeitos: auditoria `ChaveApiIA` (`{provedor}:{keyId}`; o segredo só aparece como
  "(definido)"/"(substituído)"), evento `ai-provider-keys-updated` (`{ provider }`) no canal privado
  global da integração do provedor e, quando a chave efetiva muda, limpeza do catálogo de modelos e
  novo teste do provedor depois da resposta.
- **Página do provedor** (`/administracao/integracoes/ai_jev`, `/ai_gemini`…; `AiProviderEditorForm`,
  escolhido pelo `EditorForm` via `aiProviderOfIntegration`): abas na URL (`?aba=`, padrão omitido)
  **Configuração** (padrão: campos, chave e ações), **Modelos** (lista só de leitura com busca
  fuse.js, virtualizada, "Atualizar" com `?fresh=1`; com alterações não salvas pede salvar antes) e
  **Consumo** (abaixo). Trocar de aba com alterações não salvas pede descarte ("Descartar as
  alterações?", `UnsavedChangesDialog`). Todos os provedores
  têm as três abas (`AI_PROVIDER_TABS`). Portada do Smart Desk.
- **JEV** (`ai_jev`, TypeSafe): modelo de **decisão estruturada** — recebe um estado e perguntas
  tipadas e devolve respostas (sim/não com probabilidade, escolha com confiança, nota numa escala);
  **não gera texto** (`supportsTextGeneration: false`). API key pelo chaveiro (ou
  `JEV_API_KEY`/`TYPESAFE_API_KEY` com o chaveiro vazio). Não aparece no seletor de provedor dos usos (`AI_TEXT_PROVIDER_IDS`; a API recusa)
  e `generateAi` recusa o JEV. É usado como **ferramenta de decisão dos agentes** (abaixo).
- Permissões: `integrations.ai.view/.edit/.explore` para a integração e os provedores (ver
  `permissions.md`).

## Código

| Camada | Arquivos |
|---|---|
| Provedores (puro) | `src/lib/ai/providers.ts` — capacidades `supportsTools`, `supportsImage`, `supportsAudio`, `supportsTranscription`, `supportsFiles` (lê PDF e imagem como arquivo: Google, OpenAI e Anthropic), `supportsSampling` e o rótulo da variante; `AI_TRANSCRIPTION_PROVIDER_IDS` e o catálogo fixo `AI_TRANSCRIPTION_MODELS` |
| Clientes (servidor) | `src/lib/ai/provider-clients.ts` — catálogo de modelos pela REST de cada provedor e o `LanguageModel` da **Vercel AI SDK** (`@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/deepseek`; OpenCode Go em `opencode-go.ts`; Command Code em `command-code.ts`), com a chave em uso do chaveiro (`api-keys.ts`) |
| Geração | `src/lib/ai/generate.ts` — `generateAi()` (com ou sem ferramentas; laço de ferramentas com `stopWhen` e `prepareStep`), tempo-limite, `maxRetries`, **fallback** (`fallback`, `canFallback`, `onFallback`) e o registro de consumo; nunca lança (`{ ok: false, error, failure }` com mensagem pt-BR) |
| Fallback (puro) | `src/lib/ai/fallback.ts` — `classifyAiFailure` (provedor / cancelado / resposta inválida) e `runWithAiFallback` (uma troca, mensagem combinada quando os dois falham) |
| Transcrição | `src/lib/ai/transcribe.ts` — `transcribeAi()` em dois modos: **`dedicado`** (`experimental_transcribe` da AI SDK com `prepareTranscriptionModel`: `openai.transcription` com `language: "pt"`, `google.transcription` com `languageCodes: ["pt-BR"]`) e **`arquivo`** (`generateAi` com o áudio como parte `file`, temperatura 0, instruções fixas `TRANSCRIPTION_FILE_INSTRUCTIONS` — transcrever literalmente em pt-BR, sem resumir/traduzir/comentar, vazio sem fala — e limpeza `cleanTranscript`: espaços, prefixo "Transcrição:" e aspas em volta do texto inteiro). Tempo-limite, sem novas tentativas da SDK, consumo com `feature: "transcription"` (no modo arquivo, registrado pelo `generateAi`); nunca lança |
| Consumo | `src/lib/ai/usage.ts` — `recordAiUsage()`, usado pela geração e pelo JEV (publica `ai-usage-recorded`); `src/lib/ai/usage-events.ts` (puro: evento, tarifa do JEV, retenção); leitura em `src/features/ai/server/usage.ts` |
| JEV | `src/lib/ai/jev.ts` (servidor: `listJevModels`, `askJevSystemOne` → `POST /v1/systemone`, prazo padrão de **3 s** para a chamada inteira, no **429/529 uma nova tentativa** respeitando `retry-after` se couber no prazo — senão "O JEV está no limite de requisições"/"sobrecarregado" —, corpo em bytes para o debug da integração não registrar o estado da conversa), `src/lib/ai/jev-decisions.ts` (puro: tipos com instruções e critérios estruturados, entrada da ferramenta, **três faixas** `classifyNoul`) e `src/lib/ai/jev-tool.ts` (ferramenta genérica `consultar_jev`) |
| Catálogo | `src/lib/ai/catalog.ts` — situação dos provedores e modelos (cache de 2 min por versão da configuração) |
| Usos | `src/features/ai/server/settings.ts` (`ai_feature_settings`, um documento por uso, validado pelo schema Zod do uso; auditoria `UsoIA`; evento `ai-feature-updated` no canal `private-integration-ai`) |
| Resumo | `src/features/ai/server/summary.ts` + `src/features/ai/summary.ts` (puro) |
| Memórias globais e da empresa | `src/features/ai/server/agent-memory-service.ts` sobre o Engramind (canais `zaturno/vendedor/global` e `zaturno/empresas/<companyId>`; ver `engramind.md`) |
| UI | `src/features/ai/components/**` (`AiEditorForm`, `ProviderModelCard`, `ProviderModelFields` — o seletor de provedor/modelo compartilhado —, `FallbackModelSection`, `FeatureFormShell`, abas dos usos, `api-keys/*`); o card das memórias globais é o universo do agente (`AgentMemoryUniverseCard`, ver `engramind.md`) |

## Usos de IA

| Uso | Para quê | Configuração |
|---|---|---|
| **Agente Atendente** (`sales-agent`) | Atende no WhatsApp (ver `sales-agent.md`) | Ligado, provedor/modelo/variante, temperatura, máximo de tokens, instruções-base do fluxo, tempo-limite (padrão 30 s), janela de agrupamento (8 s), tamanho máximo da mensagem (700), regras fixas (somente leitura), **memórias globais** |
| **Resumo** (`summary`) | Dá acabamento à necessidade da nota de passagem (as memórias não passam mais por ele: o título vem do Redator do Engramind, ZC-2) | Ligado, provedor/modelo, instruções e tamanho máximo do resumo |
| **Leitura de documentos** (`knowledge-reading`) | Lê os documentos da Base de conhecimento do Agente Atendente (lotes de 10 páginas do PDF e imagens, transcritos em Markdown) e extrai as sugestões de famílias, fichas e atributos (ver `sales-agent.md`, "Base de conhecimento") | Ligado, provedor (só os que leem arquivo, `supportsFiles`; os demais aparecem desabilitados com "não lê PDF nem imagem", também no fallback), modelo, variante, amostragem, instruções-base e **tempo-limite por lote** (30–300 s, padrão 120). **Sem configuração salva, segue o provedor, o modelo e o liga/desliga do Agente Atendente** quando ele lê arquivos (mesmo chaveiro); salvar a aba passa a valer a escolha própria. Indisponível: o envio de documento é recusado (409 `AI_UNAVAILABLE`) |
| **Agente Assistente** (`assistant`, aba `assistente`) | Assistente conversacional do FAB (ver `assistant.md`) | Ligado (nasce desligado), **nome de exibição** (padrão "Agente Titania"), **avatar das respostas** (`avatar`: tamanho, marca, espaçamentos, fundo/contorno e opacidade — regras em `assistant.md`, "Avatar das respostas"), provedor/modelo/variante/amostragem/reserva (só com ferramentas), modelo do título, instruções, ferramentas desligadas e ajustes de confirmação; seções Ferramentas, MCPs, Skills e Memórias |
| **Transcrição de áudio** (`transcription`) | Transcreve, em português, os áudios recebidos no Atendimento (ver `conversations.md`); é o texto que o Agente Atendente lê | Ligado, provedor (**OpenAI** e **Gemini**; os demais aparecem desabilitados com "não transcreve áudio"), modelo, `modo` (definido pelo grupo do modelo), tempo-limite por tentativa (10–120 s, padrão 60) e idioma fixo pt-BR (só leitura). Sem amostragem nem variante |

- O Agente Atendente só aceita provedor que execute as ferramentas do CRM (`supportsTools`);
  provedor sem a capacidade aparece desabilitado com o motivo. Áudio com transcrição vai ao agente como texto, com
  qualquer modelo; áudio sem transcrição (uso desligado) e foto só vão como arquivo a provedores com
  `supportsAudio`/`supportsImage`; sem a capacidade, o agente responde "Não consegui entender…".
- A Transcrição de áudio é global (vale para todas as empresas) e independe do Agente Atendente.
- **Modos** (`transcriptionModesOf` em `providers.ts`): `dedicado` = modelo de transcrição do
  catálogo fixo `AI_TRANSCRIPTION_MODELS` (`gpt-4o-mini-transcribe`, `gpt-4o-transcribe`,
  `whisper-1`, `gemini-3.5-transcribe`), para provedores com `supportsTranscription`; `arquivo` =
  modelo comum que ouve áudio (`supportsAudio`), recebendo o arquivo. Hoje o **Gemini** tem os dois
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

### Fallback de provedor/modelo

- Cada seletor tem **um** provedor/modelo de reserva opcional (`fallback: { provider, model, variant }
  | null`; na transcrição com o próprio `modo`; nas Decisões com o JEV, outro modelo do JEV). Na tela,
  o interruptor "Usar um provedor de reserva (fallback)" revela, com animação, o mesmo seletor e o
  mesmo filtro do principal (`FallbackModelSection`). O schema exige provedor e modelo com ele ligado,
  recusa repetir o principal ("Igual ao provedor e modelo principais") e, no Agente Atendente, exige
  provedor que execute as ferramentas. Configuração salva antes do fallback carrega sem fallback
  (`withFallbackDefaults`), sem voltar ao padrão.
- **Quando troca**: toda falha do provedor no principal — credencial recusada, provedor não
  configurado (sem chave em uso), limite/cota (429), erro do servidor, rede e tempo-limite
  (`classifyAiFailure`, pela classe/nome do erro e pelo sinal de cancelamento). **Não troca** no
  cancelamento por quem chamou nem em resposta inválida (o provedor respondeu, mas sem resultado
  utilizável: JSON inválido, ferramenta inexistente, "O JEV não devolveu respostas"). Uma única
  tentativa com o fallback, com o **próprio tempo-limite** do uso (no pior caso o Agente Atendente leva
  até 2× o tempo-limite). Sem fallback, a mensagem original é mantida; se o fallback também falhar:
  "{Fallback} (reserva) falhou: … O principal ({Principal}) também falhou: …".
- **Agente Atendente**: o fallback refaz o turno do zero **só se nenhuma ferramenta com efeito rodou**
  (criar/atualizar/remover memória do contato, pedido de cotação); leituras (busca, preço, estoque)
  não impedem. A decisão da primeira tentativa é descartada. Anexos que o provedor de reserva não lê
  (imagem/áudio) viram o texto "(anexo não lido pelo modelo de reserva)".
- **Produtos afins do Classificador**: o fallback pode ser do outro tipo (texto ↔ JEV)
  (`chooseAffinities`).
- **Disponibilidade**: com o principal indisponível e o fallback utilizável, o uso fica disponível e o
  motivo do principal aparece com "(usando o provedor de reserva)".
- A troca vai ao log (aviso) e ao consumo (`fallback: true`); não há aviso no Atendimento.

- O Agente Atendente tem ainda o card **Decisões com o JEV** (`jev: { enabled, model, fallback }`, padrão
  desligado; ligado exige o modelo). Ligar sem o provedor JEV configurado responde **409
  `JEV_NOT_CONFIGURED`** (o interruptor também fica desabilitado, com aviso e link para o
  provedor). O JEV decide só quando está seguro (três faixas; ver `sales-agent.md`). Desligado,
  incerto ou com falha, vale o modelo de texto; o JEV nunca afeta a disponibilidade do uso.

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
= chave do `.env` ou registro anterior ao chaveiro), **tentativa do fallback** (`fallback`), tokens,
duração e erro (índice `provider + apiKeyId + createdAt`, migração `ai-usage-key-index`). **Nunca**
guarda o conteúdo enviado ao modelo nem a resposta. Expira em 180 dias. Cada chamada ao JEV gera
uma linha com `provider: "jev"` e a versão que respondeu (nova tentativa no 429/529 incluída na
mesma linha).

### Aba Consumo do provedor

- Tela: `AiUsageCard` (+ `AiUsageTable`) em `src/features/ai/components/provider/`, montados sobre os
  componentes compartilhados das abas Consumo das integrações
  (`src/features/integrations/components/usage/`, também usados pelo Storage S3 — ver
  `modules/integrations.md`). Período na URL
  (`usageFrom`/`usageTo`, padrão "Último mês", omitido), totais animados (tokens totais, custo em
  USD, entrada e saída conhecidas), chamadas e falhas, e as tabelas **Consumo por uso de IA**
  (rótulo de `AI_FEATURE_LABELS`; id desconhecido aparece como está) e **Consumo por empresa**
  (nome da empresa; "Sem empresa" quando o log não tem `companyId`; "Empresa removida" se não
  existir mais), ambas ordenadas por chamadas e com a linha de total. Estados: carregando
  (skeleton), vazio (ação "Último mês"; "Selecione outro período ou outra chave"), erro ("Tentar
  novamente") e período inválido.
- **Filtro por chave de API** (ao lado do período, `UsageKeySelect` no `FilterGroup` "Chave de API";
  `filters` do `UsagePanel`): `usageKey` na URL (padrão "Todas" omitido) com `all`, o id de uma chave
  do chaveiro (a em uso marcada), `none` ("Sem chave identificada (histórico)": registros anteriores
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
  `null` ("Não informado"/"—"); registros sem tokens geram a nota "Totais parciais".
- **Custo**: não é gravado. Só o JEV tem tarifa conhecida (`JEV_INPUT_PRICE_PER_MILLION_USD` =
  US$ 0,042 por milhão de tokens de entrada; saída gratuita), aplicada na leitura; nos demais
  provedores o custo aparece como não informado.
- **Tempo real**: depois de gravar, `recordAiUsage` publica `ai-usage-recorded` (`{ provider }`) no
  canal privado global da integração do provedor (`private-integration-ai_jev`…, autorizado por
  `integrations.ai.view`). O `useAiUsage` invalida a consulta no evento e ao (re)assinar o canal.
  Falha de gravação ou de publicação só vira log.

## Abas com caminho próprio (ZC-27)

A página Inteligência artificial tem sete abas no caminho (`/administracao/integracoes/ai/<aba>`, ZC-27); o Agente Classificador tem os subagentes em `/administracao/integracoes/ai/agente-classificador/<subagente>` e o Agente Assistente tem as seções em `/administracao/integracoes/ai/assistente/<secao>`. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
