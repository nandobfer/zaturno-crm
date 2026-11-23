# WhatsApp (canal próprio na Meta — WhatsApp Cloud API)

O Zaturno fala direto com a Meta (WhatsApp Cloud API, Graph API por `fetch`, sem SDK). Substitui o
orquestrador externo (assistente Sipal). Código em `src/features/whatsapp/**`; o motor de disparo
das campanhas está em `campaigns.md`, "Disparo".

## Princípios

- **Ponto único de envio**: `sendOutbound` (`src/features/whatsapp/outbound.ts`) com o contrato
  `OutboundInstruction` / `OutboundSendInput` / `OutboundSendResult`. O adaptador da Meta fica por
  trás (`meta/send.ts`); nenhuma função de negócio escolhe canal. O canal em uso é decidido pela
  integração **Meta** (Administração › Integrações), nunca por variável de ambiente.
- **Um número por empresa**: cada empresa cadastra o próprio número (Configurações › WhatsApp). A
  integração global guarda só o que vale para todas (versão da Graph, modo da mídia recebida, token
  de verificação do webhook, App do Zaturno). O mesmo número pode estar em várias empresas: cada
  uma tem o próprio cadastro e **todas** recebem as mensagens dele.
- **Sem número**: todo envio devolve `failed` com `WHATSAPP_NOT_CONFIGURED` ("O WhatsApp não está
  configurado para esta empresa.", não repetível); as telas mostram `WhatsAppNotConfiguredNotice`
  (`src/features/whatsapp/components`), com atalho para a aba WhatsApp para quem tem
  `settings.whatsapp.edit`.
- **Segredos** (token de acesso, App Secret, PIN de duas etapas) são cifrados com
  `INTEGRATIONS_ENCRYPTION_KEY` (`src/lib/crypto/secretBox`) e nunca voltam em resposta, tela, log,
  debug da integração ou auditoria (a auditoria registra só "configurado"/"alterado").

## Integração `meta` (global)

`src/lib/integrations/catalog.ts`, permissões `integrations.meta.{view,edit,explore}`.

| Campo | Tipo | Padrão | Uso |
|---|---|---|---|
| `graphApiVersion` | texto | `v23.0` | Versão de todas as chamadas (`graph-client.ts`; formato inválido usa o padrão) |
| `inboundMediaMode` | `storage` \| `reference` | `storage` | Mídia recebida: baixar e guardar no S3, ou só guardar o id da Meta e baixar ao abrir (a Meta guarda 30 dias) |
| `zaturnoAppId` | texto | — | App do Zaturno (embedded signup futuro); hoje só guardado |
| `webhookVerifyToken` (segredo) | — | obrigatório | `hub.verify_token` do handshake do webhook |
| `zaturnoAppSecret` (segredo) | — | — | Valida a assinatura de eventos que não citam número cadastrado |

Cartão **Webhook** na tela da integração (`components/meta/MetaWebhookCard`,
`GET /api/integrations/meta/webhook`, `integrations.meta.view`): endereço para cadastrar na Meta,
somente leitura e com Copiar, derivado da URL base do app (`NEXT_PUBLIC_APP_URL` → domínio de produção
da Vercel → origem pública da requisição) + `/api/webhooks/meta`; data e resultado do último evento
autêntico, último processado e o total aproximado de recusas por assinatura inválida (relido a cada 30 s).

Teste de conexão (`meta/tester.ts`): exige o token de verificação; mostra quantas empresas têm número
e o último evento; com App do Zaturno preenchido, valida o app na Graph (`GET /{appId}` com app token).

## Número da empresa (`whatsapp_numbers`)

Modelo `WhatsAppNumber` (único por `companyId`): `wabaId`, `phoneNumberId`, `appId`, `accessToken`,
`appSecret`, `twoStepPin` (cifrados), `displayPhoneNumber`, `verifiedName`, `situacao`
(`conectada` | `em_analise` | `restrita` | `credenciais_invalidas`) + `situacaoMotivo`, `qualidade`,
`limiteTier` + `limiteFonte` (`numero` | `numero_legado` | `conta`), `podeEnviar`,
`cloudApiRegistration` (`registered` | `already_registered` | `registered_externally`, `warning`),
`origem` (`manual`; `embedded_signup` reservado), `confirmacaoLeitura`, `digitando`, `verificadoEm`.

Rotas (`/api/{slug}/settings/whatsapp/...`, com a resolução da empresa → 404 genérica):

| Rota | Permissão | Efeito |
|---|---|---|
| `GET number` | `settings.whatsapp.view` | `{ number: WhatsAppNumberDto \| null }` (sem segredos) |
| `PUT number` | `settings.whatsapp.edit` | Cadastra/troca (`whatsAppNumberSchema`, o mesmo do formulário) |
| `DELETE number` | `settings.whatsapp.edit` | Remove; pendentes das campanhas agendadas/em envio/pausadas falham "não configurado" e a campanha conclui |
| `POST number/refresh` | `settings.whatsapp.view` | Relê número de exibição, situação, qualidade e limite na Meta |
| `PUT read-receipt` | `settings.whatsapp.edit` | `confirmacaoLeitura` (`nao_enviar` \| `ao_receber` \| `ao_abrir`) e `digitando` |

Salvar (`numbers/number-service.ts`) valida **tudo na Meta antes de gravar**; qualquer recusa → 422
com o campo e o motivo em pt-BR (503 quando a Meta não responde) e nada é gravado:

1. `debug_token` com o app token (`{appId}|{appSecret}`): token válido, do mesmo app, com
   `whatsapp_business_messaging` e `whatsapp_business_management` e acesso à WABA (`granular_scopes`);
2. nó do número (situação, qualidade, `health_status`, limite pelo campo atual → legado → WABA);
3. o número pertence à WABA (`/{waba}/phone_numbers`, paginado);
4. assinatura do app na WABA (`POST /{waba}/subscribed_apps`);
5. registro na Cloud API (`POST /{phone}/register` com PIN): pulado se o número já é `CLOUD_API` e não
   veio PIN (aviso se o PIN não é conhecido); PIN informado → registra e guarda; sem PIN → reaproveita
   o PIN conhecido (do próprio cadastro ou de outra empresa com o mesmo número) ou gera um; PIN gerado
   recusado (133005, verificação em duas etapas definida fora) → segue sem PIN com aviso
   (`registered_externally`). PIN aceito é copiado para os outros cadastros do mesmo número.

Regras: segredo vazio = mantém o atual (obrigatório no primeiro cadastro); trocar o App ID exige o App
Secret novo; trocar número ou WABA exige `confirmarTroca` (409 `NUMBER_SWAP_CONFIRMATION_REQUIRED`);
sem `INTEGRATIONS_ENCRYPTION_KEY` → 409 `ENCRYPTION_KEY_MISSING`. Auditoria `NumeroWhatsApp`
(CRIAR/ATUALIZAR/EXCLUIR) sem segredos; tempo real `whatsapp-number-updated` no canal da empresa.
Token recusado no envio (190) marca o número `credenciais_invalidas`.

Pelo assistente e pelo MCP (ZC-28) as mesmas rotas têm ferramentas: `configuracoes_whatsapp_numero` (leitura, segredos só
como `accessTokenConfigurado`/`appSecretConfigurado`), `configuracoes_whatsapp_numero_salvar` e `_remover` (destrutivas,
sempre com confirmação), `_atualizar` e `configuracoes_whatsapp_confirmacao_leitura_salvar`. Token, App Secret e PIN são
`segredos` da ferramenta: gravados, nunca devolvidos e trocados por "definido" no passo do chat e no resumo da confirmação.
A troca de número mantém a confirmação própria: sem `confirmarTroca` volta o 409 `NUMBER_SWAP_CONFIRMATION_REQUIRED`, e o
cartão de confirmação do assistente mostra "Trocar o número (os próximos envios sairão do novo número)".
Templates: `configuracoes_whatsapp_template_criar`/`_editar` (escrita; vão para análise da Meta, sem mídia de cabeçalho) e
`_excluir` (destrutiva).

## Templates (`whatsapp_templates`)

Cópia local por WABA, sincronizada da Meta (`GET /{waba}/message_templates`, a cada 10 min na
leitura ou em "Sincronizar com a Meta" — `?refresh=true`, exige `settings.whatsapp.templates`) e
pelos eventos de template do webhook. A sincronização só marca `DELETED` o que sumiu quando a leitura
foi **completa** (toda página com a lista e a última sem `paging.next`): resposta sem a lista falha
sem apagar nada; o limite de 50 páginas atualiza o que leu e não remove nenhum; template gravado depois
do início da leitura (criado/editado no meio) nunca é removido. `ownerCompanyId` = empresa que criou pelo CRM; decide
`ownedByCompany`/`lockReason` (`other_company` ou criado fora do CRM): só a dona edita ou exclui.
Templates que sumiram da Meta ficam `DELETED`. Rotas `/api/{slug}/settings/whatsapp/templates`
(GET; POST cria e envia para aprovação; `[templateId]` PUT/DELETE; `media/upload-url` + `media`
registram o exemplo do cabeçalho na Meta e devolvem o `mediaHandle`). Recusa da Meta → 422
`TEMPLATE_REJECTED` com `fieldErrors`. Tempo real `whatsapp-templates-updated` para todas as empresas
da WABA. Campanhas, propostas, cotações e o Atendimento usam só os **aprovados** de Marketing/Utilidade
(`listSendableCompanyTemplates`, `findApprovedCompanyTemplate`).

## Envio (`sendOutbound`)

1. Sem `companyId` ou sem número → `WHATSAPP_NOT_CONFIGURED`.
2. Idempotência por `(companyId, idempotencyKey)` em `whatsapp_send_attempts` (lease de 60 s,
   retenção 7 dias): chave concluída devolve o resultado guardado sem reenviar; outro conteúdo com a
   mesma chave → `IDEMPOTENCY_CONFLICT`; em andamento → `REQUEST_IN_PROGRESS` (repetível); lease
   vencido é retomado.
3. `payload-builder.ts` monta o corpo de `POST /{phone_number_id}/messages`: texto, template
   (parâmetros posicionais em ordem, cabeçalho de texto ou mídia, botões url/copy_code/quick_reply),
   mídia, `interactive_buttons` (1–3 botões; 4–10 vira lista; 11+ texto numerado), lista, CTA URL,
   pedido de localização, localização, contatos e reação; `replyToMessageId` → `context`.
4. Mídia com link `http` (ex.: MinIO local) é enviada antes à Meta (`/{phone}/media`, até 100 MB) e
   vai por `{ id }`; `https` vai por `link`.
5. **Resultado incerto**: tempo limite ou conexão cortada no meio do `POST /messages` (a Meta pode ter
   aceitado) → `SEND_OUTCOME_UNKNOWN`, **não repetível** e definitivo para a chave (a mesma chave nunca
   reenvia; reenviar no atendimento usa chave nova, e a mensagem pede para conferir antes). Conexão
   recusada/DNS (nada saiu) continua `META_UNAVAILABLE` repetível. Se a Meta aceitou e a gravação do
   resultado falhar, `sendOutbound` devolve `sent` mesmo assim (nunca abre reenvio duplicado).
6. Erro da Meta → `failure-classifier.ts` (tabela de códigos do orquestrador antigo: janela de 24 h,
   destinatário, vazão, conta restrita, pagamento, mídia, template, 190 credencial, 5xx/rede
   repetível); `errorMessage` traz o motivo pt-BR e "(Meta N)".

Confirmação de leitura (`meta/read-receipt.ts`): `ao_receber` marca como lida na chegada;
`ao_abrir` quando alguém abre a conversa; `digitando` envia o indicador junto da confirmação.

## Webhook público `/api/webhooks/meta`

Rota pública (`PUBLIC_ROUTE_PATTERNS` + OpenAPI). `GET` = handshake (`hub.mode=subscribe` e
`hub.verify_token` igual ao da integração → devolve `hub.challenge` em texto; senão 403). `POST`:

- lê o corpo bruto e escolhe os App Secrets candidatos por origem (`webhook-origins.ts`:
  `entry[].id` = WABA e `metadata.phone_number_id`) no índice em memória (`app-secret-index.ts`, TTL
  30 s, invalidado ao salvar/remover número); entry sem número conhecido usa o App Secret do Zaturno;
- `X-Hub-Signature-256` precisa bater com um segredo de **cada** origem (corpo misto não se autentica
  com o segredo de um só número) → senão 401. A recusa não toca na situação do último evento: só
  `lastInvalidSignatureAt` e `invalidSignatureCount` (no máximo uma gravação por minuto por processo:
  as recusas da janela se acumulam e são gravadas juntas no fim dela, com a data da última; instância
  reciclada antes disso perde o acumulado, por isso o cartão mostra a contagem como aproximada);
- responde 200 logo e processa depois da resposta (`runAfterResponse`): mensagens recebidas, status
  de entrega, eventos de template e de conta. Número não cadastrado em nenhuma empresa: 200 e
  descarte (log de debug). Nunca devolve erro à Meta por evento desconhecido.

Recebimento (`inbound/**`): o normalizador converte cada mensagem (texto, mídia, botão/lista
respondida, localização, contatos, reação) e o roteamento entrega a **todas** as empresas com aquele
`phone_number_id`, criando contato/conversa como o Atendimento faz. Cada empresa é isolada: a falha
numa vai ao log e ao debug com a empresa e não impede a entrega às outras (a situação do evento fica
`erro`); falha em todas lança para o webhook registrar. Mídia recebida: modo `storage`
baixa (`media-download.ts`, Bearer do número) e grava em `companies/{companyId}/conversations/...`;
modo `reference` guarda o id e baixa ao abrir; mídia com mais de 30 dias fica `expirada`.

Status (`status/message-status-service.ts`): `sent` → `delivered` → `read` só avançam; `failed` vale
de enviada/entregue e grava o motivo classificado. Atualiza a mensagem, o destinatário da campanha
(por `providerMessageId`, índice parcial em `campaign_recipients`) e a entrega de propostas e cotações
(`applyProposalDeliveryStatus`, `applyQuoteDeliveryStatus`). Eventos de conta (qualidade, limite,
restrição) atualizam o cadastro do número de todas as empresas com ele (`account-events.ts`).

## Testes

`__tests__/features/whatsapp/**` (builder, classificador, assinatura, índice de segredos,
idempotência, validação da conta, cadastro do número, parser do webhook, eventos de conta, envio e
resultado incerto, normalizador, roteamento, entrega isolada por empresa, confirmação de leitura ao
abrir, status, codec e serviço de templates — dono, bloqueios, sincronização completa/incompleta —,
teste de conexão), `__tests__/app/api/{webhooks-meta,settings-whatsapp-number,settings-whatsapp-templates}.test.ts`,
`__tests__/features/integrations/meta-webhook-{status,card}.test.ts(x)` e
`__tests__/features/whatsapp/outbound.test.ts`. O motor de disparo tem também um teste contra MongoDB
real (`__tests__/features/campaigns/dispatch/dispatch-mongo.integration.test.ts`), que só roda com
`MONGODB_TEST_URI` (banco descartável, apagado ao final; pulado no CI).
