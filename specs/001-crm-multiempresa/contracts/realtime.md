# Contrato: tempo real (Pusher)

Eventos são publicados **só pelo servidor**, depois de persistir e auditar. Payloads mínimos, sem
dados pessoais; o cliente reage invalidando/atualizando o cache do TanStack Query.

## Canais

| Canal | Quem assina | Autorização em `POST /api/pusher/auth` |
|---|---|---|
| `private-company-{companyId}-all` | escopo global na empresa | usuário vinculado à empresa (ativa) + permissão do recurso + escopo `global` |
| `private-company-{companyId}-branch-{branchId}` | escopo com a filial | vínculo + permissão + filial no escopo (`resolveBranchScope`) |
| `private-company-{companyId}-conversation-{conversationId}` | conversa aberta | vínculo + `conversations.view` + conversa dentro do escopo (filial e responsável) |
| `private-user-{userId}` | o próprio usuário | `userId` = usuário autenticado |
| `private-integration-{integrationId}` | tela de integrações | `integrations.{id}.view` (global) |

Registros sem filial (contato não identificado) publicam só em `-all`. O escopo `carteira` não
tem canal próprio: eventos de lista levam só ids e o cliente, ao refazer a consulta, recebe apenas o
que o escopo permite; a conversa (`-conversation-{id}`) só é autorizada se estiver dentro de todos
os escopos do usuário.

Nunca publicar dado de empresa em `private-integration-*` ou `private-user-*` além de ids.
Qualquer outro nome → 403. `companyId` é lido do nome do canal e conferido contra os vínculos do
usuário; nada vem do corpo.

## Eventos

| Evento | Canais | Payload |
|---|---|---|
| `lead-moved` | `-all`, `-branch-{filial}` | `{ leadId, etapa, ordem, responsavelId }` |
| `lead-assigned` | `-all`, `-branch-{filial}`, `private-user-{novo}` | `{ leadId, responsavelId }` |
| `lead-created` / `lead-updated` | `-all`, `-branch-{filial}` | `{ leadId }` |
| `conversation-updated` | `-all`, `-branch-{filial}` | `{ conversationId, responsavelId, naoLidas, ultimaMensagemEm }` |
| `message-created` | `-conversation-{id}` (+ `conversation-updated` nos canais de lista) | `{ conversationId, messageId }` |
| `message-status` | `-conversation-{id}` | `{ messageId, status }` |
| `conversation-taken` / `conversation-released` | `-all`, `-branch-{filial}`, `-conversation-{id}` | `{ conversationId, responsavelId }` |
| `campaign-updated` | `-all` | `{ campaignId, status }` |
| `status-updated`, `debug-log` | `private-integration-{id}` | iguais ao Smart Desk |

## Cliente

- `acquireChannel`/`releaseChannel` com contagem de referências (Smart Desk).
- Assinatura em hooks da feature (`useFunnelRealtime`, `useConversationListRealtime`,
  `useConversationRealtime`, `useCampaignsRealtime`) dentro de `useEffect` com limpeza.
- `useRealtimeConnection`: observa `connection.state_change`; em `unavailable`/`failed` mostra aviso
  discreto; ao voltar para `connected`, invalida as consultas ativas afetadas (mensagens são
  mescladas por `messageId`, sem duplicar).
- Sem Pusher configurado: polling 30 s nas telas de funil/atendimento, indicador "Sem tempo real".
