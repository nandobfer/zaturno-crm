# Módulo: IA — Provedores de IA e Agentes (integração e usos de IA)

Tudo que é de IA no CRM passa por aqui: provedores, chaves, modelos, usos (agentes) e consumo. Nenhuma feature fala com
um provedor diretamente. Desde a **ZC-75** a parte genérica (provedores, chaveiro, catálogo de modelos, testes, aba
Consumo, favoritos, provedores customizados, rotinas de custo e o core de agentes) é o módulo **`/ia` da biblioteca
`@nandobfer/integracoes` (`v0.8.3`)**; o CRM guarda os agentes, as telas deles e o que a biblioteca não faz.

## Provedores de IA × Agentes (ZC-75)

A antiga integração própria **"Inteligência artificial"** (`ai`, com os provedores `ai_*` como filhos) virou duas
integrações do módulo `/ia`, montadas por `aiIntegrations()` em `src/lib/integrations/catalog.ts` (sem recadastro:
os ids e os documentos `integration_configs` são os de antes):

| Integração | Id | Página | O que tem |
|---|---|---|---|
| **Provedores de IA** | `ai_providers` | `/administracao/integracoes/provedores-ia` | Os provedores fixos (OpenCode de sessão, Gemini, Anthropic, OpenAI, DeepSeek, OpenCode Go, Command Code, JEV, Vercel AI Gateway) e os **customizados** (OpenAI compatible, `ai_custom_<slug>` / `custom-<slug>`), cada um com Configuração (chaveiro), Modelos (favoritos) e Consumo; as rotinas de custo e de cota |
| **Agentes** | `ai` | `/administracao/integracoes/ia` | Uma aba por agente do Zaturno (as de antes: Agente Atendente, Classificador, Garimpeiro, Assistente, Resumo, Transcrição de áudio, Leitura de documentos) e **Custos por agente**, com o atalho para os provedores |

- **Endereços antigos** redirecionam (`match()` do registro): `/ai[/<aba>]` → `/ia[/<aba>]`, `/ai/provedores` →
  `/provedores-ia` (`legacyPaths` do CRM) e `/ai_gemini[/<aba>]` → `/provedores-ia/gemini[/<aba>]` (cada provedor).
- **Permissões (D1)**: as mesmas chaves de sempre, `integrations.ai.view/.edit/.explore`, valem para as duas, para
  cada provedor e para as fontes de custo (PTAX e models.dev). Um provedor customizado (criado em tempo de execução,
  sem chaves próprias) usa as de "Provedores de IA" (`permissionsOf` em `src/lib/integrations/authorize.ts`). Nó do
  Perfix: "Provedores de IA e Agentes". Ninguém perdeu nem ganhou acesso.
- **OpenCode de sessão** (`ai_opencode`): volta ao catálogo com o módulo (pedido do dono: ficar, mesmo sem uso). Gera
  texto, mas não executa as ferramentas do CRM (não serve ao Atendente, ao Garimpeiro nem ao Assistente). A migração
  `ai-opencode-to-go` (ZC-53) saiu do boot para não apagar a configuração dele.
- **Nomes (D10)**: os da biblioteca (o Google aparece como **Gemini**).
- **Celular (ZC-77, lib `v0.8.3`)**: os cards de IA com ação no cabeçalho (Provedores, Chaves de API, Modelos
  disponíveis, Provedor customizado e as seções do Perfix e do Engramind) usam o `CardHeaderWithActions` da lib, que
  decide o leiaute pela largura do próprio card (container query `@md`, 28rem): estreito, título e descrição na largura
  toda e o botão embaixo, ocupando a linha com o rótulo inteiro; mais largo, texto à esquerda e botão à direita. Na
  lista de provedores o nome trunca e o selo "Não configurado" não quebra. Nada transborda nem cria rolagem horizontal.
  Coberto na lib: contrato de classes no happy-dom (`__tests__/ia/features/ai-providers-tab.test.tsx`) e leiaute real no
  Chromium em 360/412/1024 px (`__tests__/browser/ai-providers-tab.browser.test.tsx`, projeto `browser` do Vitest:
  sem rolagem horizontal, card, cabeçalho e botão dentro do card e da janela).
- **Tempo real**: os eventos de app da biblioteca (chaves, consumo, JEV, favoritos, customizados, custos e
  `ai-feature-updated`) saem pelo `realtime.publishAppEvent` do runtime nos canais globais
  `private-integration-ai_providers` e `private-integration-ai` (autorizados por `integrations.ai.view`; os canais
  `private-integration-ai_custom_<slug>` também). A tela assina o canal de app pelo `appChannel` do
  `IntegrationsProvider`.
- **Rotas**: o catch-all `src/app/api/ai/[...path]` atende as rotas do módulo (`/api/ai/providers/**`: chaves, plano
  da chave, principal, seleção, modelos, consumo, créditos do Gateway, favoritos e customizados); as rotas estáticas
  do CRM em `/api/ai/*` (`features/[feature]`, `costs`, `assistant/*`, `memories*`, `agent-memory/*`, `garimpeiro/*`)
  continuam e vêm antes. `src/app/api/opencode/[...path]` e `src/app/api/command-code/[...path]` servem a cota das
  assinaturas nas abas Consumo. Todas com sessão e as permissões da integração; nenhuma é pública por token.
- **Rotinas (D9)**: `fx-ptax-daily` e `ai-subscription-days` (mesmos ids, a configuração salva nos Crons vale) e as
  novas de cota do OpenCode Go e do Command Code (a cada 5 min, ligadas) são declaradas e executadas pela biblioteca.

### Chaveiro (principal + em uso)

- O chaveiro é o do módulo `/ia`: várias chaves nomeadas, **várias em uso** (rodízio com troca em falha — 401/402/403/
  429 passam para a próxima) e **uma principal** (`integration_configs.activeApiKeyId`, sempre em uso; é a do teste do
  provedor e da "Todas" das assinaturas). Sem principal, o provedor fica **não configurado**. Os campos não têm `.env`.
- Migrações de boot (idempotentes):
  - `ai-key-ring-principal` — o rodízio de antes não tinha principal: ela passa a ser a **primeira chave em uso pela
    ordem de cadastro** (a mesma que o rodízio usava primeiro); as demais em uso continuam em uso. Sem chave em uso,
    nada muda (o provedor já era "não configurado"); principal válida não muda.
  - `ai-env-keys-to-key-ring` — provedor com o chaveiro **vazio** e a chave no `.env` de antes (`GEMINI_API_KEY`/
    `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENCODE_GO_API_KEY`, `DEEPSEEK_API_KEY`,
    `COMMAND_CODE_API_KEY`/`CMD_API_KEY`, `AI_GATEWAY_API_KEY`, `JEV_API_KEY`/`TYPESAFE_API_KEY`) ganha a chave "Chave do
    .env", cifrada, principal e em uso. O segredo nunca vai a log nem auditoria; sem `INTEGRATIONS_ENCRYPTION_KEY`, só
    avisa.
- O campo `baseUrl` da OpenAI saiu (a OpenAI da biblioteca não tem): endpoint próprio compatível vira um **provedor
  customizado** em "Provedores de IA".
- Tela, rotas, auditoria (`ChaveApiIA` da biblioteca) e o **plano de cobrança** da chave (assinatura, créditos ou
  pago por uso) são os do módulo. O plano continua lido pelo custo efetivo do CRM (`billingOf`,
  `src/features/ai-billing/schemas.ts`). Sem ferramenta MCP: chaves e provedores customizados são credenciais.
- **JEV** (`ai_jev`, TypeSafe): **decisão estruturada**, não gera texto; fora dos seletores de texto. Usado como
  decisão auxiliar dos agentes (abaixo).

### Provedores customizados (D4, D5)

- Criados em "Provedores de IA" (OpenAI compatible: nome, URL, chaves opcionais e modelos manuais com preço).
  Aparecem nos seletores de texto dos agentes (`custom-<slug>`, aceito por `customAiProviderSchema` em `schemas.ts`).
- Capacidades no CRM (`src/lib/ai/providers.ts`): geram texto e **executam as ferramentas**; **não** leem arquivo
  (Leitura de documentos) nem transcrevem.
- Exclusão: a confirmação lista onde ele é usado (`customProviderUsages` em
  `src/features/ai/server/custom-provider-usages.ts`: principal, reservas, modelo do título, verificação de robô e
  decisão do JEV de cada `ai_feature_settings`, com o link da aba do agente). Salvo e depois excluído, o seletor mostra
  **"Provedor removido"** travado até alguém trocar.

### Usuário final (`safety_identifier`) — ZC-84

- Desde a `v0.25.x` da biblioteca, o diálogo do provedor customizado tem a seção **"Corpo da requisição"**:
  parâmetros extras (JSON mesclado no corpo de toda geração) e **identificador do usuário final** (ligado, toda geração
  leva `safety_identifier`, ou o campo configurado, com o SHA-256 do id). Necessário, por exemplo, no Kado.
- No Zaturno, o **usuário final é a empresa** (`companyId`). O id cru vai por chamada no `endUser` do `prepareModel`,
  pelo ponto único `prepareLanguageModel` (`src/lib/ai/model.ts`), normalizado por `aiEndUserOf` (sem espaços, minúsculas).
  A biblioteca aplica o hash: o provedor nunca recebe o id cru, o nome, o slug, o CNPJ nem dados de pessoa.
- Origem do id: `usage.companyId` em todo `generateAi` (todas as tentativas, inclusive as reservas, e a transcrição
  no modo arquivo) e `identity.companyId` no turno do Agente Assistente; o título da conversa usa a mesma empresa do turno (não a da
  criação da conversa, que pode ser retomada em outra empresa ou no painel da plataforma).
  A mesma empresa gera sempre o mesmo identificador em qualquer agente ou feature, e ele não muda por sessão, conversa,
  pessoa ou troca de chave; empresas diferentes geram identificadores diferentes.
- **Geração sem empresa** (painel da plataforma, Assistente fora de uma empresa, rotinas globais): não informa o
  usuário final (a chave `endUser` nem vai) e vale o **id de reserva do provedor** — o UUID que a biblioteca grava no
  cadastro do provedor na primeira geração que precisa dele, o mesmo para todo o Zaturno.
- O gancho `configureIaServer({ endUserId })` **não** é usado: ele não sabe qual empresa fez a chamada.
- Provedor com o identificador desligado (e todos os provedores fixos): nada muda.
- O id e o hash não vão para log, auditoria, tempo real nem mensagem de erro (a biblioteca reconstrói os erros do
  provedor com corpo customizado sem o corpo, a resposta e os cabeçalhos); o `companyId` que já está nos logs e no
  consumo continua como antes.

### O que ficou no CRM e por quê

| Arquivo | Motivo |
|---|---|
| `src/lib/ai/providers.ts` | Lista e nomes vêm da biblioteca; ficam as capacidades que os agentes exigem e a biblioteca não descreve (ferramentas do CRM, foto/áudio, PDF, transcrição e os modelos de transcrição) |
| `src/lib/ai/model.ts` | Ponto único do `prepareModel` da biblioteca (geração e assistente), com o repasse da empresa como usuário final (`aiEndUserOf`, ZC-84), a sessão da conversa (`session`: o Agente Assistente manda `zaturno-assistente-<sessão>`; vira o `CommandCode-Session-Id`, exigido pelo Command Code, e o `x-opencode-session` do Go; ausente, um id novo por geração), e o modelo de **transcrição** sobre os clientes Gemini/OpenAI da biblioteca (ela não transcreve) |
| `src/lib/ai/generate.ts` | Mensagens com anexos (`adaptMessagesFor`), ferramentas, `prepareStep`/`stopWhen`, tempo-limite e o rastro das tentativas (`streamAi` da biblioteca não aceita anexos nem ferramentas); o custo informado vem do `takeStepCost` somado por etapa (`stepsCost`) |
| `src/lib/ai/fallback.ts` | A regra do CRM sobre o `runModelChain` da biblioteca: só a falha do provedor troca, `canFallback` conferido antes de cada troca e a mensagem "Todos os provedores falharam" |
| `src/lib/ai/transcribe.ts` | Transcrição (`dedicado`/`arquivo`) — a biblioteca não tem |
| `src/lib/ai/jev.ts`, `jev-decisions.ts` | A decisão grava o consumo **com a empresa** e o custo de tabela, com reserva de modelos e a nova tentativa no limite; chaves, URL e lista de modelos são da biblioteca |
| `src/lib/ai/usage.ts` | `ai_usage_logs` (com `companyId`) e a cópia no consumo da biblioteca (D2, abaixo) |
| `src/lib/ai/catalog.ts` | Situação e modelos da biblioteca com as capacidades do CRM |
| `src/lib/ai/errors.ts` | `AiProviderError`/`AiKeysExhaustedError` da biblioteca, `AiInvalidResponseError` (não aciona a reserva) e a mensagem amigável |
| `src/lib/ai/pricing/*` | Custo de tabela na hora de gravar (catálogos do models.dev/Command Code/Gateway; o leitor do Go e do Gateway são da biblioteca) |
| `src/lib/ai/runtime.ts` | `iaReady()`: a central precisa estar criada antes do módulo ler as integrações |

Os imports profundos (`@nandobfer/integracoes/modules/integrations/ia/...`: chaves, consumo, preço, JEV, clientes)
ficam concentrados nesses arquivos; promovê-los a subpath público é pendência da biblioteca.

### Modelos e dados (A4)

- `configureIaServer({ models, customProviderUsages })` no runtime entrega ao módulo os modelos do CRM
  (`src/lib/integrations/ia-models.ts`: `AiUsageLog`, `AiFeatureSettings`, `AiSubscriptionDay`, `AiPriceCatalog`,
  `FxRateDaily`) — mesmas coleções, schemas do CRM (o `ai_usage_logs` guarda a empresa e 180 dias). `AiUsageLog` e
  `AiSubscriptionDay` do CRM têm nome de modelo próprio (`ZaturnoAiUsageLog`, `ZaturnoAiSubscriptionDay`) para o
  Mongoose não trocar um pelo outro conforme a ordem de carga (guarda: `ia-models-guard.test.ts`).
- Coleções novas da biblioteca, com índices criados pela migração `ai-lib-indexes`: `ai_consumption_logs` (`dedupKey`
  único), `ai_model_favorites`, `ai_custom_providers`.

### Core de agentes

- `src/features/ai/agents.ts` (puro): `ZATURNO_AI_AGENTS = createAiAgentRegistry([...defineAiAgent])` — um agente por
  aba, com as chaves de `ai_feature_settings` (`settingsKeys`) e os requisitos (`needsTools` no Atendente, Garimpeiro e
  Assistente; `allowJev` no Classificador), e os rótulos das origens de consumo (`configureIa({ originLabels })`).
- `loadAiFeature`/`saveAiFeature` (`src/features/ai/server/settings.ts`) gravam pelo core (`loadAgentSettings`/
  `persistAgentSettings`): mesmo documento e chaves, auditoria `FeatureIA` (D6; o histórico anterior segue como
  `UsoIA`) e o evento `ai-feature-updated`. Ficam no CRM o schema e o padrão de cada uso, a conversão do salvo antes
  (reservas, avatar), as conferências de cada uso e o cache de 15 s.
- Teste de "Agentes": `aiAgentsTester` sobre a disponibilidade de cada uso (`src/features/ai/server/agents-hub.ts`):
  verde com todos os ligados disponíveis, amarelo com parte (ou nenhum ligado) e erro sem nenhum.
- Abas do hub: `src/features/ai/components/AgentsHubTabs.tsx` (as abas de sempre, somente leitura sem
  `integrations.ai.edit`) e o realtime das configurações (`useAiFeatureRealtime`) como `useHubEffects`.

## Código

| Camada | Arquivos |
|---|---|
| Catálogo e registro | `src/lib/integrations/catalog.ts` (`aiIntegrations`, `AI_INTEGRATION_IDS`), `src/features/integrations/registry/{definitions,server,client}.ts(x)` (`configureIa`, `aiServerAdapters`, `aiClientAdapters`), `src/lib/integrations/runtime.ts` (`configureIaServer`, `publishAppEvent`) |
| Provedores (puro) | `src/lib/ai/providers.ts` — capacidades por provedor e os modelos/modos de transcrição |
| Geração | `src/lib/ai/generate.ts` + `model.ts` + `fallback.ts` (nunca lança: `{ ok: false, error, failure }` em pt-BR) |
| Transcrição | `src/lib/ai/transcribe.ts` — `dedicado` (`experimental_transcribe`) e `arquivo` (`generateAi` com o áudio, `TRANSCRIPTION_FILE_INSTRUCTIONS`, `cleanTranscript`) |
| Consumo | `src/lib/ai/usage.ts` (`recordAiUsage`), `usage-events.ts` |
| Custo de tabela e efetivo (ZC-63) | `src/lib/ai/pricing/*`; `src/features/ai-billing/*` (`billing-context`, `usage-costs`, `fx`, `key-notices`; a leitura das assinaturas e as cotas são do módulo) |
| JEV | `src/lib/ai/jev.ts`, `jev-decisions.ts` |
| Usos | `src/features/ai/server/settings.ts`, `agents.ts`, `server/agents-hub.ts`, `server/custom-provider-usages.ts` |
| Resumo | `src/features/ai/server/summary.ts` + `src/features/ai/summary.ts` (puro) |
| Memórias globais e da empresa | `src/features/ai/server/agent-memory-service.ts` sobre o Engramind (ver `engramind.md`) |
| UI | `src/features/ai/components/**` (`AgentsHubTabs`, `ProviderModelCard`, `ProviderModelFields` — o seletor de provedor/modelo compartilhado —, `FallbackListSection`, `FeatureFormShell`, abas dos usos); as telas dos provedores são as do módulo |

## Usos de IA

Desde a ZC-75, todo campo `provider` de texto (principal, `fallbacks`, modelo do título do Assistente, verificação de
robô e os do Classificador) aceita, além dos provedores fixos, os **customizados** (`custom-<slug>`, D4/D5); o do
JEV e o da Transcrição de áudio, não. As chaves e os documentos de `ai_feature_settings` são os de antes.
| Uso | Para quê | Configuração |
|---|---|---|
| **Agente Atendente** (`sales-agent`) | Atende no WhatsApp (ver `sales-agent.md`) | Ligado, provedor (fixo ou customizado)/modelo/variante, temperatura, máximo de tokens, lista de reservas (`fallbacks`, só com ferramentas), instruções-base do fluxo, tempo-limite (padrão 30 s), janela de agrupamento (8 s), tamanho máximo da mensagem (700), **retenção dos logs do Simulador** (`simulatorLogDays`, 1–365 dias, padrão 7, ZC-70; vale para todas as empresas e para os próximos turnos, ver `sales-agent.md`, "Simulador"), regras fixas (somente leitura), **memórias globais** |
| **Resumo** (`summary`) | Dá acabamento à necessidade da nota de passagem (as memórias não passam mais por ele: o título vem do Redator do Engramind, ZC-2) | Ligado, provedor/modelo, lista de reservas (`fallbacks`), instruções e tamanho máximo do resumo |
| **Leitura de documentos** (`knowledge-reading`) | Lê os documentos da Base de conhecimento do Agente Atendente (lotes de 10 páginas do PDF e imagens, transcritos em Markdown) e extrai as sugestões de famílias, fichas e atributos (ver `sales-agent.md`, "Base de conhecimento") | Ligado, provedor (só os que leem arquivo, `supportsFiles`; os demais aparecem desabilitados com "não lê PDF nem imagem", também nos fallbacks), modelo, variante, amostragem, lista de reservas (`fallbacks`), instruções-base e **tempo-limite por lote** (30–300 s, padrão 120). **Sem configuração salva, segue o provedor, o modelo e o liga/desliga do Agente Atendente** quando ele lê arquivos (mesmo chaveiro); salvar a aba passa a valer a escolha própria. Indisponível: o envio de documento é recusado (409 `AI_UNAVAILABLE`) |
| **Agente Assistente** (`assistant`, aba `assistente`) | Assistente conversacional do FAB (ver `assistant.md`) | Ligado (nasce desligado), **nome de exibição** (padrão "Agente Titania"), **avatar das respostas** (`avatar`: tamanho, marca, espaçamentos, fundo/contorno e opacidade — regras em `assistant.md`, "Avatar das respostas"), provedor/modelo/variante/amostragem/lista de reservas (`fallbacks`, só com ferramentas), modelo do título, instruções, **entrega das ferramentas** (`toolLoading`: `dynamic` — sob demanda, padrão — ou `full` — catálogo completo; ZC-88, ver `use-para-ferramentas-dinamicas-de-agentes.md`), ferramentas desligadas e ajustes de confirmação; seções Ferramentas, MCPs, Skills e Memórias |
| **Agente Garimpeiro** (`garimpeiro`, aba `agente-garimpeiro`) | Garimpa empresas na web e cadastra como clientes e leads (ver `garimpeiro.md`) | Ligado (interruptor global, nasce desligado), provedor (fixo ou customizado)/modelo/variante, temperatura, máximo de tokens, lista de reservas (`fallbacks`, só com ferramentas), instruções, tempo-limite (`timeoutMinutes`, 2–15, padrão 10), dados obrigatórios e opcionais (`dadosObrigatorios`, `dadosOpcionais`), **motor de busca principal** (`motorBusca`: `exa` ou `nativo`, padrão `exa`) e **motores de reserva** (`motoresReserva`, lista ordenada e sem limite, sem repetir nem igual ao principal; ZC-85), pontuação com o JEV (`jev`) e limiares (`jevLimiares`) |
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
arrastáveis, motor de busca com motores de reserva, pontuação com o JEV e a rotina espelhada dos Crons), `memorias`
(universo global do agente) e `execucoes` (todas as empresas, filtro por empresa na URL). Ligar com o JEV sem chave →
409 `JEV_NOT_CONFIGURED`; sem nenhum motor da lista (principal + reservas) que possa funcionar → 409
`SEARCH_ENGINE_NOT_CONFIGURED`, citando o motor a configurar. Desligado, nenhuma empresa garimpa
(`isGarimpeiroGlobalOn`). `generateAi` aceita `onUsage` para somar os tokens na execução, `onAttemptStart(choice,
index)` para saber o provedor/modelo da tentativa em andamento (avisado antes de cada tentativa, principal e reservas)
e devolve as fontes de URL da resposta (`sources`, das ferramentas nativas de web), os passos da tentativa que respondeu
(`onSteps`) e, na falha, se ela é passageira (`transient`: rede, 5xx, 408 ou tempo-limite, pela forma estruturada do
erro; 429 e recusa não são) (ZC-85). Regras: `garimpeiro.md`.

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

- Aba **Custos por agente** (`custos`, última aba de "Agentes", D7; `/administracao/integracoes/ia/custos`),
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

### Aba Consumo do provedor (D2)

- A aba **Consumo** de cada provedor (e do JEV) é a do módulo `/ia` ("Provedores de IA"): lê `ai_consumption_logs`
  (o JEV, `ai_usage_logs`), com filtro por chave, créditos do Vercel AI Gateway e a cota das assinaturas do OpenCode Go
  e do Command Code. A divisão **por empresa** saiu dela e fica em **Custos por agente** (filtro Empresa).
- **Gravação dupla**: `recordAiUsage` grava o `ai_usage_logs` (fonte de Custos por agente, `ai-billing` e MCP) e, na
  chamada bem-sucedida de provedor de texto, copia para o consumo da biblioteca (`recordAiConsumption`) com
  `dedupKey: zaturno-usage:<id do ai_usage_logs>`, `origin` = uso de IA (rótulos de `configureIa({ originLabels })`),
  `subject` = empresa, tokens, `costUsd`, chave, `billing`, `tokenDetails` e `listCost`. Falhas e o JEV ficam só no
  `ai_usage_logs`. Erro na cópia só vira log (não impede o aviso nem lança).
- Histórico: a migração `ai-consumption-backfill` (uma vez, marcador em `schema_migrations`, depois dos índices) copia
  as linhas `ok` de provedores de texto com a mesma identidade e a data original (`$setOnInsert`, sem duplicar).
- **Tempo real**: `ai-usage-recorded` (`{ provider }`) continua no canal do provedor e em `private-integration-ai`
  (painel de custos); o consumo da biblioteca avisa pelo evento de app dela.

## Abas com caminho próprio (ZC-27)

A página **Agentes** tem oito abas no caminho (`/administracao/integracoes/ia/<aba>`, a primeira — Agente Atendente —
omitida, e `custos` por último); o Agente Classificador tem os subagentes em
`/administracao/integracoes/ia/agente-classificador/<subagente>` e o Agente Assistente tem as seções em
`/administracao/integracoes/ia/assistente/<secao>`. Cada provedor fica em `/administracao/integracoes/provedores-ia/<slug>/<aba>`
(`configuracao`, `modelos`, `consumo`). Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
