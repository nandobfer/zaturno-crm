# WhatsApp (canal próprio na Meta — WhatsApp Cloud API — e WhatsApp Web pela Evolution API)

O Zaturno fala direto com a Meta (WhatsApp Cloud API, Graph API por `fetch`, sem SDK). Substitui o
orquestrador externo (assistente Sipal). Desde a ZC-47, a empresa também conecta celulares pelo **WhatsApp Web**
(instâncias da Evolution API), por trás do mesmo `sendOutbound` — seção "WhatsApp Web". Código em `src/features/whatsapp/**`; o motor de disparo
das campanhas está em `campaigns.md`, "Disparo".

## Princípios

- **Ponto único de envio**: `sendOutbound` (`src/features/whatsapp/outbound.ts`) com o contrato
  `OutboundInstruction` / `OutboundSendInput` / `OutboundSendResult`. O adaptador da Meta fica por
  trás (`meta/send.ts`); nenhuma função de negócio escolhe canal. O canal em uso é decidido pela
  integração **Meta** (Administração › Integrações), nunca por variável de ambiente.
- **Vários números por empresa (ZC-37)**: cada empresa cadastra um ou mais números (Configurações ›
  WhatsApp › Números da empresa), cada um com o interruptor **Ativo** (vários ativos ao mesmo tempo).
  **Não existe número padrão**: o número de cada envio é o da conversa, o da campanha (etapa WhatsApp)
  ou o configurado no envio sem conversa (resumo matinal, lembrete de visita, propostas e cotações).
  Todos os números ativos recebem. A integração global guarda só o que vale para todas (versão da
  Graph, modo da mídia recebida, token de verificação do webhook, App do Zaturno). O mesmo número
  pode estar em várias empresas: cada uma tem o próprio cadastro e **todas** recebem as mensagens dele.
- **Número desativado** não envia (`WHATSAPP_NUMBER_INACTIVE`, "O número de WhatsApp escolhido está
  desativado.", não repetível) nem recebe (mensagem descartada com 200); os status de mensagens já
  enviadas continuam valendo. O teto de números **ativos** é a feature `numeros_whatsapp` do plano
  (cadastrar ou ativar acima dele → 409 `PLAN_LIMIT_REACHED`).
- **Sem número ativo**: todo envio devolve `failed` com `WHATSAPP_NOT_CONFIGURED` ("O WhatsApp não está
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
| `zaturnoAppId` | texto | — | "App ID do Zaturno": `FB.init` do Cadastro incorporado e `client_id` da troca do code |
| `sdkVersion` | lista (`v27.0` … `v23.0`, `META_SDK_VERSION_OPTIONS`) | `v27.0` | "Versão do SDK do JavaScript" do `FB.init` (separada de `graphApiVersion`) |
| `embeddedSignupConfigId` | texto (dígitos) | `1471217707689297` | "Config ID do Cadastro incorporado": `config_id` do `FB.login` (configuração do Login do Facebook para Empresas) |
| `webhookVerifyToken` (segredo) | — | obrigatório | `hub.verify_token` do handshake do webhook |
| `zaturnoAppSecret` (segredo) | — | — | `client_secret` da troca do code do Cadastro incorporado; valida a assinatura de eventos que não citam número cadastrado |
| `leadAdsConfigId`, `leadAdsVerifyToken` (segredo) | — | — | Formulários da Meta (`marketing-lead-ads.md`); não afetam o WhatsApp |

O Cadastro incorporado fica disponível com App ID (só dígitos), App Secret e Config ID preenchidos
(`embedded-signup/config.ts`); só App ID, Config ID e versão do SDK saem para o navegador.

Cartão **Webhook** na tela da integração (`components/meta/MetaWebhookCard`,
`GET /api/integrations/meta/webhook`, `integrations.meta.view`): endereço para cadastrar na Meta,
somente leitura e com Copiar, derivado da URL base do app (`NEXT_PUBLIC_APP_URL` → domínio de produção
da Vercel → origem pública da requisição) + `/api/webhooks/meta`; data e resultado do último evento
autêntico, último processado e o total aproximado de recusas por assinatura inválida (relido a cada 30 s).

Teste de conexão (`meta/tester.ts`): exige o token de verificação; mostra quantas empresas têm número
e o último evento; com App do Zaturno preenchido, valida o app na Graph (`GET /{appId}` com app token) e diz se o
Cadastro incorporado está disponível (Config ID e versão do SDK) ou o que falta.

## Números da empresa (`whatsapp_numbers`)

Modelo `WhatsAppNumber` (único por `{ companyId, phoneNumberId }`; índice `{ companyId, ativo }`):
`ativo` (padrão `true`), `rotulo` ("Rótulo (opcional)", até 120), `wabaId`, `phoneNumberId`, `appId`, `accessToken`,
`appSecret`, `twoStepPin` (cifrados), `displayPhoneNumber`, `verifiedName`, `situacao`
(`conectada` | `em_analise` | `restrita` | `credenciais_invalidas`) + `situacaoMotivo`, `qualidade`,
`limiteTier` + `limiteFonte` (`numero` | `numero_legado` | `conta`), `podeEnviar`,
`cloudApiRegistration` (`registered` | `already_registered` | `registered_externally`, `warning`),
`origem` (`manual` | `embedded_signup`, rótulos "Manual" e "Cadastro incorporado"; alterar um número mantém a origem),
`coexistencia` (só no Cadastro incorporado com o app WhatsApp Business: `conectadoEm`, `contatos` e `historico` com
`situacao` `solicitada` | `recebendo` | `concluida` | `falhou` | `recusada`, `motivo`, `progresso`; o `requestId` da Meta
nunca vai para o DTO), `confirmacaoLeitura`, `digitando`, `verificadoEm`.

Rotas (`/api/{slug}/settings/whatsapp/...`, com a resolução da empresa → 404 genérica):

| Rota | Permissão | Efeito |
|---|---|---|
| `GET numbers` | `settings.whatsapp.view` | `{ numbers: WhatsAppNumberDto[] }`: ativos primeiro, sem segredos |
| `POST numbers` | `settings.whatsapp.edit` | Cadastra (`whatsAppNumberSchema`, o mesmo do formulário); mesmo Phone ID já na empresa → 409 `NUMBER_ALREADY_REGISTERED` "Este número já está cadastrado na empresa." |
| `PUT numbers/[numberId]` | `settings.whatsapp.edit` | Credenciais, PIN e rótulo; WABA e Phone ID travados (outro número = cadastro novo) |
| `DELETE numbers/[numberId]` | `settings.whatsapp.edit` | Remove; pendentes das campanhas DESTE número falham "número removido" e elas concluem; conversas dele ficam com o selo "Número removido" e sem resposta |
| `PUT numbers/[numberId]/active` | `settings.whatsapp.select` | `{ ativo }`; desativar falha os pendentes das campanhas do número ("número desativado"); reativar não ressuscita nada |
| `POST numbers/[numberId]/refresh` | `settings.whatsapp.view` | Relê número de exibição, situação, qualidade e limite na Meta |
| `PUT numbers/[numberId]/read-receipt` | `settings.whatsapp.edit` | Por número: `confirmacaoLeitura` (`nao_enviar` \| `ao_receber` \| `ao_abrir`) e `digitando` |
| `GET numbers/embedded-signup` | `settings.whatsapp.edit` | Cadastro incorporado: `{ config: { disponivel, appId, configId, sdkVersion, motivo }, link, orientacao }` (nunca o App Secret; `link` = `/{empresa}/configuracoes/whatsapp/meta?conectar=meta`) |
| `POST numbers/embedded-signup` | `settings.whatsapp.edit` | Conclui o Cadastro incorporado (`embeddedSignupSchema`: `code`, `wabaId`, `phoneNumberId`, `evento` `FINISH` \| `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`, `rotulo`) → 201 `{ number }` |
| `POST numbers/embedded-signup/[sessaoId]/pin` | `settings.whatsapp.edit` | Conclui a conexão pendente com o PIN de duas etapas (`embeddedSignupPinSchema`, 6 dígitos) → 201 |
| `DELETE numbers/embedded-signup/[sessaoId]` | `settings.whatsapp.edit` | Desiste da conexão pendente (apaga o token guardado) |
| `POST numbers/embedded-signup/events` | `settings.whatsapp.edit` | `CANCEL`/`ERROR` do fluxo da Meta (`currentStep`, `errorId`, `sessionId`): só log Pino com a empresa, sem banco nem auditoria |
| `POST numbers/[numberId]/coexistence-sync` | `settings.whatsapp.edit` | Pede de novo os contatos e o histórico do app (coexistência); fora das 24 h → 409 `COEXISTENCE_SYNC_EXPIRED` "A Meta só permite sincronizar nas 24 horas seguintes à conexão."; número sem coexistência → 409 `NOT_COEXISTENCE` |
| `GET /api/{slug}/whatsapp-numbers[?todos=true]` | logado na empresa | Resumo dos números (`WhatsAppNumberOptionDto`, sem credenciais) para os seletores de número e o filtro do Atendimento |

Número de outra empresa → 404 "Número não encontrado". Título do número (`numberTitle`, `numbers/title.ts`):
rótulo → nome verificado → número de exibição → Phone ID. Cadastrar o PRIMEIRO número liga a ele o que estava sem
número (`link-number.ts`: conversas, campanhas e configurações de envio).

Tela (`settings/components/whatsapp/**`): card "WhatsApp da empresa" ("N números ativos"), sub-abas `numeros`
("Números da empresa"; o caminho antigo `/whatsapp/numero` cai nela) e `templates` (seletor "Número" com `?numero=`,
padrão o primeiro ativo). `CompanyNumbersTab`: lista animada com selo de situação, interruptor **Ativo** (otimista,
desativar pede "Desativar o número?"), "Ver detalhes" (modal `NumberDetailsDialog` com abas Informações — dados,
origem, coexistência (situação dos contatos e do histórico do app e "Sincronizar de novo" nas 24 h) e confirmação de
leitura — e Templates do número, filtros só no estado do modal), "Alterar" e "Remover". No cabeçalho, "Cadastrar
manualmente" (variante secundária, formulário abaixo) e "Conectar com a Meta" (Cadastro incorporado, seção abaixo). Sem `select`:
"Você pode ver, mas não ativar ou desativar os números da empresa."; sem `edit`: "...não cadastrar nem alterar os
números da empresa.".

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

Regras: segredo vazio = mantém o atual (obrigatório no cadastro); trocar o App ID exige o App
Secret novo; sem `INTEGRATIONS_ENCRYPTION_KEY` → 409 `ENCRYPTION_KEY_MISSING`. Auditoria `NumeroWhatsApp`
(CRIAR/ATUALIZAR/EXCLUIR; ativar/desativar = ATUALIZAR com `ativo` antes/depois) sem segredos; tempo real
`whatsapp-number-updated` (`{ numberId, acao }`) no canal da empresa e das filiais — o Atendimento, os seletores de
número e o limite do canal se refazem.
Token recusado no envio (190) marca o número `credenciais_invalidas`.

### Cadastro incorporado (Embedded Signup da Meta, ZC-81)

A empresa conecta o próprio número pelo fluxo da Meta, sem copiar WABA ID, Phone ID nem token.

**Navegador** (`settings/components/whatsapp/embedded-signup/**`): o botão "Conectar com a Meta" (`MetaConnectButton`,
composição sobre o `Button` do CRM — `size="sm"` no cabeçalho, igual a "Cadastrar manualmente", e tamanho padrão no
diálogo —, fundo no azul da Meta `#0064E0` (hover `#0058C4`), texto branco e o símbolo da Meta (`MetaLogo`) antes do
texto; desabilitado mantém o ponteiro para o `title` aparecer; alvo de guia
`whatsapp.numeros.conectar_meta`) só aparece com `settings.whatsapp.edit` e fica desabilitado, com o motivo, até o SDK
carregar ou sem a integração configurada ("O Cadastro incorporado ainda não foi configurado pelo administrador do
Zaturno."). `useFacebookSdk` injeta uma vez a tag `facebook-jssdk` (`https://connect.facebook.net/en_US/sdk.js`,
assíncrona) só nesta tela e faz `FB.init({ appId, autoLogAppEvents: true, xfbml: true, version })` com os valores da
integração. O clique chama `FB.login` no próprio gesto (`config_id`, `response_type: "code"`,
`override_default_response_type: true` e o `extras` literal v4 da Meta, `EMBEDDED_SIGNUP_EXTRAS`, com
`featureType: "whatsapp_business_app_onboarding"` e `sessionInfoVersion: "3"`) e abre o diálogo. Na v4 a coexistência
com o app WhatsApp Business só vale quando pedida pelo `featureType` (ZC-86); com ele a Meta decide pelo número
digitado no início: número do app → coexistência (`FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`), número novo → fluxo
padrão (`FINISH`, registro + PIN). Um botão só, sem escolha extra.
`parseEmbeddedSignupMessage` só aceita `https://www.facebook.com` e `https://web.facebook.com` com
`type: "WA_EMBEDDED_SIGNUP"`; o callback espera a mensagem até 5 s (a Meta não garante a ordem) e:

- `FINISH` / `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` com os ids → envia `code` + ids ao servidor;
- `FINISH_ONLY_WABA` (ou conclusão sem número) → não chama o servidor: "A conta do WhatsApp Business foi criada, mas
  nenhum número foi adicionado. Adicione um número no fluxo e conecte de novo." com "Tentar de novo";
- sem code → espera a mensagem da Meta por 1,5 s e **toda** tentativa é registrada em `embedded-signup/events` (só
  log estruturado, com a empresa): `evento` (`CANCEL`, `ERROR`, `SEM_EVENTO` sem mensagem da Meta ou
  `CONCLUIDO_SEM_CODE` quando a Meta conclui mas o callback volta sem code), `currentStep`, `errorId`, `errorMessage`,
  `sessionId`, `coexistenciaPedida`, `tardio` e `ocorridoEm` — o schema é estrito: code, token ou PIN no corpo → 400,
  sem log. O `errorMessage` passa pela máscara de segredos (`src/features/whatsapp/embedded-signup/diagnostic.ts`:
  `token=`/`code:`/`PIN 123456`, campos entre aspas como `"pin":"135790"`/`"access_token": …`/`"twoStepPin"`, `Bearer`,
  token `EAA…`, sequências opacas longas e seis dígitos soltos — códigos `#131000` ficam — viram `[removido]`) na tela e de novo
  na rota, e todo campo comprido é cortado no limite (etapa e id do erro 120, mensagem 500, sessão 200) em vez de
  recusado, para não perder o registro. A conclusão só com WABA (`FINISH_ONLY_WABA`) sem code também é registrada
  (`CONCLUIDO_SEM_CODE`) antes do aviso de conta sem número. O aviso, com "Tentar de novo":
  - `CANCEL` com etapa e mensagem → "O cadastro foi interrompido na etapa "{etapa}": {mensagem}. Tente de novo."; só
    mensagem → "O cadastro foi interrompido: {mensagem}. Tente de novo."; só etapa → "Você saiu do cadastro da Meta na
    etapa "{etapa}". Nada foi conectado."; `ERROR` → "A Meta informou um erro no cadastro: …";
  - sem mensagem da Meta (não culpa a pessoa) → "A janela da Meta foi encerrada sem concluir e a Meta não informou o
    motivo. Nada foi conectado.";
  - concluído sem code → "A Meta concluiu o cadastro, mas não devolveu a autorização. Nada foi conectado. Tente de
    novo.";
  - com `session_id` da Meta, a linha "ID da sessão na Meta (para o suporte): {id}" (selecionável) abaixo do aviso.

  Sem mensagem na espera curta, a primeira `CANCEL`/`ERROR` que chegar depois, na mesma tentativa, ainda é registrada
  (`tardio: true`) e troca o aviso (uma vez); depois de "Cancelar", fechar o diálogo ou "Tentar de novo", é descartada.
  Cada tentativa guarda a janela da Meta aberta pelo SDK (o `window.open` chamado dentro do `FB.login`); ao começar
  outra tentativa ou cancelar, ela vira janela encerrada e as mensagens dela (ou de quadros dentro dela) são ignoradas —
  não alimentam o aviso nem o registro da tentativa seguinte. Com a janela da tentativa conhecida, só vale a mensagem
  dela. Sem ela, origem desconhecida só vale enquanto nenhuma tentativa anterior (nesta página) terminou sem janela
  identificada. Se terminou, o vínculo se perdeu: "Tentar de novo" (ou o botão do cabeçalho) não reabre a Meta e o
  diálogo mostra "Não foi possível identificar a janela da Meta da tentativa anterior, e uma resposta atrasada dela
  poderia ser confundida com a próxima. Abra a conexão numa nova aba para conectar de novo com segurança." com "Abrir
  numa nova aba": a tela abre com `?conectar=meta` numa aba nova (`opener` anulado), um contexto de navegação que a
  janela antiga não alcança (ela só conhece a aba que a abriu), e a aba atual mostra "A conexão continua na nova aba.
  Conclua por lá; esta aba não recebe mais respostas da Meta." e não reabre a Meta. Aba bloqueada → "O navegador
  bloqueou a nova aba. Libere as janelas pop-up deste site e tente de novo.". Na prévia, conferir que o SDK abre a
  janela pelo `window.open` (o caminho normal, sem aba nova).

O diálogo (`EmbeddedSignupDialog`, troca de estado com `AnimatePresence mode="wait"`) mostra as etapas, o resultado
(número de exibição, nome verificado, situação, qualidade, limite e, na coexistência, as sincronizações) com "Ver
números", ou a etapa que falhou (`details.etapa`) com a mensagem do servidor e "Tentar de novo". `?conectar=meta` (link
da ferramenta do assistente) abre o diálogo e sai da URL; o `FB.login` continua exigindo o clique. Sem integração,
sem SDK ou sem a configuração, o motivo aparece também dentro do diálogo. Esperando a janela da Meta (popup bloqueado
ou sem resposta), o diálogo fecha e tem "Cancelar"; cada tentativa tem número próprio e o callback que chegar depois de
cancelar ou fechar é descartado; `FB.login` que lança vira "Não foi possível abrir a janela da Meta. Libere as janelas
pop-up deste site e tente de novo.". Só a conexão no servidor prende o diálogo.

**Servidor** (`src/features/whatsapp/embedded-signup/connect-service.ts`), sem passo manual:

0. pré-checagens só no banco, antes de gastar o code (vale ~30 s): `settings.whatsapp.edit`, integração disponível
   (409 `EMBEDDED_SIGNUP_UNAVAILABLE`), `INTEGRATIONS_ENCRYPTION_KEY` (409 `ENCRYPTION_KEY_MISSING`), número já na empresa
   (409 `NUMBER_ALREADY_REGISTERED`) e teto `numeros_whatsapp` (409 `PLAN_LIMIT_REACHED`);
1. `troca_codigo` — "Autorização da Meta": `GET oauth/access_token` com `client_id`/`client_secret` do App do
   Zaturno e o `code` (`exchange-code.ts`; code vencido → "O código da Meta expirou ou já foi usado. Conecte de novo.");
2. `validacao_token` — "Validação do acesso": `debug_token` (mesmo app, escopos, acesso à WABA);
3. `leitura_numero` — "Leitura do número": nó do número e número dentro da WABA;
4. `inscricao_webhook` — "Recebimento de mensagens": `POST /{waba}/subscribed_apps` com o token de negócio;
5. `registro` — "Registro na API de Nuvem": `ensureCloudApiRegistered` (o mesmo do manual) com o PIN conhecido do
   número ou um gerado. PIN gerado recusado (verificação em duas etapas definida fora) **não** grava o número com aviso:
   abre uma conexão pendente e responde 409 `TWO_STEP_PIN_REQUIRED` com `details: { etapa: "registro", sessaoId }`;
   a tela pede "Este número já tem verificação em duas etapas. Informe o PIN de 6 dígitos para concluir a conexão."
   Na coexistência, o `/register` é pulado (desconectaria o app): `already_registered` sem aviso e sem PIN;
6. `cadastro` — "Cadastro na empresa": `persistValidatedNumber`, a mesma gravação do manual (vaga do plano em
   transação, primeiro número liga conversas/campanhas/configurações, auditoria `CRIAR` com `origem` e `coexistencia`,
   tempo real), com `origem: "embedded_signup"`, token de negócio e uma cópia do App ID/App Secret do Zaturno cifrados.

Qualquer recusa nas etapas 1–6 → 422 (503 se a Meta não responde) com a mensagem começando pela etapa e
`details.etapa`; nada é gravado (a inscrição na WABA que tenha ficado não causa dano). O code, o token e o PIN nunca
vão para resposta, log, debug nem auditoria.

**Conexão pendente (PIN)**: `whatsapp_embedded_signup_sessions` (`companyId` indexado, `userId`, ids, `evento`,
`rotulo`, `appId`, token cifrado, `tentativas`, `expiraEm` com TTL de 30 min). `submitEmbeddedSignupPin`
(`pin-service.ts`) aceita só a sessão da empresa **e** da pessoa (senão 404 "Conexão não encontrada. Conecte o número
de novo."), vencida → 410 `EMBEDDED_SIGNUP_EXPIRED` "A conexão com a Meta expirou. Conecte de novo."; repete
duplicidade e teto do plano, relê o número e registra com o PIN informado. PIN errado → 422 no campo `twoStepPin` (a
sessão continua e conta a tentativa); aceito → grava (PIN guardado e copiado para os outros cadastros do número) e
apaga a sessão.

**Coexistência** (`FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`, o número continua no app WhatsApp Business): depois de
gravar, `coexistence-sync.ts` pede à Meta `POST /{phone}/smb_app_data` com `sync_type: "smb_app_state_sync"`
(contatos) e depois `"history"`, e grava `coexistencia.contatos`/`historico` como `solicitada` (ou `falhou` com o
motivo). Falha no pedido não desfaz a conexão (o número já envia e recebe); "Sincronizar de novo" (rota
`coexistence-sync`, só com `settings.whatsapp.edit`; sem ela o cartão mostra "Você pode ver, mas não pedir a
sincronização do app WhatsApp Business.") vale nas 24 h seguintes à conexão (regra da Meta, `COEXISTENCE_SYNC_WINDOW_MS`). Os dados chegam
pelo webhook (seção "Webhook público", campos `history` e `smb_app_state_sync`).

**Pré-requisitos no painel da Meta** (App do Zaturno):

- o domínio do Zaturno em "Domínios permitidos para o SDK do JavaScript" e nas configurações de OAuth do Login do
  Facebook para Empresas (URIs de redirecionamento válidas); o SDK exige HTTPS, então o fluxo só é validado em prévia
  ou produção;
- a configuração do Login do Facebook para Empresas (o Config ID) do tipo Cadastro incorporado do WhatsApp, com
  `whatsapp_business_management` e `whatsapp_business_messaging`;
- o webhook do app em `/api/webhooks/meta` com o token de verificação da integração e os campos `messages`,
  `account_update`, `history`, `smb_app_state_sync` e `smb_message_echoes` assinados;
- coexistência: o App do Zaturno como Tech Provider (ou Solution Partner) e, no celular, o app WhatsApp Business na
  versão 2.24.17 ou superior. O `featureType` vai no código (nada a ligar no painel); no validador do Cadastro
  incorporado da Meta, "WhatsApp Business app onboarding" aparece **Ativado** com essa configuração. Ao validar com
  um número do app, interrompa se a Meta pedir exclusão da conta ou uma migração que desative o celular;
- trocar o App Secret do Zaturno na integração exige reconectar os números do Cadastro incorporado: eles guardam uma
  cópia cifrada, usada no `debug_token` e na assinatura do webhook (`app-secret-index.ts`); até lá, os eventos deles
  recebem 401.

Pelo assistente e pelo MCP as mesmas rotas têm ferramentas: `configuracoes_whatsapp_numeros` (leitura, segredos só
como `accessTokenConfigurado`/`appSecretConfigurado`), `configuracoes_whatsapp_numero_cadastrar`, `_alterar`, `_remover`
e `_ativar` (destrutivas, sempre com confirmação; `_ativar` exige `settings.whatsapp.select`), `_atualizar` e
`configuracoes_whatsapp_confirmacao_leitura_salvar` (com `numeroId`). Token, App Secret e PIN são `segredos` da
ferramenta: gravados, nunca devolvidos e trocados por "definido" no passo do chat e no resumo da confirmação.
Cadastro incorporado (ZC-81): `configuracoes_whatsapp_numero_conectar_meta` (leitura, `settings.whatsapp.edit`; devolve a
disponibilidade, a orientação e o link da tela que abre o fluxo — a conexão só se conclui no navegador, com o
consentimento na Meta) e `configuracoes_whatsapp_numero_sincronizar_coexistencia` (escrita, `numeroId`; só pede à Meta
os contatos e o histórico do app nas 24 h). Nenhuma ferramenta recebe code, token ou PIN do Cadastro incorporado.
Templates: `configuracoes_whatsapp_template_criar`/`_editar` (escrita; vão para análise da Meta, sem mídia de cabeçalho) e
`_excluir` (destrutiva), todas com `numeroId` opcional (vazio = o único ativo).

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
(`listSendableCompanyTemplates`, `findApprovedCompanyTemplate`) **da WABA do número do envio** (ZC-37): as rotas de
templates aceitam `?numero=` (ou `?conversa=` no compositor); sem número informado vale o único ativo e, com mais de um
ativo, 422 `WHATSAPP_NUMBER_REQUIRED`.

## Envio (`sendOutbound`)

1. `OutboundSendInput.whatsappNumberId` é obrigatório (ZC-37). Sem `companyId`, número inexistente ou de
   outra empresa → `WHATSAPP_NOT_CONFIGURED`; número desativado → `WHATSAPP_NUMBER_INACTIVE`. A cota de
   24 h dos templates continua por WABA.
2. Idempotência por `(companyId, idempotencyKey)` em `whatsapp_send_attempts` (lease de 60 s,
   retenção 7 dias): chave concluída devolve o resultado guardado sem reenviar; outro conteúdo **ou outro
   número** com a mesma chave → `IDEMPOTENCY_CONFLICT`; em andamento → `REQUEST_IN_PROGRESS` (repetível); lease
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
  descarte (log de debug). Número **desativado**: a mensagem recebida é descartada (200, log de
  debug); os status continuam. Nunca devolve erro à Meta por evento desconhecido.

Recebimento (`inbound/**`): o normalizador converte cada mensagem (texto, mídia, botão/lista
respondida, localização, contatos, reação) e o roteamento entrega a **todas** as empresas com aquele
`phone_number_id`, criando contato e a conversa **daquele número** (uma por contato + número, ZC-37) como o
Atendimento faz; a resposta de opt-out sai pelo número que recebeu. Cada empresa é isolada: a falha
numa vai ao log e ao debug com a empresa e não impede a entrega às outras (a situação do evento fica
`erro`); falha em todas lança para o webhook registrar. Mídia recebida: modo `storage`
baixa (`media-download.ts`, Bearer do número) e grava em `companies/{companyId}/conversations/...`;
modo `reference` guarda o id e baixa ao abrir; mídia com mais de 30 dias fica `expirada`.

Eco de coexistência (ZC-51, `inbound/phone-echo-service.ts`): o campo `smb_message_echoes` (mensagem enviada pelo
app WhatsApp Business num número em coexistência; o cliente vem em `to`) entra na conversa de **cada** empresa ativa
com o número ativo como `saida`, `autor: "usuario"`, `userId: null`, `enviadaPeloCelular: true` ("Enviada pelo
celular", como no WhatsApp Web), idempotente por `canalMessageId`. Não abre a janela de 24 h, não cria lead, não
aciona o agente. A mídia não é baixada na chegada: ao abrir, `resolveMessageMediaUrl` a obtém do canal com o token do
número, como a recebida (vale para toda mensagem `enviadaPeloCelular`, Meta ou WhatsApp Web; mídia enviada pelo CRM
nunca é buscada no canal). Conta como resposta humana (`onPhoneReply` sem regra de instância: o
agente só para com "Parar de responder quando uma pessoa responder" ligado — `sales-agent.md`). Reação ecoada é
ignorada. O campo precisa estar assinado no webhook do app da Meta (assinatura do app, não
da WABA). **Limitação:** sem coexistência (ou sem o campo assinado) a resposta pelo celular num número da Meta não é
observável — o switch do agente age só nos envios do Atendimento. A situação do último evento conta os ecos ("N pelo
celular").

Contatos e histórico do app na coexistência (ZC-81, `inbound/coexistence-sync-service.ts`), pedidos na conexão pelo
Cadastro incorporado e entregues a cada empresa ativa com o número ativo:

- `smb_app_state_sync` (`state_sync[]` do tipo `contact`): cria o contato que não existe (`createUnidentified`, sem lead
  nem conversa) e só preenche o nome do app no contato do CRM que ainda está sem nome (`+<celular>`); `remove` é
  ignorado (contato do CRM não é apagado). Marca `coexistencia.contatos` como `concluida`;
- `history` (`history[].threads[].messages[]`, com `metadata.phase`/`progress`): cada mensagem entra na conversa do
  contato **naquele número** — do cliente como `entrada`, do próprio número como `saida` "Enviada pelo celular" — com as
  regras do histórico do WhatsApp Web: idempotente por `canalMessageId`, sem lead, sem agente, sem janela de 24 h, sem
  não lidas e sem notificação; mídia só por referência (baixada ao abrir); a prévia só avança com a mensagem mais nova;
  um `publishConversationUpdated` por conversa do lote. A direção compara o `from` com o cliente da conversa pela mesma
  canonização do canal (9º dígito). O progresso vira `recebendo (N%)` e 100% `concluida`, de forma monótona (guarda no
  próprio `updateOne`, `historyGuard`): lote atrasado não volta estado final nem diminui o percentual, e erro não desfaz
  `concluida`; só um pedido novo ("Sincronizar de novo") reinicia; o erro
  2593109 (compartilhamento recusado no celular) vira `recusada`, outro erro `falhou`. A situação do último evento conta
  "N do histórico" e "N contato(s) do app".

Status (`status/message-status-service.ts`): `sent` → `delivered` → `read` só avançam; `failed` vale
de enviada/entregue e grava o motivo classificado. Atualiza a mensagem, o destinatário da campanha
(por `providerMessageId`, índice parcial em `campaign_recipients`) e a entrega de propostas e cotações
(`applyProposalDeliveryStatus`, `applyQuoteDeliveryStatus`). O primeiro status com `pricing`
(`billable`, `category`, `type`) grava `CampaignRecipient.cobranca = { categoria, cobravel, tipo }`, base do custo real
(`campaigns.md`, "Custo real"). `meta/pricing-analytics.ts` lê o `pricing_analytics` da WABA (diário, por
 número e categoria; filtro `phone_numbers` pelo número de exibição em dígitos; sem `cost` = custo indisponível e aviso "A Meta não
informa o custo desta conta (crédito de parceiro)."; mais de 12 meses → "A Meta só informa custos dos últimos
12 meses."). Eventos de conta (qualidade, limite,
restrição) atualizam o cadastro do número de todas as empresas com ele (`account-events.ts`).

Cadastro e reativação serializam a conferência final do limite do plano e a gravação em uma transação MongoDB, usando um documento por empresa em `whatsapp_number_plan_locks`. Uma transação interrompida não consome vaga nem deixa trava permanente. A próxima operação válida pode prosseguir; se a última vaga já foi usada, recebe 409 `PLAN_LIMIT_REACHED`. Essas operações exigem MongoDB em replica set ou cluster fragmentado, inclusive no ambiente local. A migração só remove os índices antigos depois de garantir os novos e impede a inicialização em caso de falha, permitindo nova tentativa.

### Atualizar uma instalação Docker com MongoDB standalone

O MongoDB é externo ao Compose. Antes de subir esta versão, agende uma janela de manutenção, faça backup verificável e pare os clientes que escrevem no banco. Converta o `mongod` existente seguindo o [procedimento oficial de conversão para replica set](https://www.mongodb.com/docs/manual/tutorial/convert-standalone-to-replica-set/): mantenha o volume de dados, configure `replication.replSetName`, preserve a autenticação (configure a autenticação interna do replica set onde aplicável) e reinicie o `mongod`. Inicialize com `rs.initiate(...)`, usando um hostname que o próprio MongoDB e os contêineres do Zaturno consigam resolver. Aguarde o primário e atualize `MONGODB_URI` com o nome do replica set, preservando banco, credenciais e opções de autenticação/TLS. Verifique os dados antes de liberar as escritas.

Antes de substituir o contêiner atual, execute `node scripts/check-mongo-topology.mjs` a partir da rede da aplicação, com a URI operacional no ambiente. O Dockerfile e o Compose de desenvolvimento repetem essa verificação antes de iniciar o servidor. Se ela falhar, não implante a versão: corrija a topologia ou a conexão e repita o check. A verificação não modifica o banco nem imprime a URI.

## Custos do WhatsApp (ZC-45, issue #94)

Decisões do dono (planejamento):

| # | Requisito |
|---|---|
| R1 | Ao atingir um limite: **Só avisar** (padrão), **Pausar campanhas**, **Bloquear templates** (campanhas, envios automáticos e início de conversa por template; respostas de texto na janela continuam) ou **Bloquear todos os envios** (tudo, exceto reações). |
| R2 | A escolha é **por limite** (empresa e cada número), no diálogo "Definir limite mensal". |
| R3 | O limite do **plano** (`gasto_whatsapp_mes`) sempre aplica "Bloquear todos os envios" (`PLAN_LIMIT_REACHED`). |
| R4 | Preços: uma linha por categoria da Meta (Marketing, Marketing Lite, Utilidade, Autenticação, Autenticação internacional, "Atendimento (janela de 24 h) / Serviço" e Conversão de indicação); categoria desconhecida aparece como "Sem preço definido". |
| R5 | Mensagens grátis entram no cálculo com R$ 0 (franquia mensal de serviço por número e as que a Meta marca como não cobráveis). |
| R6 | O alerta de custo aparece na visão Equipe para quem tem `alerts.view` com carteira sem restrição **e** `settings.whatsapp.costs.view`, mesmo com restrição de filial. A faixa do topo segue a mesma regra. |
| R7 | A feature de plano aparece no Meu plano (R$ usado / R$ limite); a faixa genérica do plano não a inclui. |

Regra da Meta considerada (desde 01/10/2026): serviço (texto livre na janela) é cobrado depois de uma franquia
grátis de 1.000 mensagens por número de telefone por mês; utilidade na janela também é cobrada; só reação é sempre grátis.

- **Registro de envios** (`whatsapp_sent_messages`, `sent/record-sent.ts`): `sendOutbound` grava cada mensagem aceita
  pela Meta com `origem` (`campanha`, `agente`, `manual`, `automatico`, `outros`; **obrigatória** em
  `OutboundSendInput`), número, template e `templateCategoria` (da campanha ou da cópia local), reação e data.
  Falha ao gravar só vai ao log (nunca duplica o envio). O webhook de status avança o registro só para frente e o
  primeiro `pricing` grava `cobranca = { categoria, cobravel, tipo }` em todas as empresas do número. Origem dos
  chamadores: motor de campanhas → `campanha`; Agente Atendente (inclusive documento e cotação) → `agente`;
  atendimento (enviar, reenviar, iniciar conversa, reação, propostas e cotações enviadas por pessoas) → `manual`;
  resumo matinal, lembrete de visita e confirmação automática de descadastro → `automatico`. A nota "O consumo
  estimado considera os envios a partir de dd/mm/aaaa" aparece quando o período começa antes do primeiro registro.
- **Preenchimento retroativo** (ZC-62, migração `whatsapp-sent-messages-backfill`, uma vez, marcador em
  `schema_migrations`, geral e por empresa `whatsapp-sent-messages-backfill:<companyId>`; roda como tarefa solta do
  processo, sem bloquear o boot; lê cada fonte por cursor e grava em lotes de 500 com `bulkWrite` `ordered: false`; falha
  numa empresa vai ao log como erro, sem marcador geral, e o próximo boot retoma só as que faltam): grava no registro os envios Meta anteriores à ZC-45, por empresa e só com números Meta da
  própria empresa (inclusive inativos). Fontes por prioridade no mesmo `wamid`: destinatários de campanha (`campanha`,
  categoria da campanha, `cobranca` do destinatário com `tipo: null`), mensagens de saída das conversas (`campanhaId` →
  `campanha`, `agente` → `agente`, `usuario` → `manual`, `sistema` → `automatico`; categoria do template pela cópia
  local) e tentativas aceitas de `whatsapp_send_attempts` (lidas nessa ordem: o primeiro `$setOnInsert` define o registro) (expiram em 7 dias; chave `campaign:` → `campanha`, demais →
  `outros`; status `enviada`, sem entrega confirmada — o estimado não as conta). `upsert` com `$setOnInsert` (nunca
  sobrescreve), `retroativo: true`; WhatsApp Web, reações e falhas ficam de fora. O consumo retroativo entra no ciclo
  do plano e, portanto, nos limites e no alerta. Envios cobráveis antes da primeira vigência de preço ficam "Sem preço".
- **Preços** (`whatsapp_pricing_entries`, global, `costs/pricing-service.ts`): cada alteração é uma entrada nova com
  `vigenteDesde` (dia de Brasília), nunca sobrescreve; vale a entrada mais recente com vigência ≤ data (empate: a
  criada por último). `valor: null` = sem preço; `0` é válido; até 4 casas; BRL fixo. Item `franquia_servico`
  (inteiro, padrão 1.000). Auditoria `PrecoWhatsApp`/`ATUALIZAR` com o valor anterior por linha.
- **Estimado** (`costs/estimate.ts`, puro, micro-reais inteiros): sem falhas e reações. Cobrança informada →
  "Gratuitas" (não cobrável), preço da categoria no dia ou "Sem preço" (totais parciais). Sem cobrança informada (só
  entregues/lidas) → "Categoria não informada": template usa a categoria do template; texto livre é serviço e usa a
  franquia do número no **mês do calendário** de Brasília, contada por `phoneNumberId` em todas as empresas (só
  contagens). O texto livre que cabe na franquia fica na linha **"A confirmar pela Meta"** (`A_CONFIRMAR`, contador
  `aConfirmar` no total e por origem, R$ 0) e só vira "Gratuitas" quando o `pricing` chega (ZC-62): a tela não apresenta
  como gratuito o que a Meta não confirmou. Uma agregação por empresa (e número) e período, preços aplicados em memória.
- **Custo real** (`costs/meta-real-cost.ts`, extraído do custo de campanha sem mudança): soma do `pricing_analytics`
  dos números do filtro; número compartilhado com outra empresa é rateado pela parte da empresa nas mensagens
  cobráveis (aviso próprio). Rota própria: falha da Graph (502 `COST_REPORT_UNAVAILABLE`) não derruba o estimado.
- **Conciliação** (ZC-62, `reconcileReport` em `meta-real-cost.ts`, pura): cada ponto do `pricing_analytics` (intervalo
  `[start, end)` no fuso da WABA — o número de teste da Meta usa o Pacífico — e categoria) é comparado com o registro
  do mesmo `phoneNumberId` (todas as empresas, só contagens, blocos de 15 min, as mesmas mensagens que o estimado conta,
  categoria efetiva = `cobranca.categoria` → `templateCategoria` → `SERVICE` para texto). Excedente da Meta num ponto
  com custo = **fora do registro** (antes do registro, por fora do Zaturno ou sem entrega confirmada), com custo
  proporcional; ponto com custo 0 e mensagens que o estimado cobra = **não cobradas pela Meta**, só em pontos já
  consolidados (terminados há 24 h ou mais: custo 0 no dia corrente ainda pode virar cobrança). Categoria efetiva e
  cobrança do registro por `registeredBucketOf`, na regra do estimado. `RealCostDto.conciliacao` traz `foraDoRegistro`,
  `naoCobradas`, `porCategoria` e `registroDesde`; no número compartilhado, custo **e contagens** com o mesmo rateio
  (arredondado; sem envios cobráveis para ratear, a parte da empresa é 0);
  `null` sem custo real. O estimado, a guarda, os limites e o alerta não mudam (mesmo `estimateCompanyCost`).
- **Diagnóstico da ZC-62** (issue #131, empresa `zaturno`, 26/11/2026): real R$ 1,04 = 2 Utilidade em 23/11 (R$ 0,07) +
  3 Marketing da campanha "Primeiro tapa" em 25/11 09:04 BRT (R$ 0,9651), todos antes do registro (25/11 14:35 BRT); as
  24 "gratuitas" tinham `pricing` `free_customer_service`; o preço Marketing bate (0,9651/3 = 0,3217); a Marketing
  estimada (R$ 0,32) saiu pelo número de teste +1 555, que a Meta não cobra. Causa dominante: cobertura do registro.
- **Limites** (`whatsapp_cost_settings`, um por empresa): `empresa` e `numeros[]`, cada um `{ limite, aoAtingir }`.
  `costs/spend-level.ts` (puro) e `costs/spend-status.ts` são o ponto único de percentual (`usagePercent`, para
  baixo), faixa, atingido (consumo ≥ limite, em centavos), menor limite (empresa: plano/empresa; número:
  plano/empresa/número) e ação efetiva (a mais rígida entre os atingidos; plano = `bloquear_todos`). Ciclo = mês do
  plano (`monthlyWindow(plano.desde)`). Usado pela guarda, barras, Meu plano, card do plano, alerta, faixa e
  ferramentas.
- **Guarda** (`costs/spend-guard.ts`): dentro de `sendOutbound` (devolve `failed` `WHATSAPP_SPEND_LIMIT` ou
  `PLAN_LIMIT_REACHED`, não repetível; reação nunca bloqueia) e antes, com 409, no atendimento (enviar/reenviar/iniciar)
  e em aprovar/disparar/retomar campanha. O motor pausa a campanha (`LIMITE_GASTO` ou `PLAN_LIMIT_GASTO`, retomada
  manual); Agente Atendente falha a mensagem com log `warn`; rotinas automáticas pulam o envio com log. Estado em
  memória por 30 s por empresa (invalidado ao salvar o limite): pequena ultrapassagem em rajadas é risco aceito. Falha
  ao ler o estado **nega** o envio com recusa neutra `WHATSAPP_SPEND_UNAVAILABLE` (repetível; detalhe só no log).
  Quando plano, empresa e números não têm limite, a guarda libera após ler a configuração, sem consultar consumo ou preços.
  **Regra em indisponibilidade:** vencidos os 30 s do cache, é preciso confirmar novamente o plano e a configuração
  local. Se qualquer uma das leituras falhar, a guarda recusa temporariamente mesmo para empresas antes sem limite:
  a fonte indisponível pode conter um teto recém-configurado, inclusive R$ 0. Não há tolerância extra nem fonte
  paralela; o próximo envio tenta ler novamente. Isso não altera a exceção para reações.
- **APIs**: `GET/PUT /api/integrations/meta/pricing` (`integrations.meta.view`/`edit`);
  `GET /api/{slug}/settings/whatsapp/costs` e `.../costs/real` (`settings.whatsapp.costs.view`, `from`/`to`/`numero`;
  número de outra empresa → 404); `PUT .../costs/limits` (`settings.whatsapp.costs.edit`; auditoria
  `LimiteGastoWhatsApp`, evento `whatsapp-costs-changed` com payload vazio, reavalia o alerta e devolve
  `acimaDoConsumo`); `GET /api/{slug}/whatsapp/cost-banner` (faixa do topo).
- Telas: integração Meta › Custos (`integrations.md`), Configurações › WhatsApp › Custos (`settings.md`), alerta
  `custo_whatsapp` (`alerts.md`), Meu plano e card do plano (`company-plan.md`).

## WhatsApp Web — instâncias da Evolution API (ZC-47, issue #98)

Segundo canal da empresa, ao lado da Meta. Cada empresa cria várias **instâncias** e conecta cada uma por QR code ou
código de pareamento; cada instância vira um **número de envio** como os da Meta (Atendimento, Agente Atendente,
resumo matinal, lembrete de visita, propostas e cotações). **Campanhas ficam só na Meta.** "Evolution API" aparece só
na tela da integração; em todo o resto o canal se chama **WhatsApp Web**. Código em `src/features/whatsapp/evolution/**`
(copiado e adaptado da integração Evolution do Opex).

Decisões do dono (25/11/2026):

| # | Requisito |
|---|---|
| R1 | `/whatsapp/meta` abre a aba **Meta API** (Números da empresa). Templates e Custos continuam em `/whatsapp/templates` e `/whatsapp/custos`, dentro da aba Meta API (destacada). `/whatsapp`, `/whatsapp/numeros` e o antigo `/numero` levam a `/whatsapp/meta`. WhatsApp Web em `/whatsapp/web`. |
| R2 | Envios pelo WhatsApp Web **não** entram em `whatsapp_sent_messages` nem no consumo estimado, e **nenhum** limite de gasto os bloqueia (empresa, número ou `gasto_whatsapp_mes`). A aba Custos continua só na Meta. |
| R3 | Permissões iguais às da Meta: `settings.whatsapp.view` vê; `settings.whatsapp.select` ativa/desativa; `settings.whatsapp.edit` cria, conecta, renomeia, reinicia, desconecta, sincroniza, exclui e altera as opções. Sem chave nova. |
| R4 | "Quando alguém responder pelo celular": opção **por instância**, padrão **Passar ao vendedor**. Escolhas: Passar ao vendedor (encerra o atendimento do agente com "Respondida pelo celular", `agente.status = passada`), Pausar só o turno (descarta a resposta em preparo) e Pausar por um tempo (minutos, padrão 30; `conversations.agentePausadoAte`, motivo `pausado` em `agentEligibility`). Com "Parar de responder quando uma pessoa responder" ligado no Agente Atendente (empresa, ZC-51), essa opção deixa de decidir: o agente para e a conversa vai ao vendedor do cliente ou ao Bolsão (`sales-agent.md`, "Assumir, atribuir e devolver"). |
| R5 | Mensagem recebida ao vivo cria e avança leads como na Meta — **configurável por instância** ("Criar leads com as mensagens recebidas", padrão ligado; `criaLeads`). A sincronização do histórico nunca cria lead. |

- **Integração `evolution`** (global, `integrations.evolution.view`/`edit`, sem explorar API): `serverUrl` (obrigatório),
  `webhookBaseUrl` (opcional; vazio usa a URL base do app) e o segredo `apiKey` (chave global). Testador:
  `GET /instance/fetchInstances` (alcance e chave) e, à parte, `GET /` só para a versão (timeout de 5 s; a falha vira
  "Versão indisponível agora" sem mudar o resultado). A disponibilidade do servidor (`isWhatsAppWebAvailable`, cache de
  30 s) também usa o `fetchInstances` (5 s). O `GET /` da Evolution 2.3.8 consulta `web.whatsapp.com` a cada chamada (sem
  timeout) e trava quando essa consulta externa demora, mesmo com o servidor no ar: nunca use como teste de alcance.
  Debug sem chave, sem corpo e sem texto das mensagens.
- **Instâncias** (`whatsapp_web_instances`, `src/lib/db/models/WhatsAppWebInstance.ts`): `rotulo`, `evolutionName`
  (`zt_{_id}`, único no servidor), `ativo`, `removidaEm` (exclusão lógica), `webhookSecret` (cifrado), `state`,
  `numero`/perfil, `qr`, `qrLimitReached`, `conflito`, `confirmacaoLeitura`, `digitando`, `respostaCelular` (R4) e
  `criaLeads` (R5). O `_id` é usado como `whatsappNumberId` em conversas, mensagens, configurações de envio e
  tentativas. A Meta fica sem mudanças e `numeros_whatsapp` continua contando só a Meta.
- **Diretório de números** (`numbers/directory.ts`): ponto único por onde passa todo id de número —
  `findSendingNumber`, `resolveSendingNumber`/`requireSendingNumber` (opção `canais`), `listSendingOptions`,
  `channelOfNumber`. A Meta é resolvida pelo módulo `credentials` de sempre; só sem número da Meta procura a instância.
  Instância desconectada aparece nos seletores com "Desconectada", sem poder ser escolhida; desativada ou removida
  fica fora. `GET /api/{slug}/whatsapp-numbers?canal=meta|web` filtra (as opções trazem `canal`, `conexao`, `selecionavel`).
- **Configuração fixa** (criação e `settings/set`): `rejectCall: true` (TODO: pode virar opção), `groupsIgnore: true`,
  `alwaysOnline: false`, `readStatus: false`, `syncFullHistory: true`, `readMessages: false`.
- **Webhook automático**: registrado na criação e de novo a cada conexão em
  `{webhookBaseUrl || URL base}/api/webhooks/whatsapp-web/{instanceId}`, eventos `CONNECTION_UPDATE`, `QRCODE_UPDATED`,
  `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, com o segredo da instância no header `x-zaturno-webhook-secret`. Falha no
  registro mantém a instância (`webhookError`, "Tentar novamente" na tela).
- **Webhook público** `POST /api/webhooks/whatsapp-web/[instanceId]` (padrão exato em `PUBLIC_ROUTE_PATTERNS` e em
  `PUBLIC_ROUTES_OUTSIDE_SPEC`): segredo ausente/errado → 401; instância inexistente ou excluída → 200 e descarte;
  responde 200 e processa em `runAfterResponse`. Idempotência em `whatsapp_web_seen_events` (TTL 7 dias); se o
  processamento da mensagem falhar, a marca é desfeita para que o reenvio seja processado. Instância
  desativada atualiza estado e QR, mas descarta mensagens. Grupos, status, canais e `@lid` sem número nunca entram.
- **Recebimento**: `inbound/web-normalizer.ts` gera o mesmo `NormalizedInbound` da Meta e `deliverInbound` recebe um
  alvo genérico (`canal: "web"`, sem `janelaExpiraEm`). `fromMe` desconhecida (nem `Message.canalMessageId` nem
  tentativa do CRM, conferido de novo após 3 s) vira mensagem `saida` com `enviadaPeloCelular: true` ("Enviada pelo
  celular" na bolha) e aplica R4 (ou, com o switch da empresa ligado, a passagem do ZC-51). `MESSAGES_UPDATE` (`SERVER_ACK`/`DELIVERY_ACK`/`READ`/`PLAYED`) passa por
  `applyMessageStatus`, o mesmo núcleo da Meta.
- **Número repetido**: ao conectar, o celular é comparado com as outras instâncias e com os números da Meta da empresa
  (tolerando o 9º dígito); repetido → logout e `conflito` ("Este celular já está conectado na instância «{rótulo}» da
  empresa." / "Este número já está cadastrado na Meta API desta empresa.").
- **Envio** (`sendOutbound`, ramo web, `evolution/send.ts`): instância removida → `WHATSAPP_NOT_CONFIGURED`;
  desativada → `WHATSAPP_NUMBER_INACTIVE`; desconectada → `WHATSAPP_WEB_DISCONNECTED` ("A instância de WhatsApp Web está
  desconectada.", não repetível). Mesma idempotência (`whatsapp_send_attempts` com `phoneNumberId: web:{id}`), sem
  guarda de gasto nem registro de custo (R2). Texto, mídia (base64 lida do storage), áudio, figurinha, reação,
  localização e contato; botões/lista viram texto numerado; template falha `TEMPLATE_NOT_SUPPORTED`.
- **Servidor indisponível** (não configurado ou fora do ar): 503 `WHATSAPP_WEB_UNAVAILABLE`, "O WhatsApp Web não está
  disponível no momento. Fale com o suporte."; o detalhe só no log. A lista de instâncias nunca falha por isso.
- **Janela de 24 h só na Meta**: o compositor do WhatsApp Web não tem `janela_expirada` nem template; resumo matinal,
  lembrete de visita, propostas e cotações mandam texto. O encerramento do atendimento do agente após 24 h de
  inatividade continua igual (gestão de sessão).
- **Sincronizar histórico** (`evolution/server/history-sync.ts`, `whatsapp_web_history_syncs`): `findChats` +
  `findMessages` por fatias de ~40 s com trava renovada; uma tarefa ativa por instância, garantida pelo índice único
  parcial `one_active_per_instance` (pedido simultâneo devolve a tarefa em andamento; índices do WhatsApp Web criados
  pela migração `whatsapp-web-indexes`); a continuação vem do tick do agendador (`resumeHistorySyncs`,
  `instrumentation.ts` no Docker e Vercel Cron na Vercel). Não duplica, não cria lead, não aciona o agente, não soma
  não lidas nem notifica. Ao conectar, nada do histórico entra.
- **Limite do plano**: feature `instancias_whatsapp_web` (total), contada ao vivo `{ companyId, ativo: true,
  removidaEm: null }`; plano sem a feature não limita. Criar e reativar passam por `withTotalPlanSlot` (trava em
  `whatsapp_web_instance_plan_locks`); recusa 409 `PLAN_LIMIT_REACHED`. Detalhes em `company-plan.md`.
- **Tempo real**: `whatsapp-web-instance-updated` `{ instanceId, tipo }` no canal da empresa (o QR nunca vai no
  payload); mudanças que afetam seletores também publicam `whatsapp-number-updated`. Como `settings.whatsapp.view`
  não está em `COMPANY_RESOURCE_VIEW_KEYS` (mesma situação da Meta), a tela também consulta a cada 8 s enquanto aguarda
  a leitura.
- **APIs por empresa** (`/api/{slug}/settings/whatsapp/web/instances/**`): `GET`/`POST` (view/edit); `[id]` GET ao vivo,
  PUT rótulo, DELETE; `active` (select); `connect` (`{mode:"qr"}` ou `{mode:"pairing", numero}`); `restart`, `logout`,
  `webhook`; `read-receipt`, `phone-reply` (R4), `leads` (R5); `history-sync` POST/GET. Auditoria
  `InstanciaWhatsAppWeb`, sem segredo. Nova conversa pelo WhatsApp Web: `POST /api/{slug}/contacts/{id}/conversation/open`
  (`conversations.reply`), sem template.
- **Pendência pós-deploy**: conferir se o guia publicado da rota antiga `/whatsapp/numeros` precisa de versão nova em
  `/whatsapp/meta` (os elementos destacáveis mudaram de rota) e publicar pela integração Guias, se necessário.

## Testes

WhatsApp Web (ZC-47): `__tests__/features/whatsapp/evolution/{evolution-pure,instances,history-sync}.test.ts`,
`__tests__/features/whatsapp/evolution/plan-slot.integration.test.ts` (trava e contagem reais e a tarefa única de
sincronização; só roda com `WHATSAPP_PLAN_SLOT_TEST_URI`, replica set), `__tests__/features/alerts/whatsapp-cost-alert-numbers.test.tsx`,
`__tests__/features/whatsapp/inbound/web-inbound.test.ts`, `__tests__/features/sales-agent/phone-reply.test.ts`,
`__tests__/app/api/{webhooks-whatsapp-web,settings-whatsapp-web-instances}.test.ts`,
`__tests__/features/settings/whatsapp/{create-instance-wizard,whatsapp-web-tab}.test.tsx`,
`__tests__/features/campaigns/campaign-number.test.ts`, `__tests__/features/mcp/whatsapp-web-tools.test.ts` e o ramo web
de `outbound.test.ts`. Testes que não tratam do WhatsApp Web simulam a coleção vazia com
`__tests__/helpers/whatsapp-web.ts` (`noWebInstancesMock`).

`__tests__/features/whatsapp/costs/**` (estimado, preços com histórico, limites e bordas do percentual, guarda,
alerta e faixa, limites salvos, telas), `__tests__/app/api/settings-whatsapp-costs.test.ts`,
`__tests__/features/whatsapp/**` (builder, classificador, assinatura, índice de segredos,
idempotência, validação da conta, cadastro do número, parser do webhook, eventos de conta, envio e
resultado incerto, normalizador, roteamento, entrega isolada por empresa, confirmação de leitura ao
abrir, status, codec e serviço de templates — dono, bloqueios, sincronização completa/incompleta —,
teste de conexão, `pricing-analytics`), `__tests__/app/api/{webhooks-meta,settings-whatsapp-numbers,settings-whatsapp-templates}.test.ts`,
`__tests__/features/integrations/meta-webhook-{status,card}.test.ts(x)` e
`__tests__/features/whatsapp/outbound.test.ts`.

Cadastro incorporado (ZC-81): `__tests__/features/whatsapp/embedded-signup/{connect-service,exchange-code}.test.ts`
(etapas na ordem, pré-checagens antes do code, nada gravado em falha, PIN pendente e conclusão, coexistência sem
`/register` e com `smb_app_data`), `__tests__/features/whatsapp/inbound/coexistence-sync.test.ts` (contatos e histórico
do app), `__tests__/app/api/settings-whatsapp-embedded-signup.test.ts` (404/403/400, configuração sem App Secret, PIN,
eventos, 24 h da sincronização), `__tests__/features/settings/whatsapp/{embedded-signup-message.test.ts,embedded-signup-button.test.tsx}`
(origens, SDK, `FB.login`, cancelamento, só WABA, PIN, `?conectar=meta`), o caso do App Secret do Zaturno em
`app-secret-index.test.ts` e os campos novos em `__tests__/lib/integrations/catalog.test.ts`. O motor de disparo tem também um teste contra MongoDB
real (`__tests__/features/campaigns/dispatch/dispatch-mongo.integration.test.ts`), que só roda com
`MONGODB_TEST_URI` (banco descartável, apagado ao final; pulado no CI).

## Origem publicitária no recebimento (ZC-93)

Só o canal Meta captura `referral`. O normalizador separa o contexto do balão (`conteudo.origemAnuncio`) da referência técnica, que vai cifrada para a evidência apenas com autorização válida. A conta receptora é a do evento (`entry.id`), comparada com a cadastrada. A falha do Marketing não impede o atendimento. Ver `marketing.md`.

Nos dois canais, `separateReference` (`inbound/site-reference.ts`, ZC-97) tira do texto a linha `Ref: ZT-XXXXXXXXXX` que o botão do site acrescenta, antes de gravar a mensagem. Ver `marketing-sites.md`.
