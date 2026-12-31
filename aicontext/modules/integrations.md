# Módulo: Integrações (Administração › Integrações)

Cópia fiel do módulo de Integrações do Smart Desk (mesmos métodos, logs, debug, explorador e
segredos cifrados), com o catálogo do CRM. Tela administrativa GLOBAL que lista as integrações
usadas pelo CRM, mostra o status
da conexão, permite editar a configuração sem redeploy e acompanhar logs de debug em tempo real.
Valores que antes viviam no `.env` (ou fixos no código) passam a ser persistidos no MongoDB.

## Features

### Central sobre a biblioteca `@nandobfer/integracoes` (ZC-71)

- A central inteira (lista, página, campos, segredos, teste, logs, explorador, rotinas e agendador) é a da biblioteca
  `@nandobfer/integracoes` (`github:nandobfer/integracoes#v0.25.3`, desde a ZC-84), a mesma do Opex. O CRM só compõe:
  - `src/features/integrations/registry/definitions.ts` — registro puro (`createIntegrationRegistry`, base
    `/administracao/integracoes`), com as definições de `src/lib/integrations/catalog.ts`; Pusher, SMTP, Storage S3 e
    Crons vêm da biblioteca com os mesmos ids e campos (`source: "library"`);
  - **Módulos da biblioteca (ZC-71 v3, selo "Biblioteca")**: Autenticação (`/auth`), Perfix (`/perfix`), Exa.ai (`/exa`),
    Cotação do dólar (`/fx-ptax`), Preço de modelos (`/models-dev`), Engramind (`/engramind`), Tema (`/tema`), Termos e
    privacidade (`/termos`), Pagamentos (`/pagamentos`) e, desde a ZC-76 (`v0.9.0`), Planos (`/planos`), Landing Page
    (`/landing`) e Guias (`/guias`, id `guides`). Definição, campos, teste, rotas próprias, cliente do serviço
    externo, cards e editor são do módulo; o CRM injeta só a regra dele (`MODULE_INTEGRATION_IDS` no catálogo, um
    `case` por módulo em `registry/server.ts` e os clientes em `registry/client.tsx`). Ids, chaves de campo, coleções e
    caminhos `/api/integrations/<id>/...` não mudaram. Injeções: `features/perfix/server/module.ts` (catálogo,
    escopos, perfis globais e por empresa, perfil padrão com as regras de `signup-settings.ts`),
    `features/platform-theme/services/module.ts` (documento `platform_theme`, S3, arquivos de marca e o aviso em
    `private-platform-theme`), `features/legal/services/module.ts` (`legal_versions` e o aceite em
    `users.aceiteTermos`), `features/billing/services/payments-module.ts` (`billing_gateway_states`,
    `billing_events` e o efeito do evento nos planos por `processBillingEvent`),
    `features/engramind/server/module.ts` (estado, passos da configuração automática dos três agentes, pendências,
    saúde do contexto, quem lê a rede e os nomes legíveis), `FX_PTAX_MODULE_OPTIONS`/`MODELS_DEV_MODULE_OPTIONS` (os
    models do CRM e o aviso `ai-billing-updated`), o User-Agent `zaturno-crm` no Exa e (ZC-76) `features/plans/services/module.ts`
    (`platform_plans`, conversão do formato antigo, limiares e texto do botão, conciliação dos produtos do gateway e
    `applyPlansChange`), `features/landing/services/module.ts` (`landing_versions`, schema e conteúdo de fábrica, resumo
    da auditoria) e `features/guides/services/module.ts` (`guides`/`guide_versions`/`guide_views`, catálogo de telas e
    elementos, guias de fábrica e a conversa do guia no assistente). Cada `module.ts` chama `configureXServer`, para a
    página pública, `/assinar` e o guia da tela lerem o módulo sem subir a central. As fachadas antigas
    (`legal-service`, `platform-theme-service`, `lib/payments/resolve`, `ai-billing/server/fx`, `lib/ai/pricing/server`,
    `lib/web-search/exa/client`) chamam o módulo depois de subir a central;
  - `registry/server.ts` (adaptadores: os dos módulos e, nas integrações do CRM, testers e as rotas próprias de
    `registry/routes.ts`, nos mesmos caminhos `/api/integrations/<id>/...` de antes — Meta e tokens da API do CRM; em
    Planos (`planos/products*`) e Guias (`guides/empresas`) as rotas do CRM são acrescentadas ao adaptador do módulo) e `registry/client.tsx` (editores em abas do CRM, clientes dos módulos com os textos do CRM,
    axios do projeto, Pusher, abas no caminho pelo `useUrlTab`, a página 404 genérica no `slots.notFound`, os destaques
    dos guias registrados no `slots.targetProps` e o `Markdown` do CRM no `slots.renderMarkdown`);
  - `src/lib/integrations/runtime.ts` (`createIntegrationsServer`): banco, cofre do CRM (`secretBox`, a mesma
    `INTEGRATIONS_ENCRYPTION_KEY` — nada foi recifrado), auditoria (`recordAudit`), Pino, Pusher e a autorização pelo
    Perfix (`src/lib/integrations/authorize.ts`).
- Rotas: um único catch-all `src/app/api/integrations/[[...path]]/route.ts` (`nextHandlers("integrations")`) e uma
  única página `src/app/(admin)/administracao/integracoes/[[...slug]]/page.tsx` (`registry.match` → redirecionamento,
  `notFound()` ou `<IntegrationsCentral>`).
- **Autorização** (ordem do CRM: sessão → termos/empresa pendente → permissão): ver, testar e logs exigem
  `permissions.view`; editar e revelar campo privado, `permissions.edit`; explorar, `permissions.explore` (sem a chave,
  ninguém); "Executar agora", `integrations.crons.run`. A lista traz só o que a pessoa vê; detalhe de integração que
  ela não vê responde 404 (a tela mostra a página genérica, sem revelar se existe). As `capabilities` do detalhe
  (`edit`, `explore`, `test`, `logs`, `run`, `reveal`) são calculadas no servidor; sem `edit` o formulário fica somente
  leitura e os botões de salvar, teste e logs somem para quem não pode.
- **Sem ambiente nem modo debug**: os campos `environment` e `debugMode` saíram (documentos antigos continuam lidos;
  os valores são ignorados). O debug fica **sempre ligado**, com `integration_logs` de TTL 48 h.
- `src/lib/integrations/{config,debug,schedule,store,managed-secrets}.ts` são fachadas com as mesmas assinaturas de
  antes sobre a biblioteca, para os mais de cem consumidores não mudarem.

### Filtros da lista (ZC-71, lib `v0.7.2`)

- A lista principal (`/administracao/integracoes`) tem o cartão "Filtros" da biblioteca (`ListFilters`, cópia do
  `ListFilters` do CRM): contador "N REGISTROS" das integrações visíveis, **Busca** (local, tolerante a erro de
  digitação e sem diferenciar acentos, por nome, descrição e id), **Origem** (Todas · Biblioteca · Próprio), **Situação**
  (Todas · Conectado · Disponível com restrição · Falha na conexão · Ainda não verificado · Sem teste, pelo status ao
  vivo) e **Configuração** (Todas · Configurada · Não configurada), mais o botão Limpar.
- **Sem teste de conexão** (lib `v0.19.0`): integração cujo adaptador de servidor não declara `tester` aparece com o
  estado neutro "Sem teste de conexão" (bolinha vazada, nunca falha), com `testable: false` no DTO, "Testar conexão"
  desabilitado com o motivo e fora da verificação periódica. O estado é calculado na leitura (nunca gravado em
  `integration_statuses`). No CRM **toda** integração tem teste (`INTEGRATION_TESTERS`, os testes dos módulos e o do
  hub "Agentes"), garantido por `__tests__/features/integrations/integrations-testable.test.ts`: adaptador novo sem
  teste falha ali em vez de aparecer como "Sem teste".
- Tudo na URL (`busca`, `origem`, `situacao`, `config`), com os valores padrão omitidos; valor inválido cai no padrão.
- "Em desenvolvimento" só entra na busca (some com origem, situação ou configuração). Sem resultado: estado vazio
  "Nenhuma integração encontrada com esses filtros" com "Limpar filtros". A lista das filhas (dentro da página da mãe)
  fica sem filtros.
- O filtro só recorta o que o servidor já liberou para a pessoa (a lista vem filtrada pela permissão de ver). O cartão
  marca o destaque de guia `integrations.filters` (`catalog/targets.ts`).

### Catálogo e precedência de configuração

- **Fonte única**: `src/lib/integrations/catalog.ts` (`INTEGRATIONS`). Módulo puro, usado pela
  tela e pelo servidor. Cada entrada define id, nome, descrição de uma linha,
  chaves de permissão, campos públicos, campos privados e as variáveis legadas do `.env`.
- **Integrações ativas** (cópia fiel do Smart Desk, catálogo do CRM): `pusher`, `smtp`, `storage_s3`, `crm_api` (API do CRM: documentação
  dos endpoints públicos por token, sem campos nem segredos), `crons`, `cep` (Consulta de CEP, ver abaixo) e `ai` (Inteligência
  artificial, com os provedores da lista padrão `ai_gemini` (Google), `ai_openai`, `ai_anthropic`,
  `ai_opencode_go`, `ai_deepseek` e `ai_jev` como **integrações-filhas** — `parent: "ai"` — que só
  aparecem na aba Provedores; a API key de cada um é gerenciada pelo **chaveiro** (campo `keyRing`,
  fora do PATCH genérico); ver `ai.md`), `atendimento` (preferências da tela de atendimento, ver abaixo),
  `meta` (canal WhatsApp: versão da Graph API, modo da mídia recebida, token de verificação do
  webhook e App do Zaturno; os números ficam no cadastro de cada empresa — ver `whatsapp.md`),
  `engramind` (memórias do Agente Atendente, ver `engramind.md`) e `tema` (cor e marca da plataforma,
  ver "Tema").
- **Em desenvolvimento**: nenhuma (`IN_DEVELOPMENT_INTEGRATIONS` vazio; a antiga `agents` virou a
  integração de IA). O mecanismo continua: item com a visão aparece com o selo "Em desenvolvimento"
  e sem status, teste, debug, edição ou explorar.
- Abas de uma página de integração: `components/tabs/IntegrationTabs` + `useUrlTab` (`?aba=`),
  compartilhados pelos provedores de IA, pelo Storage S3 e pela aba
  Agente Atendente das Configurações.
- As integrações são **globais** (fora do `/[slug]`): todas as empresas usam o mesmo Pusher, S3 e
  SMTP.
- WhatsApp: integração `meta` (global) + número por empresa (Configurações › WhatsApp). O debug da
  integração mostra as chamadas à Graph (método e caminho, sem query nem segredos).
- **Resolvedor** (`src/lib/integrations/config.ts`, somente servidor):
  `getIntegration(id)` / `getIntegrationConfig(id)`. Precedência por campo: banco → `.env`
  legado → default do código. Segredo limpo pela tela (`null` no banco) **não** volta ao `.env`.
  Segredo que não descriptografa (chave trocada) é sinalizado em `secretErrors` e cai no `.env`.
  Banco indisponível → `.env`, sem derrubar a integração.
- **Cache**: o da central (30 s por instância; `src/lib/integrations/store.ts` é a leitura crua do Mongo). Salvar
  invalida a instância atual; as demais instâncias convergem em até 30 s.
- **Chaveiro em rodízio** (`keyRingRotation`, provedores de IA): sem chave principal — vale a primeira chave em uso pela
  ordem de cadastro; chaveiro vazio cai no `.env`; chaves cadastradas sem nenhuma em uso deixam o provedor sem chave.
- **Singletons** (Pusher do servidor, transporter SMTP, `S3Client`, módulo WhatsApp) comparam
  `version` (hash dos valores efetivos) e se reconstroem quando a configuração muda.
- **Migração** `seed-integrations-from-env` (roda no boot com as demais): cria cada documento com
  `$setOnInsert` a partir do `.env` e dos defaults do código (expiração da URL assinada 3600 s,
  cluster `sa1`, rotinas padrão). Nunca sobrescreve edições; completa
  apenas segredos nunca gravados. Sem chave de criptografia, não grava segredos e avisa no log.

### Campos privados

- Criptografados no servidor com AES-256-GCM (`src/lib/crypto/secretBox.ts`) usando
  **`INTEGRATIONS_ENCRYPTION_KEY`**, única variável nova. Aceita **qualquer texto não vazio**:
  base64 de 32 bytes ou hex de 64 caracteres são usados diretamente; qualquer outro valor é
  derivado para 32 bytes com SHA-256 (recomendado `openssl rand -base64 32`; a força depende do
  valor escolhido). Só variável ausente/vazia conta como "sem chave". Todas as instâncias que
  usam o mesmo banco precisam do mesmo texto exato (espaços nas pontas são ignorados). Valor
  persistido: `{ v, iv, tag, ct }`.
- Campos públicos do tipo `token` não têm regra de formato (só máximo de 500 caracteres).
- O detalhe nunca devolve o valor, só `{ configured, source: db|env|none, unreadable }`.
- **Edição (ZC-71)**: o campo inteiro é clicável (`role="button"`, Enter/Espaço) e abre a edição com foco e o cursor
  no fim; Limpar e Desfazer continuam.
- **Visualizar (ZC-71)**: o botão de olho ("Visualizar"/"Ocultar", só com `.edit`) chama
  `POST /api/integrations/[id]/secrets/[key]/reveal` e mostra o valor — do banco **ou do `.env`** (decisão do dono, D5).
  A resposta tem `Cache-Control: no-store`; o valor vive só no estado do campo e some ao ocultar ou sair da página.
  Cada revelação é auditada (`REVELAR_SEGREDO`, sem o valor) e logada sem o valor. Campos `managed` e do chaveiro não
  são revelados.
- PATCH de segredo: `{ action: "set", value }` criptografa; `{ action: "clear" }` grava `null`;
  ausente mantém. Sem chave → **409** "configure INTEGRATIONS_ENCRYPTION_KEY".
- Auditoria (`entidade: "Integracao"`) registra os campos públicos alterados e, para segredos,
  apenas `(alterado)`/`(removido)`.

### Campos condicionais e controle segmentado

- `PublicFieldDef.visibleWhen: { field, equals }` mostra o campo só quando outro campo público
  tem o valor indicado (valor vazio do controlador usa o `defaultValue` dele) —
  `isPublicFieldVisible` no catálogo. Os campos entram/saem com Framer Motion (~200 ms, sem
  `layout`). O valor de um campo escondido **não é apagado**: volta a valer quando a condição
  volta a ser verdadeira; enquanto escondido, os consumidores o ignoram.
- `required` de campo condicional é exigido (tela e servidor, `findMissingConditionalField`)
  quando a mudança toca o campo ou o controlador: trocar o modo sem preencher o campo exigido do
  novo modo é recusado com "{Campo}: preenchimento obrigatório" (400).
- `kind: "segmented"`: um dos `options` em botões lado a lado (`role="radiogroup"`), para poucas
  opções. Valida como `select`.
- `urlOriginOnly` (campos `url`): aceita só `esquema://host:porta`, sem caminho, query ou
  fragmento.

### Pusher: cluster ou host próprio (Soketi)

- Campo **Conexão** (`mode`, segmentado, `PUSHER_MODE`, padrão `cluster`):
  - **Cluster Pusher** (`cluster`): mostra Cluster (`PUSHER_CLUSTER`, padrão `sa1`,
    obrigatório) e Cluster público do cliente. Servidor com `{ cluster, useTLS: true }`.
  - **Host próprio** (`host`): mostra **URL do servidor** (`url`, `PUSHER_URL`, obrigatória) e
    **URL pública do cliente** (`clientUrl`, `NEXT_PUBLIC_PUSHER_URL`; vazio usa a do servidor).
    A URL é uma origem: `http`/`ws` = sem TLS, `https`/`wss` = com TLS, sem porta usa 80/443
    (`parsePusherUrl` em `src/lib/pusher/url.ts`).
- App ID, Key, Secret e Key pública do cliente valem para os dois modos.
- As URLs são separadas porque o servidor costuma falar com o Soketi pelo nome interno da rede
  Docker e o navegador precisa de um endereço público. Ex. local com o container compartilhado
  `soketi` (rede externa `soketi-network`, porta 6001, sem TLS): servidor em Docker
  `http://soketi:6001` (fora do Docker, `http://localhost:6001`); navegador
  `ws://localhost:6001`.
- Servidor (`buildPusherServerOptions`): host → `{ host, port, useTLS }` da URL. Navegador
  (`buildPusherClientOptions`, config injetada pelo layout raiz via `PusherConfigBridge`): host →
  `{ wsHost, wsPort, wssPort, forceTLS, enabledTransports: ["ws","wss"], disableStats: true }`,
  sempre com `authEndpoint: "/api/pusher/auth"`. Trocar modo/URL/key reconecta o cliente.
- "Configurado" = App ID + Key + Secret + (cluster no modo cluster ou URL válida no modo host);
  sem isso as telas caem no polling. Teste de conexão, health check e debug usam o mesmo cliente
  do servidor (a etapa do teste informa o cluster ou a URL usada).

### Autenticação (métodos de entrada, Google, sessão, "Esqueci minha senha", convite e confirmação de cadastro)

- **Abas no caminho (ZC-78, módulo `/auth` da biblioteca `v0.10.0`)**: **Geral** (`/administracao/integracoes/auth/geral`:
  "Provedores de entrada" com um **interruptor** por provedor, no lugar dos selos "Ativo"/"Inativo", e o card
  **Sessão**), **Google** (`.../google`: Client ID, Client secret e o redirecionamento autorizado
  `<origem>/api/auth/callback/google` com copiar), **Esqueci minha senha** (`.../recuperacao`) e, desde a lib `v0.22.0`
  (ZC-82), **Convite por e-mail** (`.../convite`) e **Confirmação de cadastro** (`.../confirmacao`) — as cinco abas
  são fixas na lib (`AUTH_TABS`). Um rascunho só, salvo pelo rodapé da aba; trocar de aba com alterações pede
  descarte. As chaves dos campos não mudaram (o que já estava salvo continua valendo). Destaques dos guias:
  `auth.provedores`, `auth.sessao`, `auth.google`, `auth.recuperacao`, `auth.convite`, `auth.confirmacao`.
- **Convite por e-mail e Confirmação de cadastro (ZC-82)**: liga/desliga, validade do convite, assunto e corpo de
  cada e-mail e os textos da página do convite ficam nas abas da integração; a situação (SMTP, marca e o que o app
  liga) vem de `GET /api/integrations/auth/emails/status` (`integrations.auth.view`). O CRM injeta
  `authServer({ invite, signupEmail, emails })` (`src/features/auth/services/account-emails-module.ts`): a conta do
  convite é o perfil (`users` por `authId`, a senha gravada pela mesma função do "Esqueci minha senha"), o link do
  convite é `NEXT_PUBLIC_APP_URL/accept-invite?token=…`, o da confirmação `NEXT_PUBLIC_APP_URL/sign-in`, e a marca
  é "Zaturno CRM" na primária do Tema com o logo para fundo claro em PNG (`/api/platform-theme/email-logo`). Sem
  endereço público em produção, os dois e-mails ficam indisponíveis (como a recuperação). Quando o CRM envia cada
  um e as telas, em `users-access.md`, "Convite por e-mail" e "Confirmação de cadastro".
- **Esqueci minha senha (ZC-78)**: cards **Recuperação** (`passwordResetEnabled`, padrão ligado;
  `passwordResetTtlMinutes` 5–1440, padrão 60; `passwordResetEndSessions`, padrão ligado), **Limites**
  (`passwordResetMaxPerEmailHour` 1–20, padrão 3; `passwordResetMaxPerIpHour` 1–500, padrão 20), **E-mail** (assunto e
  corpo com `{{nome}}`, `{{link}}`, `{{validade}}`, `{{app}}`; remetente do SMTP) e **Textos das telas** (títulos,
  instruções e mensagens de enviado, sucesso e link inválido). Aviso na aba quando fica indisponível ("E-mail e senha"
  desligado ou SMTP sem host, com o atalho para o SMTP; `GET /api/integrations/auth/password-reset/smtp`, permissão
  `integrations.auth.view`). O teste de conexão informa o estado. Rotas públicas do fluxo e regras da tela em
  `users-access.md`, "Esqueci minha senha"; a conta é injetada por `authServer({ passwordReset, … })`
  (`src/features/auth/services/password-reset-module.ts`).

- Integração `auth` ("Autenticação"), cópia da "Autenticação Google" do dndicas; permissões `integrations.auth.{view,edit}` (`edit` sensível; sem `explore` desde a ZC-82, lib `v0.21.0`). Lida a cada requisição
  pelo Auth.js (`getAuthIntegrationSettings`, `src/features/auth/services/auth-integration.ts`); falha ao
  ler cai no padrão (sem Google, sessão padrão) e nunca derruba o login por senha.
- **Campos**: Client ID (`clientId`, `.env` legado `GOOGLE_CLIENT_ID`) e Client secret (`clientSecret`,
  segredo, `GOOGLE_CLIENT_SECRET`). Com os dois preenchidos aparece "Entrar com Google" na entrada (sem
  eles, o provider nem é montado). **Duração da sessão** (`sessionMaxAgeDays`, 1–36500, padrão 7300) e
  **Renovação da sessão** (`sessionUpdateAgeDays`, 1–365, padrão 30 — limitada à duração): o padrão é a
  sessão "persistente" do dndicas.
- **Métodos de entrada (ZC-71, como no Ciliar)**: interruptores "E-mail e senha" e "Google" na aba Geral
  (`emailPasswordEnabled`, `googleEnabled`, ligados por padrão; Google ligado sem Client ID + secret mostra a dica
  "Configure na aba Google").
  Ao menos um fica ligado: sem o Google utilizável, o interruptor de e-mail e senha fica travado ligado, com o motivo (`effectiveSignInMethods` do módulo
  `/auth`, lido pelo Auth.js e pela tela de entrada). Com "E-mail e senha" desligado, o autocadastro por senha também
  fecha: a tela de entrada esconde "Criar conta", `/sign-up` mostra "Cadastro indisponível" e `POST /api/auth/register`
  responde 503 `SIGNUP_UNAVAILABLE` sem gravar nada (`assertPasswordSignupEnabled`/`isPasswordSignupAvailable` em
  `signup-settings.ts`); o primeiro login com Google continua criando a conta com o perfil padrão.
- **Google (ZC-71)**: sempre pede a conta (`prompt: select_account`); só entra com e-mail verificado
  (`email_verified`) e vincula pelo `sub`.
- **Revogação (ZC-71)**: a sessão carrega a `sessionVersion` do perfil; sair incrementa a versão e derruba todas as
  sessões da conta.
- O perfil padrão dos novos usuários **saiu daqui** e fica na integração Perfix (abaixo).

### Perfix (biblioteca de permissões, ZC-71)

- Integração `perfix` ("Perfix"), sem campos nem API para explorar; permissões `integrations.perfix.view` e `.edit`
  (sensível). Migração `perfix-permissions` (uma vez): quem tinha `integrations.auth.view`/`.edit` (ou o grupo da
  Autenticação) ganha o equivalente no Perfix; `*` e o grupo `integracoes` já cobrem.
- Abas no caminho: **Geral** (versão em uso: commit fixado em `github:nandobfer/Perfix#<commit>` e `version` do pacote;
  versão nova pela API pública do GitHub — última tag e commits à frente na `main` —, cache de 1 h, falha vira "Não foi
  possível verificar versão nova"; e o card do perfil padrão), **Perfis** (perfis globais na ordem da hierarquia e, com
  o seletor de empresa, os perfis da empresa, só leitura) e **Escopos** (escopos e dependências, só leitura). Trocar a
  versão é mudança do projeto (texto de ajuda), não da tela.
- Teste de conexão: catálogo, escopos e perfis globais carregados (`getPerfixCatalog`, ZC-72), administrador ativo,
  perfil padrão e GitHub. Não lê as empresas que quem pede alcança (`groups`, que depende da sessão): o mesmo teste
  roda pelo botão e pela verificação periódica do agendador, sem requisição. Só a rota `perfix/visao-geral` (seletor
  de empresas) e os perfis por empresa filtram pelo usuário logado. Ferramenta MCP `perfix_status` (leitura, também
  pelo `getPerfixCatalog`, para funcionar no turno do assistente). Trocar o perfil padrão concede acesso a toda conta
  nova e por isso não tem ferramenta.
- **Card "Cadastro de novos usuários"** (card do módulo `/perfix`,
  `GET/PATCH /api/integrations/perfix/settings`, permissão `integrations.perfix.view`/`.edit`,
  coleção `auth_settings`, documento `global` com versão otimista e auditoria `ConfiguracaoCadastro`):
  o **perfil padrão** de quem se cadastra em `/sign-up` ou entra pela primeira vez com o Google. Opções:
  perfis ativos, sem o Administrador, sem `*` e que restringem o escopo `empresa` (ZC-11: quem se cadastra cria a
  própria empresa e acessa só ela; o texto de ajuda do seletor diz isso); "Sem perfil — cadastro indisponível" fecha
  o cadastro e pede confirmação. Perfil salvo que deixou de valer (ex.: perdeu a restrição de `empresa`) não está nas
  opções: o seletor mostra "Sem perfil" e o aviso "Cadastro fechado". Sem termos
  publicados (integração Termos e privacidade), o card avisa "Cadastro fechado" mesmo com perfil (ZC-9).
  Quem salva só escolhe um perfil que poderia conceder (403 `ROLE_ESCALATION`); conflito → 409. Mesmo documento
  `auth_settings` de antes; a auditoria registra a origem `perfix`.
- **Teste de conexão** (cópia do dndicas): informa a sessão configurada, exige Client ID + secret e troca
  um código de teste no token endpoint do Google — `invalid_client`/`unauthorized_client` falham;
  `invalid_grant`/`redirect_uri_mismatch` provam as credenciais. Lembra o redirecionamento autorizado
  `<URL do app>/api/auth/callback/google` — o host público de cada ambiente usado (dev, prévia, produção).
- Sem documentação OpenAPI; o explorador fica vazio. Comportamento da entrada em `users-access.md`.

### Consulta de CEP

- Provedor de CEP usado pela busca de endereço do cadastro de clientes (`src/lib/cep.ts`,
  `modules/clients.md`, "Busca de CEP"). Sem segredo (o ViaCEP é público).
- **Campo**: URL da API (`url`, `.env` legado `CEP_API_URL`), base no formato do ViaCEP — o CRM
  chama `{url}/{cep}/json/`. **Sem default** no código (o ViaCEP é só placeholder): campo salvo
  vazio desliga a busca (503 `CEP_NOT_CONFIGURED`) e o formulário pede o endereço à mão. Mesma
  precedência das demais: banco → `.env` → nada; o boot copia o `.env` para o banco uma única vez.
- **Teste de conexão**: consulta o CEP 01001000 (Praça da Sé) pelo mesmo `lookupCep` do cadastro e
  exige cidade e UF na resposta.
- Sem documentação OpenAPI (o ViaCEP não publica); o explorador fica vazio.

### Tema (cor e marca da plataforma)

> **Decisão do dono (ZC-3, issue #3, 21/11/2026, no planejamento da tarefa):** a pedido do dono, a paleta
> verde neon deixou de ser fixa em `crm.css` e virou a integração "Tema", para os admins configurarem o tema do
> Zaturno: "Deixe como padrão esse verde neon. No caso, a cor primária. As outras cores devem ser derivadas dela.
> Logo e ícones também devem ser uploadados, similar a como é feito na identidade da empresa." Nas mesmas
> respostas o dono escolheu **tempo real para todos** (canal `private-platform-theme`), **upload opcional das
> versões para fundo claro** e as permissões **`integrations.tema.view` + `.edit`** (sem `explore`). Isso amplia
> o critério "mudanças só em tokens e assets" da issue: entram a coleção `platform_theme`, as rotas
> `/api/integrations/tema/*`, a rota pública `/api/platform-theme/assets/*`, as permissões e o canal. Consequência
> registrada na mesma decisão: o favicon sai por `generateMetadata` (ver o guia de tema), e não por
> `src/app/icon.png`/`apple-icon.png`, porque a convenção de arquivo do Next teria prioridade e o favicon
> enviado nunca apareceria; `src/app/icon.svg` foi removido como pedido.

- Integração só de configuração (ZC-3), global, em `/administracao/integracoes/tema`, com o card próprio
  o card do módulo `/tema` (sem campos públicos nem segredos no catálogo). Permissões
  `integrations.tema.view` e `integrations.tema.edit` (sensível), sem `explore` (`exploreKey` é opcional no
  catálogo: sem ela, ninguém explora). Administrador pelo coringa.
- **Cor primária** (`ThemeColorForm`): seletor + hexadecimal (`#RRGGBB`, mesmo schema Zod da API,
  `features/platform-theme/schemas.ts`); **todas as outras cores saem dela** (`derivePlatformTheme`, ver o guia de
  tema, "Tema da plataforma"). De fábrica, o neon `#29FA94`, salvo como `null`. A prévia (Escuro e Claro com o
  painel do hub e da administração + as cores geradas + o contraste) usa a cor ainda não salva; avisa quando o
  destaque precisou de ajuste. Desde a ZC-79 (lib `v0.11.0`), as opções do Zaturno ficam em
  `components/tema/tema-module.ts` (`temaClientOptions`): `defaultPrimary`, `hueShift: PLATFORM_HUE_SHIFT` (o mesmo do
  layout), os arquivos de marca e `preview: ThemePreview` (a prévia própria); sem `isAdjusted`, o aviso "Cor ajustada
  para leitura" é o padrão da lib (`deriveTheme(...).adjusted`), nos mesmos casos de antes.
  "Voltar ao padrão", "Desfazer" e "Salvar" (com confirmação: vale para todos na hora).
  O card **não tem `<form>` próprio** (ZC-16): a página da integração já é um `<form>` (`EditorForm`), e o form
  aninhado fazia o "Salvar" enviar a página por GET (`?primaria=…`), recarregando a tela sem gravar. "Salvar" é
  `type="button"` e chama o `handleSubmit` do react-hook-form; Enter no hexadecimal pede a mesma confirmação e nunca
  envia o formulário da integração. Vale para todo card dentro de `DefaultIntegrationSections` (como Termos e
  Landing Page): sem `<form>` próprio; formulário em modal (portal) para o envio com `stopPropagation`.
- **Logos e ícones** (`ThemeAssetField`, no padrão do logo da empresa; PNG/JPG/SVG/WEBP até 1 MB): logo com nome
  (claro, para fundo escuro), logo com nome para fundo claro (opcional), ícone com fundo (favicon), ícone
  transparente e ícone transparente para fundo claro (opcional). Sem a versão para fundo claro, o tema Claro
  escurece a principal. "Trocar"/"Enviar" salva na hora; "Restaurar padrão" (com confirmação) apaga o enviado.
  Sem envio, os arquivos de fábrica de `public/brand/`.
- **Persistência**: coleção `platform_theme`, documento `global` (`primaria`, `assets.{arquivo}` com
  `{ key, contentType, atualizadoEm }`, `version`). A `version` protege **só a cor**: enviar ou restaurar um
  arquivo salva na hora sem mudar a versão, para não descartar a cor que está sendo editada nem fazer o "Salvar" da
  cor dar 409. S3 em `platform/brand/{arquivo}-{timestamp}.{ext}`.
- **API**: `GET`/`PATCH /api/integrations/tema/settings` (`view`/`edit`; versão otimista, 409 em conflito; campo
  desconhecido ou cor fora do formato → 400) e `POST`/`DELETE /api/integrations/tema/assets/{arquivo}` (`edit`;
  arquivo desconhecido → 404). **Pública** (logos no login e favicon sem sessão):
  `GET /api/platform-theme/assets/{arquivo}` serve o enviado (cache de um ano com `?v=`) ou redireciona para o de
  fábrica (também quando o storage falha). Não é API por token: fica em `PUBLIC_ROUTES_OUTSIDE_SPEC`.
- **Leitura**: `getPlatformThemeState` (um `findOne` por requisição, sem o cache de 30 s; banco fora do ar → tema
  de fábrica). O layout raiz injeta o CSS do tema, entrega as URLs ao `PlatformBrandProvider` e monta o favicon.
- **App instalável (ZC-49, `modules/pwa.md`)**: o ícone com fundo e a cor primária também alimentam o manifest
  (`/manifest.webmanifest`), os ícones do app (`GET /api/platform-theme/pwa-icon/{192|512|maskable-512|apple-180}`,
  pública, PNG gerado pelo sharp), a cor da barra do sistema e a página offline. Trocar o ícone ou a cor no Tema muda
  o app instalado sem deploy. Com ícone enviado, o `apple-touch-icon` é a variante `apple-180` (PNG), não o arquivo cru.
- **Auditoria** `TemaPlataforma` (cor antes/depois; chave do arquivo antes/depois) e log estruturado.
- **Tempo real**: depois de gravar e auditar, `platform-theme-updated` (`{ version }`) no canal global
  `private-platform-theme` (qualquer usuário autenticado); `usePlatformThemeRealtime` (montado no layout raiz,
  só com sessão) recarrega o layout (`router.refresh()`), sem recarregar a página. A tela de entrada pega o tema
  novo ao abrir.
- **Teste de conexão**: confirma que o tema é lido (cor e quantos arquivos foram enviados).

### Planos (planos da plataforma, ZC-9/ZC-12)

> **Decisão do dono (ZC-9, issue #17, 21/11/2026, no planejamento):** os preços não ficam "Sob consulta": nova
> integração "Planos" para configurar o **valor certo** e os benefícios; lista **sem limite, com no mínimo 1 plano**;
> o botão de cada card na página fica **"Em desenvolvimento"**; permissões **`integrations.planos.view` + `.edit`**.
>
> **ZC-12 (issue #22):** os planos passam a valer para as empresas (`modules/company-plan.md`): plano padrão, benefícios
> ligados a features reais com limite, preço mensal e anual, limiares de alerta globais.
>
> **ZC-23 (issue #49):** o selo "Em desenvolvimento" deu lugar ao botão de assinar (texto configurável aqui) e cada plano
> ganhou produtos versionados no gateway (`modules/payments.md`).

- Integração só de configuração, global, em `/administracao/integracoes/planos` (sem campos públicos nem segredos no
  catálogo, sem `explore`). `edit` sensível.
- **Módulo da biblioteca (ZC-76)**: módulo `/planos` da `@nandobfer/integracoes` (`v0.9.0`). As regras da lista (ao
  menos um, exatamente um padrão ativo, no máximo um destaque, ids únicos), a gravação com versão otimista (409
  `VERSION_CONFLICT`), a auditoria `PlanosPlataforma`, o aviso `plans-updated`, a lista pública que nunca lança, a rota
  `planos/settings` e o card (lista arrastável no rodapé único "Desfazer"/"Salvar" pelo rascunho de card da biblioteca)
  são do módulo. O Zaturno injeta em `features/plans/services/module.ts` o armazenamento em `platform_plans` (conversão
  do formato antigo, conciliação dos produtos do gateway na gravação), `applyPlansChange` e os textos; no card, o
  formulário do plano (`PlanFormModal`), o resumo da linha (`planSummary`), limiares e texto do botão
  (`PlanThresholdsField`, `SubscribeButtonTextField`) e os produtos no gateway (`PlansProductsStatus`). O schema
  `plansUpdateSchema` é montado por `plansUpdateSchemaFor` (o mesmo na tela e na API). `planos/products*` continuam
  rotas do CRM, acrescentadas ao adaptador do módulo.
- **Dados**: `platform_plans` (documento `global`, `version` otimista):
  - lista ordenada de planos com `nome`, `publico` ("Para quem serve"), `precoMensal`, `precoAnualMensal` e
    `precoAnualTotal` (reais, ≥ 0, até dois decimais; os dois do anual precisam conferir por ×12/÷12), `beneficios`
    (1 a 20: `{ rotulo (até 120), feature, valor }`, feature do catálogo fixo `features/plans/features.ts`, no máximo uma
    vez por plano; valor inteiro ≥ 0 ou `null` = "Ilimitado"; Usuários ≥ 1; Vaga adicional é preço, sem "Ilimitado"),
    `destaque` (selo "Mais escolhido", **no máximo um**), `padrao` (**exatamente um**, sempre ativo) e `ativo`;
  - `limiares: { alerta, critico }` (% globais, padrão 80/95, `alerta < critico`; o bloqueio é sempre em 100%).
  - Schema único `features/plans/schemas.ts` (formulário e API): lista vazia → "Cadastre ao menos um plano"; sem padrão
    ou com dois → "Marque exatamente um plano como padrão"; `id` repetido → recusado.
  - Documento ainda no formato antigo (`preco`/`periodo`, benefícios em texto) é convertido na leitura pela mesma regra
    da migração `plans-features-and-default` (`utils/legacy.ts`).
- **Card**: lista arrastável (`SortableList`; a ordem é a da página), com "R$ 50/mês · R$ 540/ano" (ou "Grátis" com tudo
  em 0), quantidade de benefícios, selos "Plano padrão" (só aqui, nunca na LP), "Mais escolhido" e "Inativo",
  interruptor ativo/inativo, editar e excluir (com confirmação; o último plano não sai). O padrão não pode ser excluído
  nem desativado: botões desabilitados com "O plano padrão não pode ser excluído nem desativado. Marque outro plano como
  padrão antes.".
  - Modal: Nome, **Preço mensal**, **Plano anual** (Por mês no anual ↔ Total do ano, digitar um calcula o outro em 2
    casas), Para quem serve, Benefícios (rótulo, feature sem repetir, valor ou "Ilimitado"; 0 avisa que o recurso fica
    indisponível), **Plano padrão** (marcar tira dos outros e liga Ativo; no padrão salvo fica travado), selo e Ativo.
  - **Limiares de alerta**: slider de dois pontos (`RangeSlider`, verde/amarelo/vermelho) no mesmo card.
  - Tudo só vale ao **Salvar** do rodapé único da página (lista + limiares com a versão; conflito → 409
    `VERSION_CONFLICT` e a lista recarrega) ou é desfeito no **Desfazer** do mesmo rodapé; o card não tem botões próprios
    de salvar/desfazer. Alterações não salvas avisam ao sair.
- **Rotas**: `GET/PUT /api/integrations/planos/settings` (`.view`/`.edit`). Auditoria `PlanosPlataforma`/`ATUALIZAR`
  (antes/depois, com os limiares), evento `plans-updated` (`{ version }`) em `private-integration-planos` só depois de
  gravar. Depois de gravar, `applyPlansChange` repercute nas empresas (padrão trocado, plano descontinuado/reativado).
- **Página de apresentação**: `getPublicPlans` entrega só os ativos, na ordem, sem `padrao`; sem nenhum (ou banco fora do
  ar), a seção Planos e a âncora do topo somem (`modules/landing.md`).
- **Texto do botão de assinatura** (ZC-23): `textoBotaoAssinatura` na raiz do documento (1 a 30 caracteres, padrão
  "Assinar" quando ausente), no mesmo rascunho e rodapé único do card; não versiona produto.
- **Produtos no gateway** (ZC-23): `planos[].pagamentos` é campo do **servidor** (o PUT recusa), reconciliado em
  `updatePlans` a partir do estado gravado; bloco "Produtos no gateway" no card com "Sincronizar produtos"
  (`GET /api/integrations/planos/products`, `POST …/products/sync` com `.edit`). Regras em `modules/payments.md`.

### Pagamentos (assinatura dos planos e vagas, ZC-23)

- Integração global em `/administracao/integracoes/pagamentos`: **Gateway** (`abacatepay` | `nenhum`) e **Modo**
  (`teste` | `producao`) públicos; segredos `apiKeyTeste` e `apiKeyProducao` (cada um obrigatório só no seu modo, por
  `SecretFieldDef.requiredWhen`, conferido pelo PATCH genérico) e os segredos `managed` do webhook por modo.
- Card do módulo `/pagamentos`: registro do webhook (segredo gerado pelo Zaturno), permissões da
  chave e eventos recebidos com "Reprocessar". Rotas próprias em subcaminho (`/api/integrations/pagamentos/status`,
  `/webhook-register`, `/events`, `/events/{id}/reprocess`). Teste de conexão pela rota genérica.
- Permissões `integrations.pagamentos.view` e `.edit` (sensível); sem `explore`. Segredo gravado pelo servidor via
  `writeManagedSecrets` (`src/lib/integrations/managed-secrets.ts`, o mesmo do Engramind).
- Tudo o mais (contrato, webhook, rotina, telas): `modules/payments.md`.

### Termos e privacidade (termos de uso versionados, ZC-9)

> **Decisão do dono (ZC-9, 21/11/2026):** "crie isso nas integrações, veja o ~/code/ciliar e vamos fazer igualzinho
> para os termos e serviços": versões imutáveis com histórico, páginas públicas `/termos` e `/privacidade`, aceite
> obrigatório e cadastro fechado sem termos publicados — **exceto que o aceite fica no cadastro/login, e não ao abrir a
> página de apresentação**. Permissões `integrations.termos.view` + `.edit`.

- Integração só de configuração, global, em `/administracao/integracoes/termos`, card próprio
  o card do módulo `/termos` (sem campos no catálogo, sem `explore`). `edit` sensível.
- **Dados**: `legal_versions` (`versao` única e imutável, `termosDeUso`, `politicaPrivacidade` em Markdown até 100 mil
  caracteres, `notas` até 500, `publicadoPor`, `publicadoEm`). A vigente é a maior versão.
- **Card**: rascunho a partir da vigente com os dois textos em `MarkdownField` (Escrever/Visualizar, barra de
  formatação; `src/components/crm/markdown-field.tsx`), "Resumo das mudanças (opcional)", **Desfazer** e **Publicar nova
  versão** com confirmação ("Todos os usuários, inclusive você, precisarão aceitar a versão N…"). Textos iguais aos da
  vigente não são publicados ("Os textos são iguais aos da versão vigente"). Sem `edit`, só a leitura da vigente em abas.
  Card "Histórico de versões": versão, data, quem publicou, resumo, selo "Vigente" e **Ver** (modal com os textos).
  Sem versão: "Nenhuma versão publicada: o cadastro de novos usuários fica fechado até a primeira publicação."
- **Rotas**: `GET /api/integrations/termos/versions` (vigente + 200 últimas; `?versao=N` → texto, 404 se não existe) e
  `POST` (publica, 201; concorrência pelo índice único → 409 `VERSION_CONFLICT`). Não usar `/api/integrations/termos`:
  é o detalhe genérico da integração (`/api/integrations/[id]`). Auditoria `TermosPlataforma`/`PUBLICAR`, evento
  `legal-published` (`{ versao }`) em `private-integration-termos` só depois de gravar.
- **Publicação pelo servidor** (`legal-service.publishLegalVersion(input, ator, opcoes?)`, lib `v0.23.0`): com
  `opcoes.expectedCurrent`, a vigente precisa ser essa versão, senão 409 `LEGAL_BASE_CHANGED` sem gravar, auditar nem
  avisar; `opcoes.audit` (`{ origem: "agente", canal, sessaoId }`) vai só para o `depois` da auditoria, nunca para a
  versão gravada. A tela não manda base: o conflito dela continua sendo o 409 `VERSION_CONFLICT`. O Redator de termos
  (`termosServer({ ai })`) e o MCP de termos da lib não estão ligados no Zaturno.
- **Efeitos**: aceite obrigatório nas telas e APIs do app e cadastro fechado sem termos (`users-access.md`, "Aceite dos
  termos"); `/termos` e `/privacidade` mostram a vigente (`modules/landing.md`). O Markdown é renderizado por
  `src/components/crm/markdown.tsx` (`react-markdown` + `remark-gfm`, HTML cru ignorado, links em nova aba).

### Landing Page (página de apresentação versionada, ZC-14)

> **Decisão do dono (ZC-14, 21/11/2026):** "vamos criar uma nova integração 'Landing Page' onde configuraremos os textos
> da LP, ordenaremos suas seções, etc. Aqui pode ser parecido com os termos de uso e privacidade, publicando uma versão
> nova a cada alteração e podendo voltar para versões anteriores ou voltar para a atual sem perdas". No planejamento
> (ZC-13/ZC-14): todo texto da página entra (inclusive botões, menu, buscadores e o selo do plano em destaque; ficam
> fixos "Em desenvolvimento" e os nomes dos links legais), seções podem ser ordenadas **e escondidas**, listas editáveis
> com limites e a **rede de partículas do início** vira interruptor (de fábrica: ligada).

- Integração só de configuração, global, em `/administracao/integracoes/landing`, com o card do módulo `/landing` da
  biblioteca (ZC-76) e as peças do Zaturno injetadas por `components/landing/landing-module.tsx` (sem campos no
  catálogo, sem `explore`). Permissões
  `integrations.landing.view` + `.edit` (sensível: "Publicar novas versões da página de apresentação").
- **Dados**: `landing_versions` (`versao` única e imutável, `conteudo` inteiro validado por `landingContentSchema` em
  `src/features/landing/schemas.ts`, `notas` até 500, `publicadoPor`, `publicadoEm`). A vigente é a maior versão; sem
  nenhuma, vale o conteúdo de fábrica (`DEFAULT_LANDING_CONTENT`, `src/features/landing/content.ts`).
- **Conteúdo**: buscadores (título até 70, descrição até 160), botões (3 textos; os destinos não mudam), início
  (sobretítulo, título, trecho em destaque, subtítulo e 0–5 destaques), Recursos (nome no menu, sobretítulo, título,
  descrição e 1–9 cartões com ícone de uma lista fixa de 6), Como funciona (nome no menu, sobretítulo, título e 1–6
  passos), Planos (nome no menu, sobretítulo, título, descrição e o selo do plano em destaque; planos e preços ficam na
  integração Planos), convite final (título e texto), rodapé (frase), `secoes` (as 4 do meio, cada uma uma vez, na ordem
  e com `visivel`), `particulas.redeNoInicio` e, desde a ZC-58, `agentes` (o nome do menu "Agentes" e as páginas dos 4
  agentes; ver "Páginas dos agentes" abaixo). A lista fixa de ícones tem 18 opções (ZC-58 acrescentou 12; o seletor
  virou o `Select` do DS).
- **Card "Página de apresentação"**: rascunho a partir da vigente (ou da fábrica) em abas (Seções, Início, Recursos,
  Como funciona, Planos, Convite final, Agente Atendente, Agente Classificador, Agente Assistente, Agente Garimpeiro,
  Rodapé, Botões, Buscadores; ponto vermelho na aba com erro e, ao publicar com
  erro, a primeira aba com erro abre). Seções: lista de arrastar com "Mostrar" por seção e o interruptor "Rede de
  partículas no início". Listas: arrastar, adicionar até o limite e remover respeitando o mínimo. "Resumo das mudanças
  (opcional)", **Voltar para a vigente** (ou "para o de fábrica"; descarta o rascunho) e **Publicar nova versão** com
  confirmação ("A página de apresentação passa a usar a versão N imediatamente…"). Conteúdo igual ao da vigente não é
  publicado ("O conteúdo é igual ao da versão vigente."). Sem `edit`, só a leitura da vigente.
- **Histórico de versões**: versão, data, quem publicou, resumo, selo "Vigente", **Ver** (modal com a leitura da versão)
  e, para quem publica, **Restaurar** (no histórico e no modal): o conteúdo daquela versão vai ao rascunho, com o aviso
  "Rascunho com o conteúdo da versão N…" (se houver alteração não publicada, pede confirmação antes de substituir).
  Publicar gera a versão seguinte com aquele conteúdo; nada do histórico é apagado.
- **Rotas**: `GET /api/integrations/landing/versions` (vigente + 200 últimas; `?versao=N` → conteúdo, 404 se não existe)
  e `POST` (publica, 201; 400 `LANDING_UNCHANGED`; corrida pelo índice único → 409 `VERSION_CONFLICT`). Auditoria
  `LandingPagePlataforma`/`PUBLICAR` (versão, notas, ordem das seções, a rede do início e o destaque do botão Agentes), evento `landing-published`
  (`{ versao }`) em `private-integration-landing` só depois de gravar.
- **Efeito**: a página `/` lê a vigente a cada acesso (`getPublicLandingContent`, nunca lança: banco fora do ar ou
  conteúdo inválido → fábrica) e o título/descrição nos buscadores vêm dela (`generateMetadata`). Ver
  `modules/landing.md`.
- **Páginas dos agentes (ZC-58)**: uma aba por agente (`/administracao/integracoes/landing/agente-<nome>`), com grupos
  Buscadores e menu (título, descrição e o nome no menu "Agentes"), Início (como o da landing, 0–5 destaques),
  Demonstração (nome no menu, sobretítulo, título, legenda e o roteiro), Como funciona (1–6 passos com ícone), Recursos
  (1–9 cartões) e Convite final. Roteiros (todo texto da demonstração é editável): **Atendente** = nome do contato e
  2–12 mensagens com autor (Cliente, Agente ou Aviso de passagem); **Classificador** = 2–8 clientes com classe, nota
  0–100 (inteira), sinal e "indicado"; **Assistente** = 1–3 cenas com pedido, 1–5 ações e resposta; **Garimpeiro** =
  busca, 2–6 candidatas com cidade, nota e "aprovada" (ao menos uma) e o resultado (título e texto). O nome do menu
  "Agentes" fica na aba Seções. Erro numa página de agente marca a aba do agente; o do menu, a aba Seções. Na
  publicação (editor, API e MCP) o bloco `agentes` é obrigatório e completo (`agentPagesSchema`): publicar sem ele ou
  sem uma página é recusado (400), nunca troca as páginas publicadas pelas de fábrica. Só a leitura do gravado
  (`storedLandingContentSchema`, em `normalize`) completa uma versão anterior à ZC-58 com as páginas de fábrica
  (`storedAgentPagesSchema`, `src/features/landing/agent-pages-schema.ts`). Ferramentas `landing_conteudo_ler` e `landing_publicar` no MCP e no
  assistente (`modules/mcp.md`).
- **Destaque do topo (ZC-61)**: aba `/administracao/integracoes/landing/destaque` com o destaque animado do botão
  "Agentes" (liga/desliga, efeito, intensidade, cor, velocidade, atraso, quantas vezes, o que acontece depois de abrir o
  menu e o celular) e a prévia ao vivo. Bloco `destaqueAgentes`, obrigatório na publicação e completado pelo de fábrica
  (ligado) na leitura de versões antigas; erro no bloco marca esta aba. Opções e regras em `modules/landing.md`.

### Guias (ZC-24)

- Integração só de configuração, global, em `/administracao/integracoes/guides`, com o card do módulo `/guias` da
  biblioteca (ZC-76) e as peças do Zaturno injetadas por `components/guides/guides-module.tsx` (sem `explore`) e dois
  campos públicos: largura (`janelaLargura`, padrão 440 px) e
  altura máxima (`janelaAltura`, padrão 560 px) do painel do guia. Permissões `integrations.guides.view` + `.edit`
  (sensível). Rotas próprias em subcaminho (`/api/integrations/guides/{guias,rotas,elementos,empresas}`), canal
  `private-integration-guides` (`guides-updated`).
- Diferenças em relação à Landing Page: vários guias (um por tela), rascunho no servidor com revisão otimista (a IA e
  o MCP editam e publicam), "Tornar ativa" reativa a própria versão (sem criar outra) e "Mostrar de novo para quem
  já viu" na publicação. Regras, API e guias de fábrica em `modules/guides.md`.

### Atendimento (preferências)

- Integração só de configuração (sem serviço externo nem segredo), global, em
  `/administracao/integracoes/atendimento`; permissões `integrations.atendimento.{view,edit,explore}`
  (Administrador pelo coringa).
- **Perfil no balão da mensagem** (`perfilNoBalao`, controle segmentado): "Só de quem não é o
  responsável" (`outros`, padrão) ou "Em todas as mensagens de pessoas" (`todos`). Lida por
  `getPerfilNoBalao` (`features/conversations/services/service-settings.ts`, com o cache das
  integrações; falha cai no padrão) em `buildMessageDtos`. Ver `conversations.md`, "Responder
  conversa de outra pessoa". No celular (ZC-57) as duas opções ficam numa linha só, com os rótulos inteiros e
  rolagem horizontal dentro do campo (degradê nas bordas), em vez de quebrar e estourar a caixa (`SegmentedField`).
- **Teste de conexão**: só confirma que a preferência é lida.

> As seções abaixo (listagem, página, teste, status, logs, crons e explorador) descrevem o comportamento, agora entregue
> pelos componentes da biblioteca; os nomes de componentes e hooks do CRM citados nelas foram removidos na ZC-71. Não há
> mais selo de Ambiente, cartão Geral nem interruptor de modo debug.

### Tela de listagem (`/administracao/integracoes`)

- Lista no padrão do Opex (`IntegrationList` + `IntegrationListItem`, sem colunas): bolinha de status
  (animada, com tooltip de mensagem, latência e horário da última verificação), nome e, quando faltam campos obrigatórios, o selo **Não configurado** (`configured` do
  `GET /api/integrations`, calculado por `isIntegrationConfigured` em `src/lib/integrations/config.ts`:
  públicos obrigatórios visíveis preenchidos e segredos obrigatórios legíveis — não diz se a conexão
  funciona; selo pedido pelo dono no planejamento da ZC-5, como no Opex), descrição truncada em uma linha (no celular,
  abaixo de 640 px, inteira e quebrando a linha — ZC-57) e chevron. A mesma lista mostra os provedores dentro de
  "Provedores de IA" (`parentId`).
- **O item inteiro abre a integração**: um `<button>` nativo cobre a linha (`absolute inset-0`, nome
  "Abrir {integração}", foco visível; Enter e Espaço ativam) e navega com `router.push(integrationPath(id))`.
  Clicar na bolinha também abre. Não há botão Editar.
- Ações por linha, numa camada acima do botão (clicar nelas não navega): **Testar conexão** e **Logs**, só para
  quem tem as `capabilities` `test`/`logs` (ZC-71).
- Mostra somente as integrações que o usuário pode visualizar; estado vazio em pt-BR.

### Página da integração (`/administracao/integracoes/[id]`)

- Coluna do formulário: cabeçalho (voltar, nome + status, descrição, última alteração), cartões
  Campos públicos, Campos privados (só quando a integração tem
  segredos) e, em Crons, Rotinas. O teste de conexão fica somente na listagem.
- Rodapé no padrão dos formulários (`border-t`, `justify-end`): **Desfazer** e **Salvar**,
  ambos desabilitados sem alterações; oculto para quem não tem `.edit`. É o **único** par da página: card com rascunho
  próprio (hoje, Planos) entra nele por `useSectionDraft` (`detail/section-draft.tsx`) — o rodapé fica ativo com
  alteração no Geral ou no card, "Salvar" grava o Geral (se mudou) e depois o card (se mudou), parando no primeiro erro,
  e "Desfazer" restaura os dois.
- **Logs de debug pelo botão do cabeçalho** (botão de logs do `DetailHeader` da biblioteca, presente em todas as
  páginas: padrão, IA, provedores de IA, Storage S3, Engramind, Meta e Perfix): ícone `Bug` que abre/fecha os logs
  ("Abrir logs de debug"/"Fechar logs de debug", `aria-expanded` e `aria-controls`), sempre habilitado para quem tem a
  `capability` `logs` (não há mais modo debug para desligar). Os logs começam **fechados** a cada visita; abrir/fechar
  é estado local da página, não grava nada. Trocar de integração fecha.
- A partir de `xl` os logs abrem numa coluna à direita (a grade só ganha 2 colunas com ela aberta),
  com entrada/saída animada e **X (Fechar)** na barra do console. Fica `sticky` no topo com a altura
  EXATA da área visível do `<main>` rolável (`useScrollViewportHeight`: `clientHeight` menos o padding
  vertical, atualizado por `ResizeObserver`, mínimo 360px), para a última linha aparecer sem rolar a
  página. Abaixo de `xl` (`DEBUG_DIALOG_MEDIA_QUERY`) o botão abre os logs na janela
  `IntegrationDebugDialog`, a mesma da listagem (sem Maximizar; decisão do dono no planejamento da
  ZC-5, como no Opex). No modo explorador o botão fica na barra do explorador.
- Transições animadas com framer-motion (cartões, estados de segredo, editor de agenda, copiar
  token, painel de debug). **Não use `layout` na grade/formulário desta página**: a projeção
  de layout dentro do `<motion.main>` do `AppShell` (que anima a troca de rota e é o
  contêiner rolável) media errado quando o editor montava durante a entrada e deixava a tela
  em branco de vez em quando.

### Teste de conexão

- `POST /api/integrations/[id]/test` responde em NDJSON: linhas `{type:"log", level, message, ts}`
  à medida que acontecem e uma final `{type:"result", ok, latencyMs, message}`. O modal anexa cada
  linha num terminal (xterm.js), com cores por nível (erro vermelho, sucesso verde).
- O resultado vira o status atual (`integration_statuses`), separado da configuração para não
  gerar auditoria a cada verificação.

### Status em tempo real

- `runIntegrationTest` (manual ou agendador, em qualquer instância) grava `runningSince` ao
  começar e o limpa ao gravar o resultado. `toHealth` expõe `health.checking` enquanto a marcação
  tiver menos de `RUNNING_STALE_MS` (75 s = limite do teste + folga), para uma instância que caia
  no meio não deixar o status "verificando" para sempre.
- Publica `status-updated` (`INTEGRATION_STATUS_EVENT`) no canal `private-integration-{id}` (a
  autorização já exige `integrations.<id>.view`): `{id, checking:true}` no início e
  `{id, checking:false, health}` no fim. Usa o cliente Pusher sem instrumentação; Pusher ausente
  ou com falha só gera `logger.warn`, nunca quebra o teste.
- Cliente: `useIntegrationStatusLive(ids)` (lista: todas as visíveis; detalhe: a aberta) aplica
  os eventos no cache via `applyIntegrationHealth`, que atualiza lista e detalhe e ignora
  resultado mais antigo que o exibido. O teste manual também aplica o resultado final do stream
  direto no cache e marca `checking` já no clique.
- Polling: 60 s com Pusher (rede de segurança) e 15 s sem Pusher, só com a aba visível e ao
  voltar o foco (`statusPollInterval`). Crons mantém no máximo 30 s.
- **Status amarelo (`warn`, "Disponível com restrição")**: o teste passou, mas com restrição que
  não é defeito do CRM (ex.: fonte em manutenção programada). O tester devolve
  `warnResult(mensagem)` (`testers/types.ts`) em vez da string de sucesso; o runner grava
  `status: "warn"` e o health check conta como ok. Verde = tudo certo; vermelho = falha que exige
  ação. Nenhum tester atual usa o amarelo.
- A bolinha fica **azul girando** durante o teste ("Verificando conexão..."); ao terminar, pulsa
  a cada novo `checkedAt`, mesmo quando a cor não muda.
- Testes (`src/features/integrations/testers/testers.ts`):
  - **Pusher**: `GET /channels`. **SMTP**: `transporter.verify()`. **S3**: `HeadBucket`.
  - **API do CRM**: `GET /api/openapi.json` pela URL interna (exige OpenAPI 3.x).
  - **Crons**: cron secret, agendador ativo e estado de cada rotina.
  - **Consulta de CEP**: `GET {url}/01001000/json/` com cidade e UF na resposta.
  - **Atendimento**: lê a preferência do perfil no balão.

### Logs de debug (sempre ligados)

- `integrationDebug(id)` (`src/lib/integrations/debug.ts`, fachada da biblioteca) e `debugFetch(...)` gravam
  **sempre**: não existe modo debug para ligar ou desligar (ZC-71; o campo `debugMode` antigo é ignorado). Fora do
  processo do app (scripts, testes sem a central), as linhas vão só para o log do servidor. Cada evento vai para (1) o console do servidor, colorido e com data/hora de
  Brasília; (2) `integration_logs` com TTL de **48 h**; (3) Pusher `private-integration-{id}`,
  evento `debug-log`, agrupado a cada 500 ms e dividido para caber no limite do Pusher.
- Segredos da integração e chaves sensíveis (`password`, `token`, `authorization`...) são
  mascarados antes de qualquer destino.
- O **Pusher não retransmite os próprios logs** (recursão): console + Mongo apenas. Sem Pusher
  configurado no cliente, nenhuma integração tem tempo real.
- O cartão/modal se chama **Logs** (painel "Logs" na página da integração e "Logs — {nome}" no
  modal da listagem).
- **Busca nos logs** (`DebugSearchBar` + `@xterm/addon-search` no `IntegrationConsole`), em linha
  própria acima do terminal (página e modal de logs; o modal de teste não tem). Não filtra linhas:
  Enter procura a próxima ocorrência (Shift+Enter a anterior), rola até ela e destaca todas
  (fundo âmbar `#854d0e`; atual laranja `#c2410c` com borda amarela). Setas ↑/↓ navegam com volta
  circular, contador `5/11` (`0/0` em vermelho sem resultado; `1000+` acima do limite de 1000
  destaques do addon), Esc/X limpam. Sem diferenciar maiúsculas; editar o texto só busca no Enter.
  Alcance: o que está carregado no terminal (carga inicial de 500 eventos + tempo real/Atualizar),
  até o `scrollback` de 5000 linhas — logs mais antigos do banco não entram. Linhas novas com busca
  ativa recalculam destaques e contagem sem mudar a ocorrência atual (`incremental`). O terminal
  usa `allowProposedApi: true` (decorações).
- **Maximizar/Restaurar** — **só na coluna de Logs do formulário** da integração (ícone após
  Atualizar); o modal de Logs da listagem não tem. O terminal ocupa toda a **área de conteúdo**
  do app (`<main data-dashboard-content>` do `AppShell`) — a sidebar
  continuam visíveis; não é o fullscreen do navegador. `useMaximizedFrame` redimensiona o
  PRÓPRIO Card com `position: fixed` e `z-index: 10` sobre o retângulo do `<main>` (compensa
  ancestral com `transform`, desliga a transição CSS do elemento enquanto posiciona para medir
  certo, acompanha resize da janela e da sidebar), então o xterm não remonta e mantém logs,
  busca e destaques. O `aside` fica na grade como placeholder (o formulário não pula).
  Entrada/saída com `animate()` do framer-motion (fade + escala 0,97), imediatas com
  `prefers-reduced-motion`; sem `layout`. Fechar a coluna volta a restaurado.
- Ordem do Esc: com texto na busca, limpa a busca (não propaga). Depois, no formulário
  maximizado, restaura; no modal, fecha.
- Barra do terminal: título à esquerda; à direita o indicador "Tempo real"/"Sem tempo real" e os
  botões somente-ícone **Testar conexão** e **Atualizar**. Atualizar busca os eventos gravados
  desde o último recebido (`GET /api/integrations/[id]/logs?after=`) nos dois modos. A descrição
  fica em linha própria abaixo da barra, para os controles alinharem pela linha do título.
- **Testar conexão no debug** roda o mesmo teste da tabela no próprio terminal, sem abrir modal:
  cada etapa do teste já é gravada como evento `[teste] ...`, então as linhas
  chegam pelo fluxo normal (Pusher). Os eventos do stream são ignorados para não duplicar e, ao
  terminar, o terminal busca o que faltar (única via sem Pusher). O ícone gira durante o teste e o
  status da tabela atualiza como no teste manual.
- No modal a ordem é **Tempo real → Testar → Atualizar → Fechar**, todos na mesma barra: o X absoluto do
  `DialogContent` compartilhado é ocultado só neste modal (`[&>button:last-child]:hidden`) e o Fechar
  entra pelo slot `actions` do `IntegrationDebugConsole` via `DialogClose` — sem alterar o componente base.
- Instrumentação: Pusher (`trigger`), SMTP, S3 e agendador.

### Crons e agendador interno

- O motor é `src/features/integrations/scheduler/cron-scheduler.ts` (`runSchedulerTick`). Quem
  bate o "relógio" depende do ambiente (`src/lib/integrations/runtime.ts`, `schedulerMode()`):
  - **Docker (prévias/ambientes fora da Vercel)**: `src/instrumentation.ts` inicia `startCronScheduler()` (tick por
    `setInterval`). O `vercel.json` é ignorado.
  - **Vercel** (`VERCEL` definido): o `instrumentation.ts` NÃO agenda nada em processo (funções
    são suspensas entre requisições; um tick "de carona" poderia congelar no meio e prender o
    lease). O `vercel.json` tem um único cron `* * * * *` → `GET /api/routines/scheduler-tick`,
    que chama `registerBuiltInJobs()` + `runSchedulerTick()` (mesmo motor do Docker). `maxDuration = 800` (Fluid Compute, Pro).
    Exige plano **Pro/Enterprise** (Hobby só permite cron diário). O cron nativo só roda em
    produção, então previews não disputam rotinas.
  - **Branch `qa` na Vercel**: tem deploy automático (`git.deploymentEnabled` do `vercel.json`),
    mas é uma prévia — o Vercel Cron não roda e o `instrumentation.ts` não agenda nada (`VERCEL`
    definido). Nesse ambiente as rotinas não executam sozinhas: rode-as pela tela ou chamando
    `GET /api/routines/scheduler-tick` com o token.
  - O Vercel Cron é só o relógio: rotinas, horários e liga/desliga continuam nesta tela. ⚠️ Não
    declare rotinas individuais no `vercel.json` — executariam em dobro com o agendador.
  - O tick aceita `Bearer` igual ao `CRON_SECRET` do ambiente (o que o Vercel Cron envia) **ou**
    ao cron secret da integração (`verifySchedulerTickToken`); as demais `/api/routines/*`
    seguem `verifyCronToken`. Na Vercel, defina `CRON_SECRET` nas variáveis do projeto — o teste
    de Crons falha sem ele e informa o modo de disparo.
  - `registerBuiltInJobs()` (idempotente) registra o `integrations-health-check`; sem ele a
    rotina interna falharia na Vercel, onde `startCronScheduler()` não roda.
- **Rotinas internas são do código**: não se criam nem se removem na tela (só ligar/desligar e
  agendar). `withBuiltInJobs` (`config.ts`) acrescenta à lista salva as rotinas internas de
  `DEFAULT_CRON_JOBS` que faltam, para uma rotina nova aparecer também em quem já salvou os Crons.
  Hoje: `integrations-health-check`, `precos-virada-vigencia` (diária às 00:00, nasce ligada:
  avisa as telas das empresas com preço de produto começando no dia — `offers.md`) e
  `engramind-entregar-pendencias` (a cada minuto, nasce ligada: entrega as memórias do Agente
  Vendedor que o Engramind recusou por estar fora do ar — `engramind.md`) e `pagamentos` (a cada 15 min, nasce
  ligada: envia ao gateway os cancelamentos agendados 24 h antes da cobrança e encerra os acessos vencidos —
  `payments.md`).
- Tick por minuto em cada instância (ou por invocação do Vercel Cron); cada rotina é reivindicada atomicamente em
  `integration_cron_jobs` (lease `lockedUntil` de 15 min) — só uma instância executa. A
  reivindicação já avança `nextRunAt`, então falha não repete no minuto seguinte.
- Agenda amigável (`src/lib/integrations/schedule.ts`), sempre no horário de Brasília:
  intervalo (minutos/horas, alinhado a uma grade fixa), diário, semanal (dias) e mensal (dia 31
  vira o último dia do mês).
- **Janela de horário opcional (ZC-64)**: `schedule.window = { start, end }` (`HH:mm`, Brasília), no próprio
  `Schedule`, então vale para todo consumidor (tick, `rescheduleJobs`, `runJobNow`, migração, PUT do Garimpeiro,
  resumo do teste). Na tela, o interruptor **"Limitar a uma janela de horário"** (`ScheduleWindowFields`, desligado
  por padrão; ligado, "Das"/"Às" com 08:00–18:00 de partida; desligado, a chave `window` sai do objeto — nunca
  `window: undefined`, que o "Executar agora" leria como alteração).
  - **Intervalo com janela**: a grade recomeça todo dia no "Das" (Das, Das + intervalo, … até o "Às", inclusive), em
    vez da grade fixa desde a época Unix. A cada 2 h das 08:00 às 18:00 → 08, 10, 12, 14, 16 e 18; a cada 7 h → 08 e
    15; fora da janela (madrugada, depois do fim, fim de semana) a próxima é a abertura seguinte. A janela não olha o
    dia da semana. Intervalo de 24 h ou mais com janela é recusado.
  - **Diário, semanal e mensal**: a janela só valida — horário fora dela é recusado ("O horário 07:00 está fora da
    janela (08:00 às 18:00). Ajuste o horário ou a janela."); a próxima é calculada como sem janela.
  - "Às" depois de "Das" (janela que atravessa a meia-noite não existe). Regras em `validateSchedule`, usado pelo
    editor (erro em vermelho) e pelo `scheduleSchema` (PATCH recusa com 400, nada é gravado).
  - Resumo: `"A cada 2 horas, das 08:00 às 18:00"`; sem janela, o texto de antes. Assinatura: sem janela, a mesma de
    antes (rotinas salvas não são recalculadas); com janela, sufixo `|08:00-18:00` — mudar só a janela recalcula a
    "Próxima" ao salvar, a partir do instante do salvamento (sem execução imediata nem repetição).
  - **O tick nunca executa fora da janela**: execução vencida com o relógio de Brasília fora dela (processo fora do ar,
    agendador religado, tick atrasado depois do "Às") não roda — `deferOutsideWindow` só adia `nextRunAt` para a
    próxima ocorrência dentro da janela, com o mesmo filtro atômico do lease e sem gravar `lastRunAt` nem status.
    "Executar agora" continua independente da janela, como do agendamento.
  - Selo **"Fora da janela"** na rotina ligada com janela quando o relógio de Brasília da tela (`useBrasiliaNow`,
    `isOutsideWindowAt`) está fora dela (extremos contam como dentro). Não há histórico de execuções "puladas": a
    próxima já cai dentro da janela.
  - Selo **"Rotina interna"** nas rotinas do código (`kind: "internal"`), que aceitam janela como as HTTP. A aba do
    Agente Garimpeiro usa o mesmo `CronJobRow` e herda tudo.
- **Um documento de estado por rotina** (índice único de `jobId`). `syncJobState` faz duas
  operações: um upsert só de criação (`$setOnInsert`, filtro só por `jobId`) e um recalculo sem
  upsert quando a assinatura do agendamento muda. ⚠️ Nunca combine upsert com filtro
  `scheduleSignature: { $ne }`: com o agendamento inalterado ele insere um documento por tick.
- **Editar o agendamento recalcula na hora**: `updateIntegration("crons")` chama
  `rescheduleJobs` para rotinas ativas com agendamento alterado, novas ou religadas, a partir do
  instante do salvamento; a tela já mostra a nova "Próxima". Uma execução em andamento termina
  normalmente (lease intocado). Rotina religada não dispara de imediato por um `nextRunAt` antigo.
- O recálculo no tick (edição vinda de outra instância) parte de `tickReference` (1 ms antes do
  minuto): o tick roda em hh:mm:01, e uma edição para o próprio minuto ainda executa hoje.
- **Migração `repair-integration-indexes`** (boot, idempotente): remove estados duplicados de
  rotinas (mantém a última execução real; sem nenhuma, o mais antigo) e de status, recalcula o
  `nextRunAt` pela configuração e cria explicitamente os índices das quatro coleções (únicos e
  TTL de 48 h dos logs). O autoIndex do Mongoose não os criava: os models são compilados pelo
  `instrumentation.ts` antes da conexão, com `bufferCommands: false`.
- Rotinas **HTTP** chamam `POST {URL interna}{path}` com `Bearer {cron secret}`. URL interna =
  campo "URL base interna" ou, por padrão, `http://127.0.0.1:${PORT}` — na Vercel,
  `https://${VERCEL_PROJECT_PRODUCTION_URL}` (domínio de produção, fora da Deployment Protection). Rotinas **internas** não têm path:
  `integrations-health-check` (padrão a cada 5 min) testa todas as integrações e grava o status.
- Campo público `schedulerEnabled` desliga todo o agendador. O cron secret é campo privado e
  protege `/api/routines/*` (`verifyCronToken`, agora assíncrono).
- ⚠️ **Disparo e agendamento de campanhas NUNCA são rotinas deste agendador** (constituição): o
  disparo pelo WhatsApp será reconstruído no produto. Há teste garantindo que nenhuma rotina padrão
  trata de campanhas.
- Rotinas internas são do código: `withBuiltInJobs` completa as que faltam na lista salva e tira as
  internas salvas que o código não tem mais (rotina removida); as rotinas HTTP salvas ficam.

### Executar agora

- Botão **Executar agora** em cada rotina (ao lado do liga/desliga), com confirmação explícita:
  rotinas HTTP têm efeito real. Exige `integrations.crons.run`
  (sensível, independente de `.edit` — quem só vê + executa usa o botão com o formulário somente
  leitura).
- Executa a versão **salva** da rotina. Desabilitado, com o motivo no tooltip, quando: sem
  permissão; rotina nova ou com alterações não salvas ("Salve as alterações antes de
  executar", `runNowBlockReason`); ou já em execução.
- Funciona com a rotina desativada e com o agendador desligado — a execução manual independe do
  agendamento.
- `runJobNow` (`cron-scheduler.ts`) reivindica só o **lease** (`lockedUntil`), nunca `nextRunAt`:
  a próxima execução agendada não muda. Lease ocupado (tick ou outra execução manual, em
  qualquer instância) → 409 "já está em execução"; rotina não salva → 404. O resultado grava
  última execução/status/duração/erro como no tick; falha da rotina responde 200 com `ok:false`.
- Auditoria (`entidade: "Integracao"`, `entidadeId: "crons"`) com `execucaoManual`, `resultado`,
  `mensagem` e `duracaoMs`; eventos `[manual]` no debug dos Crons. `maxDuration = 800` (Vercel).

### Largura dos campos

- Grades Geral/Campos públicos/Campos privados usam `FIELD_GRID` (`components/detail/draft.ts`; a página de detalhe é
  composta pelos subcomponentes de `components/detail/`, cada um com até ~200 linhas):
  dois campos dividem a linha e o último de uma quantidade ímpar ocupa a linha inteira; abaixo de
  `sm`, um por linha. Nenhum campo tem `col-span` próprio (o `TokenField` segue a regra).
- No editor de agenda, os controles (`CONTROL` em `ScheduleEditor.tsx`) dividem a linha em partes
  iguais, sem larguras fixas; conectores ("às", "no dia") ocupam só o texto.

### Documentação Swagger (OpenAPI) e explorador

- **Card "Documentação da API"** (`hasApiDocs` da lib): só nas integrações que têm API para explorar, ou seja,
  sem `apiDocs: false` e com `permissions.explore`. Desde a lib `v0.21.0` (ZC-82), Autenticação, Pusher, SMTP,
  Storage S3, Tema, Termos e Landing Page saem da biblioteca com `apiDocs: false` e não mostram o card; o `swaggerUrl`
  já gravado nelas continua intacto (escondido, o card não o envia).
- **Campo `swaggerUrl`** no documento da integração, fora dos campos públicos e privados (editado pelo card acima,
  entre Geral e Campos públicos). Opcional,
  http(s), até 2000 caracteres, auditado como campo comum. Só aceita **OpenAPI 3.x em JSON**: a
  própria especificação (`/openapi.json`) ou a página do Swagger UI que a publica (`/docs`).
  Swagger 2.0, YAML e outros formatos são recusados com mensagem em pt-BR ao explorar.
- **Explorar** fica habilitado com URL salva, sem alterações pendentes e com a permissão
  `integrations.<id>.explore` (tooltip explica o motivo quando desabilitado). Troca a coluna da
  esquerda (formulário ↔ explorador) com animação; os logs seguem à direita (o botão de debug também fica na barra do explorador, ao lado de Recarregar) e recebem as linhas
  `[explorar] MÉTODO caminho → status (ms)` quando o debug da integração está ligado.
- **Localização da especificação** (`src/features/integrations/openapi/spec-source.ts`): JSON direto;
  HTML → `url:` do `SwaggerUIBundle`/`swagger-initializer.js` → `openapi.json`,
  `swagger.json` e `v3/api-docs` ao lado e na raiz. Timeout 10 s, limite 5 MB, cache de 10 min por
  instância (`?refresh=1` força; botão "Recarregar especificação").
- **Parser** (`openapi/parser.ts`, puro): OpenAPI 3.0/3.1; `$ref` de parâmetros, corpos e
  respostas resolvidos; schemas de `components.schemas` viram `{ ref }` (ciclos inofensivos,
  expandidos sob demanda); `allOf` mesclado; `anyOf [X, null]` (Pydantic) = X anulável;
  operações identificadas por `"MÉTODO /caminho"` (única); sem tag → "Outros" (por último);
  cookies fora; `security: []` torna a operação pública.
- **Adaptadores** (`openapi/adapters.ts` + `explorer` no catálogo): URL base e autenticação
  montadas **no servidor**. Hoje nenhuma integração tem adaptador (`EXPLORER_ADAPTER_IDS` vazio); o
  mecanismo continua para integrações futuras. Sem adaptador, a
  base é o primeiro `servers` da especificação (relativo à URL da documentação) e as chamadas vão
  **sem credenciais**; a tela avisa.
- **Execução** (`openapi/explorer-service.ts`): só operações que existem na especificação, com o
  caminho montado a partir do template e parâmetros codificados (sem URL livre); credenciais só
  para a mesma origem da base do adaptador; o cliente não define `Authorization`, `Cookie`,
  `Host` etc.; `redirect: "manual"`; timeout 30 s; resposta até 1 MB
  (truncada com aviso); credenciais ecoadas na resposta são mascaradas. POST/PUT/PATCH/DELETE pedem
  confirmação na tela e geram auditoria (`explorador`, `operacao`, `status` — sem o corpo).
- **UI** (`components/explorer/*`): busca, abas Operações/Schemas, grupos por tag com contagem,
  badge por método, cadeado em rotas autenticadas, "obsoleta"; operação expandida com formulário
  de parâmetros gerado pelo schema (enum/boolean em select, obrigatórios validados), corpo JSON com
  exemplo gerado (`example` → `default` → tipo/formato; `readOnly` fora) e "Restaurar exemplo",
  respostas documentadas e painel de resposta (status, latência, cabeçalhos, JSON formatado,
  Copiar). ⚠️ Sem `layout`/`layoutId` do framer-motion nesta página (ver bug de tela em branco).

### API do CRM — documentação OpenAPI

- **Especificação gerada no código** (`src/features/public-api/openapi/spec.ts`, `buildPublicApiSpec`):
  OpenAPI 3.1, `info.version` = versão do `package.json`, `servers: ["/"]`. Documenta os endpoints
  públicos por token (hoje a API de entrada, `companyToken`). O endpoint MCP e o link público de
  mídia saíram junto com a integração externa de WhatsApp.
- **Fora de propósito** (`PUBLIC_ROUTES_OUTSIDE_SPEC`): rotinas/crons, entrada e cadastro
  (`/sign-in`, `/sign-up`), as rotas do Auth.js (`/api/auth/*`, inclusive o autocadastro) e as
  próprias páginas de documentação.
- **Rotas públicas** (sem sessão nem token, só contrato): `GET /api/openapi.json` e `GET /api/docs`
  (Swagger UI do `swagger-ui-dist` via unpkg).
- **API do CRM** (`crm_api`): além da documentação, o card "Tokens do sistema" (`SystemApiTokensCard`,
  só com `integrations.crm_api.tokens`) gera, edita e revoga tokens da API de entrada que valem para
  várias empresas escolhidas — ver `data-sources.md`, "Tokens do sistema".
- **Documentação gerenciada**: `managedSwaggerPath` (só `crm_api`) fixa a `swaggerUrl` em
  `getInternalBaseUrl() + /api/openapi.json`; o campo fica somente leitura e o PATCH responde 400
  ("servida pelo próprio CRM").
- **Regra permanente** (AGENTS.md): criar/alterar/remover endpoint público por token exige atualizar
  a especificação e `PUBLIC_TOKEN_ROUTES` no mesmo commit; o teste
  `__tests__/features/public-api/public-api-openapi.test.ts` lê `PUBLIC_ROUTE_PATTERNS` do
  `src/middleware.ts` e falha se uma rota pública não estiver documentada nem em
  `PUBLIC_ROUTES_OUTSIDE_SPEC`.
- **API de entrada** (fontes de dados por empresa): rotas públicas por token da empresa em
  `/api/entrada/v1/{slug}/…`, na mesma OpenAPI da API do CRM. Os tokens são da EMPRESA (gerados em
  Configurações › Fontes de dados), não da integração. Ver `modules/data-sources.md`, "API de entrada".

### Rotina do Agente Classificador

`classificador-classificar` (interna, diária às 07:00, ligada): classifica a base das empresas com o
Agente Classificador ligado (`classifyAllCompanies`). Usa o mesmo motor no Docker (`instrumentation.ts`)
e na Vercel (tick do Vercel Cron). O Classificador lê só as compras guardadas (`client_purchases`).

### Rotina do Agente Garimpeiro (ZC-50)

`garimpeiro-prospectar` (interna, a cada 30 min, ligada): enfileira uma execução por empresa com o Agente Garimpeiro
ligado (`enqueueGarimpeiroCycle`); a fila anda no fim de cada tick do agendador (`pumpGarimpeiroQueue`). Espelhada na aba
global da IA pelo MESMO `CronJobRow`, gravando por `updateCronJob(jobId, { schedule, enabled })` (troca só o job, valida,
audita e reagenda; rota `GET/PUT /api/ai/garimpeiro/schedule`). Global desligado: o resultado da rotina mostra o motivo.
Decisão do dono: roda em VPS, sem variante Vercel. Ver `garimpeiro.md`.

No celular (ZC-57), o cabeçalho de cada rotina (`CronJobRow`, na tela de Crons e nessa aba) quebra em duas linhas: o
nome inteiro na primeira e Executar agora, interruptor e remover na segunda. Na lista de planos (`PlanRow`) o nome não é
cortado e interruptor/editar/excluir descem para uma linha própria.

### Exa.ai (motor de busca do Agente Garimpeiro, ZC-50)

Integração `exa` com o segredo `apiKey` (cifrado), teste de conexão (busca mínima) e logs. Consumida só por
o cliente do módulo `/exa` (`src/lib/web-search/exa/client.ts` só traduz para o contrato neutro `src/lib/web-search`). Card "Onde é usado" (módulo `/exa`, ZC-71): onde o
motor é usado (Agente Garimpeiro, motor padrão de `SEARCH_ENGINES`). Desde a ZC-85 o Agente Garimpeiro também tem o
motor **Nativo** (busca do próprio modelo, sem integração) e a lista de motores de reserva: sem a chave do Exa.ai, a
busca passa ao próximo motor da lista (ver `garimpeiro.md`, "Motor de busca").

### Custos de IA: PTAX, models.dev e rotinas (ZC-63, portado do Opex OPE-203)

Fontes públicas, sem credencial, do custo de tabela e do custo efetivo das chamadas de IA (ver `ai.md`, "Custo de
tabela", "Custo efetivo" e "Custos por agente"). As duas integrações são dado da área de IA: usam as permissões
`integrations.ai.view/.edit/.explore`, têm teste de conexão (`src/features/ai-billing/server/testers.ts`) e logs.

- **Cotação do dólar (PTAX)** (`fx_ptax`, campo `baseUrl` = serviço OData Olinda do Banco Central): PTAX de
  **venda** gravada por dia corrido em `fx_rates_daily` (fim de semana e feriado herdam o último dia útil; hoje só é
  gravado quando a cotação sai). Dia passado sem cotação aparece como faltante — o R$ fica indisponível, nunca zero —
  e a leitura pede o preenchimento em segundo plano.
- **Preços de modelos (models.dev)** (`models_dev`, campo `apiUrl`): catálogo público de preços por 1M de tokens
  (Anthropic, OpenAI, Gemini). A cópia boa fica em memória (6 h) e em `ai_price_catalogs` (também usada pelos
  catálogos do Command Code e do Vercel AI Gateway); falhou, vale a última cópia, com aviso no log.
- **DeepSeek**: campo público **Feriados fora de pico** (`offPeakHolidays`, uma data AAAA-MM-DD por linha, calendário
  de Pequim), já preenchido com os feriados oficiais de 2026 e 2027 e editável.
- Rotinas internas (`DEFAULT_CRON_JOBS`, ligadas):
  - `fx-ptax-daily` (a cada 3 h): grava a PTAX a partir do primeiro dia que falta.
  - `ai-subscription-days` (a cada 30 min): grava em `ai_subscription_days` o uso total diário das assinaturas com
    API de cota (OpenCode Go: `GET /console/api/go/status` e `/usage/cost-by-day` com a chave e o User-Agent do CRM;
    Command Code: `/alpha/whoami`, `/alpha/billing/subscriptions` e `/alpha/usage/summary`), agrupando as chaves da
    mesma assinatura (Go: mesmo ciclo e limites; Command Code: mesma conta). APIs não documentadas: falha deixa o dia
    "parcial" com o motivo, nunca zero, e elas nunca entram no caminho da geração
    (`src/features/ai-billing/server/quota/`).
- Tempo real: as duas rotinas publicam `ai-billing-updated` (`{ kind: "fx" | "subscription-days" }`) em
  `private-integration-ai`.

### Rotinas da carteira

- `carteira-coberturas` (interna, diária às 00:05, ligada): aplica as coberturas temporárias que começam
  no dia e devolve ao titular as que terminaram (`runCoverageTransitions`).
- `carteira-devolucao-bolsao` (interna, diária às 03:00, ligada): antes, em toda empresa, o Prazo para vender
  cliente do Bolsão (volta e aviso dos clientes em teste, `runSaleTrials`); depois, referência
  inicial do contato, devolução ao Bolsão e avisos das empresas com a Devolução ao Bolsão ligada
  (`runReturnToBolsao`, em lotes com orçamento de tempo; o que sobra continua na próxima execução).
- `carteira-importancia` (interna, diária às 06:30, ligada): faturamento de 12 meses e
  Importância dos clientes de todas as empresas ativas (`recalculateAllCompanies`), depois do
  Classificador.
- `resumo-matinal` (interna, a cada 5 min, ligada): envia o resumo matinal das empresas que
  estão no horário configurado (até 2 h depois), uma vez por vendedor e dia (`runMorningSummaries`).
- `conversa-reserva-vencida` (interna, a cada 5 min, ligada): manda ao Bolsão as conversas de
  campanha cuja reserva da vendedora venceu sem resposta dela (`runCampaignReservations`). Não dispara nem
  agenda campanha (o id e o caminho das rotinas não usam "campa", regra testada).
- `atendimento-encaminhamento-pendente` (interna, a cada 1 min, ligada, ZC-90): retoma as mensagens recebidas há mais de
  1 min com o encaminhamento por terminar (`Message.encaminhamento` = `atribuir_campanha` ou `encaminhar`), da etapa
  gravada: liga a resposta à campanha e encaminha ao Agente Atendente ou à regra da carteira (`runPendingInboundRouting`,
  com orçamento de tempo). Sem pendência, não faz nada. Ver `modules/sales-agent.md`.
- `central-de-alertas` (interna, a cada 15 min, nasce desligada: liga quem configurou os alertas das empresas): abre, reatribui, fecha sozinho e reabre
  os alertas das empresas ativas (`runAlertRoutine`, as avaliadas há mais tempo primeiro, com orçamento de
  tempo). Só avisa no CRM. Ver `modules/alerts.md`.
- `agente-vendedor-leitura-documentos` (interna, a cada 1 min, ligada): continua a leitura dos
  documentos da base de conhecimento do Agente Atendente (lotes de páginas do PDF e análise das sugestões) e
  retoma as interrompidas (`runKnowledgeReading`, com lease no documento e orçamento de 4 min). Sem documento
  pendente, não faz nada. Ver `modules/sales-agent.md`, "Base de conhecimento".
- `agente-vendedor-limpeza-base` (interna, diária às 04:00, ligada): apaga os órfãos da base de
  conhecimento com mais de 24 h — trechos de versão antiga ou de documento excluído, sugestões pendentes de
  documento excluído e arquivos do storage que não são o arquivo atual de um documento
  (`runKnowledgeCleanup`; lista o storage por prefixo da empresa com `listObjectsPage`). Ver
  `modules/sales-agent.md`, "Leitura".

Mesmo motor no Docker e na Vercel. Detalhe em `modules/portfolios.md`, `modules/clients.md`
("Importância do cliente") e `modules/my-day.md`.

### Engramind (memórias do Agente Atendente)

Integração `engramind` (abas **Geral**, **Rede de memórias** e **Memórias**): URL base (`ENGRAMIND_BASE_URL`), URL
pública do CRM (vazio = `NEXT_PUBLIC_APP_URL`) e token do app (`ENGRAMIND_APP_TOKEN`). O token do
agente e o segredo do webhook são campos privados `managed` (gravados só pela configuração
automática; o PATCH genérico recusa e a tela não os mostra). Permissões
`integrations.engramind.view`/`.edit`/`.explore`. Rotina interna `engramind-entregar-pendencias`
(a cada minuto, nasce ligada). Detalhes em `engramind.md`.

- **Aba Memórias (ZC-71)**: o universo de memórias do app inteiro (todos os agentes e canais que o token de app
  alcança), pelo `@engramind/client` no modo app, **só leitura** (proxy `/api/integrations/engramind/universo/*` com
  lista de operações de leitura; escrita → 403 `ENGRAMIND_READ_ONLY` sem chamar o Engramind). Exige ver o Engramind,
  `integrations.ai.view` e acesso a todas as empresas (senão 403 `ENGRAMIND_MEMORIES_FORBIDDEN` e o motivo na tela).
  Rótulos legíveis dos canais (nomes de empresas, contatos e pessoas) em `GET /api/integrations/engramind/universo-rotulos`.
  Sem URL base ou token de app, a aba mostra como configurar.

### Meta — abas Geral e Custos (ZC-45)

A página `/administracao/integracoes/meta` usa abas (`MetaEditorForm` em
`src/features/integrations/components/meta/`, `IntegrationTabs` + `useUrlTab`, abas em `meta-tabs.ts`; caminho
`/meta/custos`; trocar de aba com alteração não salva no Geral pede descarte).

- **Geral**: as seções da página padrão (`DefaultIntegrationSections`, com o `MetaWebhookCard`).
- **Custos** (`MetaPricingCard` + `MetaPricingRow`): "Preços por mensagem", "Brasil · R$ (Real)" e o aviso "Os preços
  são os praticados pela Meta no Brasil. O consumo do Zaturno é uma estimativa; o valor cobrado é o que aparece em
  'Custo real na Meta'.". Uma linha por categoria da Meta (as desconhecidas vistas nos envios entram depois) com o valor
  que vale hoje ou o selo "Sem preço definido", novo valor (R$, até 4 casas; vazio = sem preço) e "Vigência a partir
  de" (padrão hoje; datas passadas aceitas), histórico recolhível (com as próximas vigências), e a linha "Franquia
  grátis de serviço (mensagens por número/mês)". "Salvar preços" abre a confirmação com as mudanças ("Mensagens
  enviadas a partir de dd/mm/aaaa passam a usar este valor."); sem `integrations.meta.edit`, somente leitura. Regras e
  API em `whatsapp.md`, "Custos do WhatsApp".

### Evolution API (WhatsApp Web, ZC-47)

Integração global `evolution` (`integrations.evolution.view`/`edit`, edição sensível, sem explorar API), pela página
padrão (`DefaultIntegrationSections`, com teste, debug e logs). Campos: "Endereço do servidor" (`serverUrl`,
obrigatório), "Endereço do Zaturno para a Evolution" (`webhookBaseUrl`, só a origem; vazio usa o endereço público do
Zaturno) e o segredo "Chave global" (`apiKey`). Sem variável de ambiente. O teste confere `GET /instance/fetchInstances` (alcance e
chave válida), lê a versão no `GET /` com timeout de 5 s (sem reprovar o teste: esse `GET /` consulta o WhatsApp Web e
pode travar com o servidor no ar; ver `whatsapp.md`) e mostra quantas instâncias há por empresa. A
instância de cada empresa fica em Configurações › WhatsApp › WhatsApp Web; regras em `whatsapp.md`. O agendador
retoma a sincronização do histórico a cada tick (`resumeHistorySyncs`).

### Storage S3 — abas Geral e Consumo

A página `/administracao/integracoes/storage_s3` usa abas (`StorageEditorForm` em
`src/features/storage/components/`, com `IntegrationTabs` + `useUrlTab`; `?aba=consumo`, padrão
`geral` omitido; trocar de aba com alteração não salva pede descarte).

- **Geral**: exatamente as seções da página padrão (`DefaultIntegrationSections`, a mesma usada
  pelo `EditorForm` das demais integrações), com o cabeçalho acima das abas.
- **Consumo** (mesmo casco da aba Consumo dos provedores de IA — componentes compartilhados em
  `src/features/integrations/components/usage/`: `UsagePanel`, `UsageMetric`, `UsageTable`,
  `UsageValue`, `RefreshButton`, `useUsageRange`; período em `src/features/integrations/usage-range.ts`,
  que expõe também `usageRangeFields`/`refineUsageRange` para abas com filtros próprios; o `UsagePanel`
  aceita `filters` ao lado do período — a IA usa para a chave de API; o Storage S3 não usa):
  - **Consumo do Storage S3** (`StorageUsageCard`): período na URL (`usageFrom`/`usageTo`, padrão
    "Último mês"), totais animados (Gravações, Acessos, Volume gravado conhecido, Volume lido
    conhecido), operações e falhas, e as tabelas **Consumo por recurso** e **Consumo por empresa**
    (ordenadas por operações, com linha de total; "Sem empresa"/"Empresa removida"). Estados:
    carregando, vazio (ação "Último mês"), erro ("Tentar novamente") e período inválido.
  - **Espaço ocupado agora** (`StorageOccupancyCard`): retrato atual do bucket (não depende do
    período), por recurso e por empresa, com "Recalcular". Calculado sob demanda listando o bucket em
    páginas de 1.000 (`listObjectsPage`); para em 100 mil arquivos ou 20 s e avisa "Resultado
    parcial". Cache de 5 min no cliente.
- **O que é medido** (`storage_usage_logs`, um registro por operação, TTL 180 dias; modelo
  `StorageUsageLog`): a medição fica só em `src/lib/storage/s3.ts` (`measured`), sem mudar os
  chamadores.
  - **Gravação**: `uploadFile` (volume = tamanho do corpo) e `getUploadUrl` (URL de upload; volume =
    `size` declarado pelo chamador, quando informado — anexos de conversa, cabeçalho de campanha e
    mídia de template).
  - **Acesso**: `getFileObject`/`getFileBuffer`/`getFileStream` (volume = `ContentLength`), `headFile`
    (metadados, sem volume) e `getFileUrl` (URL assinada de leitura: logo, mídia, PDF). O download
    por URL assinada vai direto ao bucket, então conta como acesso **sem volume**.
  - Não medidos: teste de conexão (`checkBucket`) e a listagem do espaço ocupado.
  - Falhas também são registradas (`ok: false`, erro resumido) e o erro original continua sendo
    lançado.
- **Recurso e empresa** vêm da chave (`storageKeyInfo` em `src/lib/storage/resources.ts`,
  `companies/{companyId}/{segmento}/...`): logo, mídias de conversas, cabeçalho de campanha, imagens
  de produtos, imagens de modelos de proposta, PDFs de propostas, PDFs de cotações, fotos de
  visitas, Aprender, base do Agente Atendente e "Outros". Id que não é ObjectId (ex.: `system`) → sem
  empresa. **A chave e o nome do arquivo nunca são gravados.**
- **Volume desconhecido não vira zero**: se nenhuma gravação/acesso do grupo informou o tamanho, o
  volume é `null` ("Não informado"/"—"); a nota "Volumes parciais" conta as operações sem tamanho.
- **Gravação do registro** depois da resposta (`runAfterResponse`): nunca atrasa nem quebra o uso do
  storage; falha só vira log.
- **Tempo real**: depois de gravar, publica `storage-usage-recorded` (payload vazio) no canal privado
  global `private-integration-storage_s3` (autorizado por `integrations.storage_s3.view`), no máximo
  1 vez a cada 10 s por instância; `useStorageUsage` invalida a consulta no evento e ao reassinar.
- **Permissão**: `integrations.storage_s3.view` (dado global da integração, soma de todas as
  empresas, como o consumo da IA). Rotas internas por sessão, fora do OpenAPI.

## APIs

| Rota | Permissão | Descrição |
|---|---|---|
| `GET /api/integrations` | qualquer `integrations.*.view` | Lista do que a pessoa vê, com status |
| `GET /api/integrations/[id]` | `integrations.{id}.view` (sem ela, 404) | Detalhe; segredos só como estado; `capabilities` |
| `PATCH /api/integrations/[id]` | `integrations.{id}.edit` | Campos, documentação Swagger e segredos (Zod por catálogo) |
| `POST /api/integrations/[id]/secrets/[key]/reveal` | `integrations.{id}.edit` | Valor do campo privado (banco ou `.env`), `no-store`, auditado sem o valor |
| `POST /api/integrations/[id]/test` | `integrations.{id}.view` | Teste em NDJSON |
| `GET /api/integrations/[id]/logs` | `integrations.{id}.view` | Logs de debug (48 h), `after`/`limit` |
| `POST /api/integrations/crons/jobs/[jobId]/run` | `integrations.crons.run` | Executar agora a rotina salva (lease; 404/409; auditada) |
| `GET /api/integrations/[id]/openapi` | `.view` + `.explore` | Especificação normalizada, base, resumo da autenticação; `?refresh=1`; 422 se não for OpenAPI 3.x |
| `POST /api/integrations/[id]/explore` | `.view` + `.explore` | Executa `{operation, path, query, headers, body}` com a autenticação do adaptador |
| `GET/PATCH /api/integrations/perfix/settings` | `integrations.perfix.view` / `.edit` | Perfil padrão dos novos usuários (versão otimista; 400/403/409) |
| `GET /api/integrations/perfix/{visao-geral,versao}` · `GET …/perfix/empresas/[companyId]/perfis` | `integrations.perfix.view` | Catálogo, escopos e perfis globais; versão em uso e versão nova; perfis da empresa |
| `GET /api/integrations/engramind/universo/*` | `integrations.engramind.view` + `integrations.ai.view` + todas as empresas | Proxy só leitura da rede de memórias do app |
| `GET /api/openapi.json` | pública | Especificação OpenAPI 3.1 da API do CRM |
| `GET /api/docs` | pública | Swagger UI da API do CRM |
| `GET/POST /api/routines/scheduler-tick` | Bearer `CRON_SECRET` ou cron secret | Tick do agendador (Vercel Cron) |
| `GET/POST /api/routines/campaign-dispatch-tick` | Bearer `CRON_SECRET` ou cron secret | Ciclo do motor de disparo de campanhas (Vercel Cron; no Docker, `setInterval` de 5 s) |
| `GET /api/integrations/engramind/connection` | `integrations.engramind.view` | Estado do Engramind (configuração automática, saúde do contexto, pendências; sem segredos) |
| `POST /api/integrations/engramind/connection/bootstrap` | `integrations.engramind.edit` | Executa/repete a configuração automática |
| `POST /api/integrations/engramind/pending-writes` · `DELETE …/{id}` | `integrations.engramind.edit` | Entregar agora / descartar uma pendência |
| `POST /api/engramind/webhook` | pública (assinatura HMAC) | Eventos do Engramind |
| `GET /api/storage/usage?from&to` | `integrations.storage_s3.view` | Consumo do storage no período (total, por recurso, por empresa); 400 período inválido |
| `GET /api/storage/occupancy` | `integrations.storage_s3.view` | Espaço ocupado agora (listagem do bucket); 502 storage indisponível |

## Consumidores

- WhatsApp: `src/features/whatsapp/outbound.ts` (`sendOutbound`, `OutboundInstruction`) com o
  adaptador da Meta (`src/features/whatsapp/meta`); sem número da empresa → `failed` com
  `WHATSAPP_NOT_CONFIGURED`.
- Pusher: `src/lib/pusher/server.ts` (`getPusherServer`, fachada `pusher.trigger`), layout raiz
  injeta key/cluster públicos (`PusherConfigBridge`); autorização de canais em
  `src/lib/pusher/channel-auth.ts`; publicação de eventos de empresa em `src/lib/pusher/channels.ts`
  (**somente servidor** — puxa a configuração das integrações e, com ela, o Mongoose). Hooks de
  cliente importam os nomes dos canais de `src/lib/pusher/channel-names.ts` (módulo puro). O teste
  `__tests__/app/client-bundle-boundary.test.ts` percorre os imports de todo arquivo `"use client"`
  e falha se ele alcançar Mongoose, banco, Pino, Pusher servidor ou `node:*` — o erro que só
  apareceria no `next build` (`Can't resolve 'net'`).
- SMTP e S3: `src/lib/email/mailer.ts` e `src/lib/storage/s3.ts` leem a integração por chamada
  (logo das empresas usa o S3 com chave `companies/{companyId}/...`).
- **Endpoint × Endpoint público** (`storage_s3.publicEndpoint`, env `S3_PUBLIC_ENDPOINT`): o
  Endpoint é o endereço usado pelo servidor (em Docker, o nome do container, ex.
  `http://minio:9000`); o Endpoint público é o que o **navegador** alcança (ex.
  `http://localhost:9000` ou o domínio do MinIO). URLs assinadas têm destino (`audience`):
  `browser` (padrão — upload direto de anexos e cabeçalhos de template, logos, abrir mídia) assina
  com o público; `server` (outro serviço baixa ou grava pelo endereço interno) assina com o interno. A assinatura SigV4
  inclui o host, por isso são dois clientes (assinar não acessa a rede). Vazio = mesmo endereço
  para os dois (S3 na nuvem). Endpoint público com **subcaminho** (proxy reverso, ex.
  `https://host/dev/minio`, com o nginx removendo o subcaminho e preservando o `Host`): a URL é
  assinada só com a origem e o subcaminho é inserido depois, porque o MinIO confere a assinatura
  sobre o caminho que recebe (`/bucket/chave`). O teste de conexão usa só o Endpoint, então não detecta um público
  errado.

## Testes

ZC-71: `__tests__/features/integrations/central-authorize.test.ts` (central no CRM: lista filtrada, 404, capabilities,
revelação com auditoria sem o valor), `__tests__/lib/integrations/config.test.ts` (não-regressão: documento antigo com
segredo cifrado pelo cofre do CRM), `__tests__/features/perfix/*` e `__tests__/features/engramind/app-universe.test.ts`.
Os testes dos componentes genéricos (lista, detalhe, logs, explorador, rotinas) vivem na biblioteca.

`__tests__/lib/integrations/*` (secretBox, schedule, config, log-format, catálogo do CRM),
`__tests__/features/integrations/cep-tester.test.ts` (teste de conexão da Consulta de CEP),
`__tests__/features/integrations/*` (copiados do Smart Desk e ajustados ao catálogo: service,
schema, rotas, scheduler, seed, runtime Vercel/Docker, lista com Agentes em desenvolvimento, página de detalhe,
explorador), `__tests__/features/public-api/public-api-openapi.test.ts` e
`__tests__/lib/pusher/channel-auth.test.ts`.
Storage S3: `__tests__/lib/storage/{resources,usage,s3-usage,s3-signed-urls}.test.ts` e
`__tests__/features/storage/{storage-usage.test.ts,StorageEditorForm.test.tsx}`.
O setup do Vitest faz mock de `@/lib/integrations/store` (store vazio → todos leem o `.env`).

---

**Mantido por**: Equipe Zaturno
**Última atualização**: 2026-11-28

## Abas com caminho próprio (ZC-27)

As abas de cada integração ficam no caminho (`/administracao/integracoes/{id}/<aba>`, ZC-27): IA, cada provedor de IA, Storage S3 e Engramind. A integração Landing Page não tem abas de configuração, e as partes da página ficam em `/administracao/integracoes/landing/<parte>`. `useUrlTab` recebe `integrationTabBase(def.id)`; o endereço antigo `?aba=` redireciona e a aba com alterações não salvas pede descarte. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).

## Marketing (ZC-93)

`/administracao/integracoes/marketing` guarda o aplicativo OAuth do Google Ads (ZC-98, `googleAdsClientId` e `googleAdsClientSecret`, ver `marketing-google-ads.md`) e edita os quatro prazos globais (`integrations.marketing.view`/`edit`). Eles ficam em `marketing_policies`, com histórico de revisões, e não nos campos da central. Rotina `marketing-google-ads`, a cada minuto. Rotas próprias: `GET/PUT /api/integrations/marketing/policy` e `POST .../policy/impact`. Reduzir exige a confirmação do impacto. Ver `marketing.md`.

## Painel de Marketing (ZC-102)

`marketing-reconciliacao` confere a semana anterior às segundas, 06h de Brasília. `marketing-conversoes` retoma lotes pendentes. Veja [Painel](marketing-dashboard.md).
