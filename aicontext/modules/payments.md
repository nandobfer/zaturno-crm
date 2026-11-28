# Pagamentos: assinatura dos planos e vagas adicionais (ZC-23)

Cobrança da assinatura dos planos da plataforma e da compra de vagas adicionais de usuários pelo **AbacatePay**, com o
gateway atrás de um contrato + adapter. Issue nandobfer/zaturno-crm#49.

## Arquitetura

- **Contrato** (`src/lib/payments/`): `types.ts` (tipos internos), `gateway.ts` (`PaymentGateway` e
  `PaymentWebhookCodec`), `errors.ts` (`GatewayError` com mensagens pt-BR), `period.ts` (período pela âncora),
  `paths.ts` (rota do webhook) e `resolve.ts`, o **ponto único** que lê a integração "Pagamentos":
  - `requirePaymentGateway({ requireWebhook })` — gateway pronto ou 409 `PAYMENTS_NOT_CONFIGURED`
    ("O pagamento não está disponível no momento.");
  - `getPaymentsAvailability()` — `{ disponivel, gateway, modo }`, **nunca lança** (fonte das telas);
  - `loadPaymentsSettings()`, `buildGateway`, `webhookCodecOf`, `secretKeysForMode`.
- **Adapter AbacatePay** (módulo `@nandobfer/integracoes/pagamentos`, ZC-71; `src/lib/payments/*` só reexporta o contrato e o `resolve`): o **único** lugar com nomes de campo, rotas, envelope
  `{ data, success, error }`, nomes de evento e regras do provedor. `client.ts` (Bearer, `https://api.abacatepay.com/v2`,
  timeout 10 s, log de debug só com método/caminho/status), `signature.ts`, `events.ts`, `index.ts`
  (`createAbacatePayGateway`, `abacatePayWebhookCodec`, `abacateModeFromKey`, `ABACATEPAY_WEBHOOK_EVENTS`).
- **Negócio** (`src/features/billing/`): serviços, hooks, componentes e utilitários. Telas e serviços de plano não
  conhecem o provedor.

## Regras do AbacatePay conferidas (documentação oficial)

| Regra | Efeito |
|---|---|
| `POST /subscriptions/create` aceita `items` com no máximo 1 item; cobra preço × `quantity` | Bloco de vagas = assinatura com `quantity = N`; o adapter sempre envia 1 item |
| Preço e tipo de cobrança do produto não mudam depois de criado | Produtos versionados (abaixo) |
| `POST /products/delete` só arquiva; não cancela assinaturas | Arquivar a versão antiga é seguro para quem já assina |
| `products/create` com `externalId` repetido → `Product with externalId already exists` | `ensureProduct` busca por `GET /products/get?externalId=` e reaproveita |
| Checkout com o mesmo `externalId` volta como está, **mesmo pago** | O `externalId` do checkout leva o id da intenção (R2) |
| `customers/create` faz upsert por CPF/CNPJ, e-mail ou celular | Um cliente por CNPJ; editar os dados chama de novo |
| `change-plan` fica pendente até a próxima cobrança, mesmo ciclo, mínimo R$ 1,00 | Troca no mesmo ciclo; recusa vira mensagem clara |
| `subscriptions/cancel` cancela **na hora**, sem pró-rata | O cancelamento é agendado e a rotina o envia 24 h antes da cobrança |
| A ordem dos eventos não é garantida; cada cobrança também dispara `checkout.completed` | O webhook assina só `subscription.*`; `checkout.*` é ignorado |
| Entrega: `2xx` ok; `5xx`/`408`/`429` → nova tentativa (7 em ~18 h); `4xx` não repete; `410` desativa | Falha responde 500; verificação inválida responde 401; nunca 410 |
| Verificação: `X-Webhook-Secret` (ou `?webhookSecret=`) em tempo constante + `X-Webhook-Signature` = HMAC-SHA256 base64 do corpo bruto com a chave pública fixa | `verifyAbacateDelivery` |
| Chave `abc_dev_` = Modo Teste; `abc_prod_` = produção; 100 req/s | Uma chave por modo (abaixo) |

### Divergências e pendências

- **Datas do período:** `GET /subscriptions/get` cita `currentPeriodStart/End` e `nextChargeAt`, mas o schema não traz.
  O adapter usa quando vierem; senão `periodFor(âncora, ciclo, data do pagamento)` (`addMonthsBr`, nunca encadeia).
- **`metadata` do checkout** pode não voltar no webhook: o vínculo vem **primeiro da intenção local** pelo `checkoutId`,
  depois do `metadata.companyId` (conferido contra a intenção).
- **`externalId` do checkout de plano (R2, diverge da especificação §6.6):**
  `zaturno-{companyId}-plano-{planoId}-{ciclo}-v{versao}-{intencaoId}`. O reaproveitamento do checkout pendente é feito
  pela intenção local. Vagas: `zaturno-{companyId}-vagas-{intencaoId}`.
- **Dados de cobrança em `companies.dadosCobranca`** (a especificação fala em `companies.cobranca`, que colide com
  `companies.plano.cobranca` = mensal/anual).
- **Sobreposição em `companies.planoSobreposto`** (fora de `plano`, porque as correções automáticas regravam o
  subdocumento inteiro).
- **Conferência ao vivo pendente:** o MCP do AbacatePay respondia `401 Invalid or inactive API key` no planejamento; os
  testes usam mocks. A conferência manual em Modo Teste (contratação, renovação, portal, cancelamento) fica para depois
  de renovar a chave.

## Integração "Pagamentos" (`/administracao/integracoes/pagamentos`)

- Campos públicos: **Gateway** (`abacatepay` | `nenhum`, padrão `abacatepay`) e **Modo** (`teste` | `producao`, padrão
  `teste`).
- **Uma chave por modo, as duas guardadas** (decisão do dono, Q1 opção b): `apiKeyTeste` (`abc_dev_…`) e
  `apiKeyProducao` (`abc_prod_…`). Cada uma é obrigatória **só no modo dela** (`SecretFieldDef.requiredWhen`): o PATCH
  genérico recusa trocar para um modo sem a chave dele ou limpar a chave do modo em uso. Chave do ambiente errado
  (prefixo) deixa o pagamento indisponível e o teste reprova.
- Segredos `managed` (só o registro do webhook grava, por `writeManagedSecrets`): `webhookSecretTeste`,
  `webhookSecretAnteriorTeste`, `webhookSecretProducao`, `webhookSecretAnteriorProducao`.
- Card do módulo `/pagamentos`: situação do webhook no modo em uso, "Registrar webhook" / "Registrar de novo"
  (com confirmação), aviso "O webhook precisa de um endereço https público.", as 11 permissões da chave e os últimos 50
  eventos com "Reprocessar" nos que falharam (tempo real por `private-integration-pagamentos`).
- Teste de conexão (`/api/integrations/[id]/test`): loja, produtos, assinaturas e webhooks; mensagens pt-BR para chave
  inválida, expirada, sem permissão (com a rota) e da API v1.
- **Disponível** (botões de assinar, vagas, cancelar e portal aparecem) = gateway ≠ "Nenhum" + chave do modo no
  ambiente certo + webhook registrado no modo.
- Permissões: `integrations.pagamentos.view` e `integrations.pagamentos.edit` (sensível). Sem `exploreKey`.

### Registro do webhook (`registerPaymentsWebhook`)

1. URL = `appBaseUrl` (`src/lib/http/app-base-url.ts`) + `/api/webhooks/payments/abacatepay`; sem `https` público → 400.
2. Gera segredo de 48 bytes (64 caracteres base64url) e grava como atual, com o atual virando "anterior".
3. Registra no gateway; falhou → restaura os segredos e nada muda.
4. Remove o webhook antigo e limpa o "anterior"; se a remoção falhar, fica o aviso e o anterior continua aceito.
5. Grava `billing_gateway_state` (`_id = "{gateway}:{modo}"`), audita `Integracao`/`ATUALIZAR` sem o segredo.

## Produtos versionados (integração Planos)

- Cada plano guarda `pagamentos[gateway][modo] = { mensal, anual, vaga, historico[] }` (`ProductRef` com `productId`,
  `externalId = zaturno-{planoId}-{mensal, anual ou vaga}-v{n}`, versão, nome, descrição, preço em centavos, estado
  `sincronizado`, `pendente` ou `falha`, motivo e `arquivadoEm`).
- **Campo do servidor:** o PUT dos planos não aceita `pagamentos`; `updatePlans` reconcilia a partir do estado
  **gravado** (relido na gravação, com `produtosVersao` para não perder uma sincronização concorrente) e nunca chama o
  gateway.
- Versiona: nome ou público → as três; preço mensal → mensal; total do ano → anual; preço da `vaga_adicional` → vaga.
  Não versiona: benefícios (exceto o preço da vaga), destaque, padrão, ativo, ordem, limiares e o texto do botão. Preço
  0 → sem produto daquele ciclo.
- `syncPlanProducts` (botão "Sincronizar produtos" e sob demanda no checkout): cria a versão pendente, marca
  `sincronizado` e **só depois** arquiva a anterior; troca pendente que aponta para a versão a arquivar é refeita com a
  nova antes. Grava só `planos.$[p].pagamentos` (sem mexer na `version` do editor).
- Bloco "Produtos no gateway" no card de Planos: versão, estado, preço no plano × preço no gateway, motivo da falha.
- Campo "Texto do botão de assinatura" (1–30 caracteres, padrão "Assinar") no rascunho único do card.

## Coleções

| Coleção | Conteúdo |
|---|---|
| `billing_subscriptions` | Assinatura do plano e cada bloco de vagas; único `gateway + subscriptionId`; estado (`ativa`, `em_retentativa`, `cancelada`, `encerrada`), `vigente`, âncora, período, próxima cobrança, cancelamento agendado/enviado, causa, `acessoAte`, `trocaPendente`, `ultimoEventoEm` |
| `billing_checkout_intents` | Intenção antes do pagamento (`criando`, `pendente`, `concluida`, `substituida`, `falha`); uma pendente por empresa e tipo |
| `billing_payments` | Pagamentos confirmados; único `gateway + paymentId` |
| `billing_events` | Eventos do webhook; único `gateway + eventId`; resultado, motivo, tentativas, corpo (TTL 90 dias) |
| `billing_gateway_state` | Webhook por gateway e modo e as recusas (aproximadas, gravadas no máximo 1×/min por processo) |

Empresa: `dadosCobranca` (razão social, CNPJ só dígitos, e-mail, celular, `clientes[gateway][modo]`), `criadaPor` e
`planoSobreposto`. Índices pela migração `payments-integration` (não toca nas empresas: `criadaPor` não é preenchido nas
existentes, R4).

## Webhook (`/api/webhooks/payments/abacatepay`)

Pública (padrão exato em `PUBLIC_ROUTE_PATTERNS` e em `PUBLIC_ROUTES_OUTSIDE_SPEC`), `runtime: "nodejs"`, processa
dentro da requisição:

1. Verifica segredo (atual e anterior dos dois modos) + HMAC do corpo bruto → senão **401** sem efeito.
2. JSON inválido → 400. `checkout.*`, desconhecido ou `apiVersion ≠ 2` → ignorado (200).
3. Idempotência pelo `id` do evento: já processado/ignorado → 200; com falha anterior → reprocessa. O evento em curso
   fica `processando` (com `processandoDesde`): a entrega repetida (ou o "Reprocessar") recebe 503/409 e não roda em
   paralelo; passado o prazo de 2 min (rota com `maxDuration` de 60 s), o processamento é tido como abandonado e pode
   ser retomado. A reivindicação é atômica (`updateOne` condicional).
4. `processBillingEvent` (também usado pelo "Reprocessar"): empresa pela intenção, pelo metadata ou pela assinatura;
   empresa inexistente → ignorado; evento de outro modo → ignorado.
5. Falha → `resultado: "falha"`, log `error` com `companyId`, auditoria e **500** (o gateway tenta de novo).

### Efeitos (`processBillingEvent`)

| Evento | Plano | Vagas |
|---|---|---|
| `contratada` | Grava a assinatura, marca `vigente`, aplica o plano (`desde` = pagamento, ciclo novo, consumo zera) salvo sobreposição; a assinatura anterior (troca de ciclo) recebe cancelamento agendado | Bloco ativo; vagas somam ao limite |
| `renovada` | Período seguinte, próxima cobrança, pagamento; sai de retentativa. Com cancelamento agendado e não enviado → **o cancelamento prevalece**: cancela na hora e o acesso vai até o fim original | Idem |
| `cobranca_falhou` | `em_retentativa`, sem cortar | Idem |
| `troca_pendente` | Atualiza o valor da troca pedida | — |
| `troca_aplicada` | Plano assinado e valor novos; aplica o plano novo, salvo sobreposição | — |
| `cancelada` por nós/dashboard (`NOW`) ou portal (`NEXT_CYCLE`) | Acesso até o fim do período pago | Idem |
| `cancelada` por reembolso, contestação ou retentativas esgotadas | Corte imediato; volta ao padrão (ou sobreposição) | Saem na hora |
| `cancelada` por causa não listada (Q2) | `NEXT_CYCLE` → fim do período; `NOW` → corte imediato ("Sua assinatura foi encerrada.") | Idem |

Contratação interrompida: a assinatura só vira `vigente` depois de o plano ser aplicado. Se a aplicação falhar, o
reenvio (retentativa do gateway ou "Reprocessar") encontra a assinatura de plano ativa, não vigente e sem cancelamento
agendado e termina a ativação (auditoria `CRIAR` com `retomada: true`); a substituída numa troca de ciclo nunca volta.

Ordem: `cancelada`/`encerrada` são terminais; evento mais velho que `ultimoEventoEm` não muda nada (exceto o
cancelamento, que sempre vence). Reenvio manual (id novo) não reaplica a contratação; pagamento é único por
`paymentId`. Evento que chega antes da contratação registra a contratação primeiro.

## Rotina `pagamentos`

Job interno `PAYMENTS_JOB_ID = "pagamentos"`, a cada 15 min, **ligado de fábrica** (agendador: `instrumentation.ts` no
Docker e o tick do Vercel Cron). Por item, com captura própria:

1. Cancelamento agendado não enviado e `próxima cobrança − 24 h ≤ agora` → `cancelSubscription` no gateway,
   `enviadoAoGatewayEm` e `acessoAte`. Gateway fora do ar → tenta de novo na próxima rodada (aviso no canal de debug).
2. `acessoAte ≤ agora` → `encerrada`; plano vigente volta ao padrão (`endSubscribedPlan`, salvo sobreposição); vagas
   saem do limite (`notifyTotalChanged("usuarios")`).
3. Resumo no log da rotina: "N cancelamento(s) enviado(s), N acesso(s) encerrado(s), N falha(s)".

## Plano em vigor, limite e vagas

- Escritor único do plano: `writeCompanyPlan` (`company-plan-service.ts`) — grava, audita `PlanoEmpresa`/`ATUALIZAR` e
  publica `company-plan-changed`. Usado por `setCompanyPlan` (admin), `applySubscribedPlan`, `endSubscribedPlan` e
  `followSubscription` (`features/billing/services/apply-plan.ts`).
- **Vagas ativas** (`activeExtraSeats`): blocos `ativa`, `em_retentativa` e `cancelada` com `acessoAte > agora`.
  Checkout não pago nunca conta.
- **Limite de usuários** = incluídos no plano em vigor + vagas ativas, pelo ponto único `effectiveLimit`
  (`plan-limits.ts`), em `assertCanAdd`, `getTotalFeatureUsage` e `getCompanyPlanOverview`. Ilimitado continua
  ilimitado. O limite também vale em `/[slug]/usuarios` (R1: `createCompanyUser` e `linkExistingUser`).
- `PlanLimitError` traz `details.vagas` (feature `usuarios`, plano com preço de vaga, não descontinuado e pagamento
  disponível) → o aviso de limite mostra **"Contratar vagas"** (leva a `/{slug}/meu-plano#usuarios`).
- Preço da vaga = o do plano em vigor (inclusive o da sobreposição, D23); cada bloco mantém o preço contratado.

## Fluxos e telas

- **Botão de assinar** (`subscribeFooterState`, tabela do §5): sem pagamento ou plano grátis → sem controle; plano em
  vigor → selo "Plano atual" (com "Gerenciar vagas" se há vagas); logado sem permissão → informativo; demais → botão
  com o texto da integração Planos. Saiu o selo "Em desenvolvimento" (e a constante `LANDING_FIXED_TEXT.inDevelopment`).
- **Landing:** `getPublicSubscribeState()` (nunca lança) lido no servidor; visitante → escolhe o ciclo → `/sign-up` (ou
  `/sign-in` com cadastro fechado) com `callbackUrl=/assinar?plano=&ciclo=`; logado → `/assinar`.
- **`/assinar`** (`assinar` em `RESERVED_SLUGS`): sem sessão → entrada com volta; termos e "Crie sua empresa"
  (`CompanySetupScreen nextPath`) sem perder o destino; plano inválido → "Este plano não está disponível para
  assinatura" com "Ver planos"; uma empresa permitida → vai direto; várias → cartões do hub, as sem permissão
  desabilitadas; nenhuma → "Você não tem permissão para assinar planos em nenhuma empresa.". O destino é
  `/{slug}/meu-plano/planos?assinar={plano}&ciclo={ciclo}`, onde o fluxo abre sozinho.
- **Fluxo no app** (`useSubscribeFlow` + `SubscribeFlowDialogs`): ciclo → (troca: confirmação) → "Dados de cobrança"
  quando faltam → checkout → redirecionamento. Erros esperados reabrem a etapa: `BILLING_DATA_REQUIRED`,
  `PLAN_PRICE_CHANGED` ("O preço deste plano mudou para R$ …", nova confirmação), `PLAN_CHANGE_REQUIRED`.
  - Mesmo ciclo: "A troca para o plano {plano} vale a partir da próxima cobrança, em dd/mm/aaaa. Não há cobrança
    proporcional."
  - Outro ciclo: "A nova cobrança {anual ou mensal} começa agora e o plano passa a valer assim que o pagamento for
    confirmado. A assinatura atual não será renovada e não há reembolso do período já pago."
- **Retorno** (`?pagamento=retorno&intencao=`): `PaymentReturnNotice` acompanha o estado real (Pusher + consulta a cada
  4 s) até "Assinatura ativada"; não pago → "Pagamento não concluído." com "Tentar de novo". Nunca ativa nada.
- **Meu plano:** ciclo atual e próxima cobrança da assinatura (ou "Sem assinatura"); avisos (retentativa, "Assinatura
  cancelada; vale até dd/mm/aaaa", troca agendada, sobreposição, encerramento por retentativas/reembolso/contestação);
  "Cancelar assinatura" (texto do §8.5, plano e vagas juntos) / "Manter assinatura"; "Gerenciar pagamento" (portal
  gerado no clique); card "Dados de cobrança".
- **Bloco Usuários** (`PlanSeatsBlock`): "N usuários de M incluídos + K vagas adicionais", preço por vaga, quantidade
  (mínimo 1, sem teto), total mensal animado, "Contratar vagas"; blocos com preço contratado, renovação e situação
  ("X vagas saem em dd/mm/aaaa"), "Cancelar no fim do período" / "Manter vagas" (otimistas com reversão) e
  "Gerenciar pagamento"; aviso ao reduzir abaixo dos vinculados. Sem permissão: só leitura.
- **Administração (card Plano):** "Cobrança: {plano assinado} ({ciclo})"; toda troca manual grava a sobreposição (D17)
  sem chamar o gateway; aviso "Plano definido pela administração; cobrança: {plano}" com **"Seguir assinatura"**
  (`POST /api/companies/{id}/plan/follow-subscription`, `companies.plan`).

## D24 e autorização

- `companies.criadaPor` é gravado no autocadastro com senha (`registerAccountWithCompany`) e no "Crie sua empresa" do
  Google (`completeCompanySetup`). Empresas criadas pela administração não têm.
- `buildCompanyContext` aplica `withPlanOwnerGrant`: quem criou a empresa tem `company_plan.view` e
  `company_plan.manage` **nela** (telas, rotas, `/api/users/me?slug=` e canal em tempo real). Na simulação, a concessão
  nunca amplia o acesso real.
- Os canais `private-company-{id}-all/branch/conversation` passam a ser autorizados pelo `ctx.auth` da empresa
  (perfis por empresa da ZC-17 e D24), não mais pelo `auth` global.

## Volta depois de entrar

`safeCallbackUrl`/`authPageHref` em `src/lib/auth/callback-url.ts` (puro; o middleware importa). Quem já entrou e abre
`/sign-in` ou `/sign-up` com `callbackUrl` seguro vai para ele. "Criar conta" e "Entrar" carregam o destino; o
`SignUpForm` segue para o destino depois de entrar.

## APIs

| Rota | Permissão |
|---|---|
| `GET /api/{slug}/plan/subscription` | `company_plan.view` |
| `GET/PUT /api/{slug}/plan/billing` | view / manage |
| `POST /api/{slug}/plan/checkout` · `GET …/checkout/{intencaoId}` | manage / view |
| `POST /api/{slug}/plan/seats` · `POST/DELETE …/seats/{id}/cancel` | manage |
| `POST /api/{slug}/plan/subscription/change` · `POST/DELETE …/subscription/cancel` | manage |
| `POST /api/{slug}/plan/portal` | manage |
| `GET /api/integrations/pagamentos/status` · `GET …/events` | `integrations.pagamentos.view` |
| `POST /api/integrations/pagamentos/webhook-register` · `POST …/events/{id}/reprocess` | `integrations.pagamentos.edit` |
| `GET /api/integrations/planos/products` · `POST …/products/sync` | `integrations.planos.view` / `.edit` |
| `POST /api/companies/{id}/plan/follow-subscription` | `companies.plan` |

Todas as de `/api/{slug}/plan/*` usam `withCompanyRoute` (404 genérica para slug inexistente/sem acesso).

Códigos: `PAYMENTS_NOT_CONFIGURED`, `BILLING_DATA_REQUIRED`, `PLAN_PRICE_CHANGED` (`details.precoCentavos`),
`PLAN_CHANGE_REQUIRED`, `PLAN_UNCHANGED`, `INVALID_PLAN`, `SEATS_UNAVAILABLE`, `CANCELLATION_ALREADY_SENT`,
`PAYMENT_GATEWAY_UNAVAILABLE` (503), `PAYMENT_GATEWAY_REJECTED`, `NO_SUBSCRIPTION`, `WEBHOOK_NEEDS_PUBLIC_HTTPS`.

Tempo real: `company-billing-changed` (`{ companyId }`) no canal da empresa (invalida `companyPlanKeys.all`);
`billing-event-recorded` e `payments-status-changed` em `private-integration-pagamentos`.

Auditoria: entidade `Assinatura` (`CRIAR`, `ATUALIZAR`, `CANCELAR`, `AGENDAR_CANCELAMENTO`, `DESFAZER_CANCELAMENTO`),
`PlanoEmpresa`, `PlanosPlataforma` (produtos `CRIAR`/`ARQUIVAR`), `Empresa` (dados de cobrança com CNPJ mascarado) e
`Integracao` (webhook, sem o segredo).

## Testes

`__tests__/lib/payments/*`, `__tests__/features/billing/*`, `__tests__/features/plans/product-versions.test.ts`,
`__tests__/app/api/payments-abacatepay-webhook.test.ts`, `__tests__/app/api/billing-routes.test.ts`,
`__tests__/lib/auth/plan-owner-grant.test.ts`, `__tests__/lib/auth/callback-url.test.ts` e as ampliações em
`plan-limits`, `company-user-service`, `company-plan-service`, `plans`, `middleware`, `sign-up-form`, `sign-in-form`,
`landing-page`, `my-plan-view`, `plans-settings-card`, `integration-service` e `catalog`.
