# Data Model: CRM Multiempresa de Marketing e Campanhas

**Feature**: `001-crm-multiempresa` | **Date**: 2026-09-25 | **Plan**: [plan.md](./plan.md)

MongoDB + Mongoose, um banco para todas as empresas. Convenções (herdadas do Smart Desk):

- Toda coleção de **negócio** tem `companyId: ObjectId` obrigatório, indexado e prefixo dos índices
  compostos; toda consulta filtra por ele (constituição III).
- Coleções **globais** (sem `companyId`) são marcadas *(global)* e justificadas no plano.
- `auditPlugin` (`createdBy`, `createdAt`, `updatedBy`, `updatedAt`, exige `_auditContext`) em toda
  entidade editável por usuário.
- Nomes de campo em pt-BR sem acento, como no Smart Desk (`nome`, `ativo`, `filiais`).
- Telefones em E.164 só com dígitos (`5541999999999`); números brasileiros sem o 9º dígito recebem
  o `9`, igual à normalização do orquestrador.

---

## 1. Empresas, filiais e acesso

### Company — `companies` *(global)*

| Campo | Tipo | Regras |
|---|---|---|
| `slug` | string | único; regex `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$`; fora da lista de slugs reservados |
| `nome` | string | obrigatório, 2–120 |
| `ativa` | boolean | padrão `true`; inativa → 404 |
| `logo` | `{ key, contentType, atualizadoEm } \| null` | chave S3 `companies/{id}/logo-{timestamp}.{ext}` |
| `cores` | `{ primaria: hex, secundaria?: hex }` | hex `#RRGGBB` |
| `parametros.custoMensagem` | number (BRL) | ≥ 0; usado só como estimativa |
| `entrada` | boolean | empresa de entrada de contatos não identificados; exatamente uma `true` (garantido no serviço, troca auditada); a primeira empresa criada nasce `true` |
| `filialEntradaId` | ObjectId \| null | filial atribuída a contatos não identificados (opcional) |

Número de WhatsApp próprio por empresa: **não existe neste escopo** (campo exibido como "Em
desenvolvimento" no cadastro, FR-044c).

Índices: `{ slug: 1 }` único. Mudança de slug é auditada; o endereço antigo passa a 404.

### Branch (Filial) — `branches`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId` | ObjectId | obrigatório |
| `codigo` | string | maiúsculo; único por empresa |
| `nome` | string | obrigatório |
| `cidade`, `uf` | string | UF com 2 letras |
| `regional` | string \| null | agrupamento para comparativos da Diretoria |
| `ativa` | boolean | |

Índices: `{ companyId: 1, codigo: 1 }` único; `{ companyId: 1, ativa: 1, uf: 1 }`.

### User — `users` *(global)*

Perfil do usuário: `authId` único (`pendente:{email}` enquanto o convite não é aceito), `ativo`,
`nome`, `email` único, `fotoUrl`, `telefone`, `ultimoAcesso`, mais:

| Campo | Tipo | Regras |
|---|---|---|
| `ultimaEmpresaId` | ObjectId \| null | usado no redirecionamento de `/` |

Índices: `{ authId: 1 }` único, `{ email: 1 }` único.

Cargos e vínculos empresa/filial **não** ficam neste documento: são a atribuição do usuário no
`publicMetadata.zaturno` do Clerk (`roles` + `extra.empresas[{ companyId, filiais }]`), escrita só
pelo servidor e lida da claim do token (research R4, revisada em 2026-09-26).

### Role (Cargo) — `roles` *(global)* e RoleHierarchy — `role_hierarchy` *(global)*

Base do Smart Desk: `slug` (único, imutável), `nome`, `descricao`, `cor`, `permissoes: string[]`
(folhas do catálogo ou `*`), `ativo`; hierarquia = lista ordenada `ordem: ObjectId[]` num
documento único. **No lugar de `restricaoPorFilial`**: `escopos: string[]` — dimensões de escopo
que o cargo restringe, validadas contra `defineScopes` do CRM (`filial`, `carteira`). Cargos
iniciais (`BOOTSTRAP_ROLES`, criados só com a coleção vazia): `admin` (`*`, `[]`), `diretoria`
(`[]`), `gerente` (`["filial"]`), `vendedor` (`["filial", "carteira"]`). Catálogo em [contracts/permissions-catalog.md](./contracts/permissions-catalog.md).

### AuditLog — `audit_logs` *(global com empresa opcional)*

Modelo do Smart Desk (capped 100 MB / 500 mil) + `companyId` opcional (ausente = evento global,
ex.: integrações, cargos). Campos: `userId`, `authId`, `companyId?`, `entidade`, `entidadeId`,
`acao` (`LOGIN | LOGOUT | CRIAR | ATUALIZAR | EXCLUIR | ...` + `MOVER | ATRIBUIR | APROVAR |
DEVOLVER | ABORTAR | IMPORTAR | OPT_OUT | EXECUTAR`), `timestamp`, `dadosAnteriores`, `dadosNovos`,
`ipAddress`, `userAgent`. Índices extras: `{ companyId: 1, timestamp: -1 }`,
`{ companyId: 1, entidade: 1, entidadeId: 1, timestamp: -1 }`.

---

## 2. Clientes e contatos

### Client (Cliente) — `clients`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId` | ObjectId | |
| `documento` | string | CNPJ/CPF só dígitos, com dígito verificador válido; único por empresa |
| `razaoSocial` | string | obrigatório |
| `nomeFantasia` | string \| null | |
| `cidade`, `uf` | string | |
| `filialId` | ObjectId | filial da mesma empresa |
| `vendedorId` | ObjectId \| null | vendedor da carteira (usuário com vínculo à empresa) |
| `optOut` | `{ em, motivo: "descadastro" \| "consentimento" \| "manual", origemMensagemId? } \| null` | nunca desfeito por importação |
| `busca` | string | normalizado (razão, fantasia, documento, cidade) para busca |

Índices: `{ companyId: 1, documento: 1 }` único; `{ companyId: 1, filialId: 1, vendedorId: 1 }`;
`{ companyId: 1, busca: "text" }` (ou índice de texto equivalente).

### Contact (Contato) — `contacts`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId` | ObjectId | |
| `clientId` | ObjectId \| null | cliente da mesma empresa; `null` = **contato não identificado** (FR-044a) |
| `nome`, `cargo` | string | não identificado: `nome` = nome de exibição do canal |
| `filialId` | ObjectId \| null | do cliente; não identificado: filial de entrada ou `null` |
| `origem` | `cadastro \| importacao \| inbound_desconhecido` | |
| `celular` | string \| null | E.164 dígitos; único por cliente |
| `whatsappValido` | boolean | celular brasileiro/internacional válido para WhatsApp |
| `principal` | boolean | exatamente um principal por cliente (garantido no serviço) |

Regras: não identificado é único por celular na empresa; vincular (`clientId` preenchido) é auditado
e, se o cliente já tiver contato com o mesmo celular, os dois são mesclados (conversa preservada).
Não identificado nunca entra em público de campanha nem no funil.

Índices: `{ companyId: 1, clientId: 1, celular: 1 }` único parcial (`celular` existente);
`{ companyId: 1, celular: 1 }` único parcial (`clientId: null`) — garante um único contato não
identificado por celular na empresa mesmo com mensagens simultâneas (o roteamento usa upsert);
`{ celular: 1, companyId: 1 }` (resolução do inbound entre empresas — research R9).

### ClientMemory (Memória do cliente) — `client_memories`

`companyId`, `clientId`, `texto` (10–160, sem duplicata ativa por cliente, comparação
normalizada), `ativa`, `arquivadaEm`, autor via auditPlugin. Regra: máximo 8 ativas por cliente.
Índice: `{ companyId: 1, clientId: 1, ativa: 1 }`.

---

## 3. Funil

### Lead — `leads`

Presença de um cliente no funil (um lead ativo por cliente por empresa). **Criado apenas pelo
disparo de campanha** (FR-019) — cadastro, importação e vínculo de contato não criam lead;
enquanto o disparo depender do orquestrador, não há criação de lead no produto.

| Campo | Tipo | Regras |
|---|---|---|
| `companyId`, `clientId` | ObjectId | único ativo por cliente |
| `filialId` | ObjectId | copiado do cliente (escopo de filial) |
| `etapa` | `prospeccao \| lead \| venda_quente \| convertido \| perdido \| opt_out` | |
| `ordem` | number | posição na coluna (research R7) |
| `responsavelId` | ObjectId \| null | |
| `campanhaOrigemId` | ObjectId \| null | |
| `interesse` | 0–5 | limitado por regra (abaixo) |
| `motivoPerda` | string \| null | obrigatório quando `perdido` |
| `ultimaMovimentacaoEm` | Date | |
| `respondeuEm` | Date \| null | primeira resposta do cliente |

Índices: `{ companyId: 1, etapa: 1, ordem: 1 }`, `{ companyId: 1, filialId: 1, etapa: 1 }`,
`{ companyId: 1, responsavelId: 1, etapa: 1 }`, `{ companyId: 1, clientId: 1 }` único parcial
(`etapa ∉ {perdido, opt_out, convertido}`).

**Transições** (servidor):

```text
(disparo de campanha) ─► prospeccao
prospeccao ──(resposta do cliente, automática)──► lead
lead ──(cotação criada, automática | manual)──► venda_quente
venda_quente ──(manual)──► convertido
qualquer ativa ──(manual, motivo obrigatório)──► perdido
qualquer ──(opt-out detectado ou manual)──► opt_out
perdido/convertido ──(manual)──► lead   (reabertura; auditada)
arrastar para perdido/opt_out ─► recusado (fluxos próprios)
```

**Interesse efetivo** (função pura): `0` se opt-out ou nunca respondeu; `max(1, v)` se respondeu;
`max(4, v)` com cotação aberta; teto 3 com mais de 7 dias sem movimentação e teto 2 com mais de 14
(aplicado na exibição, não gravado).

### LeadEvent (histórico do lead) — `lead_events`

`companyId`, `leadId`, `tipo` (`etapa | responsavel | interesse | cotacao | reabertura`), `de`,
`para`, `caminho` (`arrastar | card | lote | rodizio | automatico | importacao`), `userId | null`,
`em`. Índice `{ companyId: 1, leadId: 1, em: -1 }`. Complementa (não substitui) o AuditLog.

### Quote (Cotação) — `quotes`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId`, `leadId`, `clientId` | ObjectId | lead em `venda_quente`/`convertido` |
| `itens` | `[{ offerId, offerItemId, descricao, quantidade > 0, precoUnitario (congelado), subtotal }]` | só de ofertas ativas, vigentes e da filial do cliente no momento da criação/inclusão |
| `total` | number | soma calculada no servidor |
| `status` | `aberta \| aceita \| cancelada` | `aceita` ao marcar Convertido |

Índice: `{ companyId: 1, leadId: 1, status: 1 }`. Criar a primeira cotação move o lead para
`venda_quente`.

---

## 4. Atendimento

### Conversation (Conversa) — `conversations`

Uma por contato por empresa.

| Campo | Tipo | Regras |
|---|---|---|
| `companyId`, `contactId` | ObjectId | |
| `clientId`, `filialId` | ObjectId \| null | `null` enquanto o contato não for identificado; atualizados ao vincular |
| `responsavelId` | ObjectId \| null | só quem assumiu responde e devolve |
| `assumidaEm` | Date \| null | |
| `ultimaInteracaoClienteEm` | Date \| null | mensagem ou clique em botão; base da janela de 24 h |
| `janelaExpiraEm` | Date \| null | `ultimaInteracaoClienteEm + 24 h`; `null` = nunca abriu |
| `ultimaMensagemEm`, `ultimaMensagemPrevia` | | lista |
| `vez` | `cliente \| nos \| null` | quem deve a próxima mensagem |
| `primeiraRespostaPendenteDesde` | Date \| null | SLA (horário comercial) |
| `naoLidas` | `[{ userId, total }]` ou contador por responsável | |
| `ultimoOutboundEm` | Date \| null | roteamento entre empresas (R9) |

Índices: `{ companyId: 1, contactId: 1 }` único; `{ companyId: 1, filialId: 1, responsavelId: 1,
ultimaMensagemEm: -1 }`; `{ companyId: 1, janelaExpiraEm: 1 }`.

### Message (Mensagem) — `messages`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId`, `conversationId` | ObjectId | |
| `direcao` | `entrada \| saida` | |
| `autor` | `cliente \| usuario \| sistema` | `sistema` só para confirmação de descadastro/consentimento |
| `userId` | ObjectId \| null | autor usuário |
| `tipo` | `text \| template \| interactive_buttons \| button_reply \| media` | |
| `conteudo` | objeto por tipo | texto, `templateName` + parâmetros + texto renderizado, botões `{id,title}[]`, mídia (metadados + referência) |
| `status` | `recebida \| enviando \| enviada \| entregue \| lida \| falha` | `entregue`/`lida` só quando o orquestrador informar (R8) |
| `canalMessageId` | string \| null | `rawChannelMessageId`/`externalMessageId` (entrada) ou `providerMessageId` (saída); único parcial por empresa (deduplicação) |
| `idempotencyKey` | string | saída; nova por tentativa |
| `erro` | `{ code, message, retryable } \| null` | |
| `botaoRespondidoId` | string \| null | escolha registrada (FR-038) |
| `roteamento` | objeto \| null | motivo/candidatos da escolha de empresa (R9) |
| `campanhaId` | ObjectId \| null | |
| `enviadaEm` / `recebidaEm` | Date | |

Índices: `{ companyId: 1, conversationId: 1, enviadaEm: -1 }`; `{ companyId: 1, canalMessageId: 1 }`
único parcial.

### ConversationEvent (pílulas) — `conversation_events`

`companyId`, `conversationId`, `tipo` (`assumida | devolvida | etapa | opt_out | botao | falha_envio
| consentimento`), `dados`, `userId | null`, `em`. Índice `{ companyId: 1, conversationId: 1, em: 1 }`.
A linha do tempo da conversa intercala mensagens e eventos por data.

---

## 5. Campanhas e ofertas

### Offer (Oferta) — `offers`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId` | ObjectId | |
| `codigoExterno` | string | identificador da origem (Linx DMS); único por empresa; reimportação atualiza |
| `nome`, `descricao`, `tipo` | string | |
| `status` | `rascunho \| ativa \| pausada \| encerrada` | com campanha vinculada: não remove, só encerra |
| `vigencia` | `{ inicio, fim }` | |
| `filiais` | `ObjectId[] \| "todas"` | |
| `textoApresentacao` | string | texto para WhatsApp |
| `itens` | `[{ _id, codigo, descricao, unidade, preco }]` | |

Índices: `{ companyId: 1, codigoExterno: 1 }` único; `{ companyId: 1, status: 1, "vigencia.fim": 1 }`.

### OfferImport — `offer_imports`

`companyId`, `arquivoNome`, `totais { criadas, atualizadas, recusadas }`, `userId`, `em`. Fornece a
"data da última carga" (FR-074).

### Campaign (Campanha) — `campaigns`

| Campo | Tipo | Regras |
|---|---|---|
| `companyId` | ObjectId | |
| `codigo` | string | sequencial por empresa (`CMP-0001`) |
| `nome`, `objetivo` | string | |
| `status` | `rascunho \| aguardando_aprovacao \| agendada \| em_disparo \| pausada \| concluida \| abortada` | |
| `segmento` | `{ filiais: ObjectId[] \| "todas", filtros: { cidades?, ufs?, etapas?, interesseMin?, campanhasAnteriores? } }` | |
| `offerId` | ObjectId | oferta ativa |
| `template` | `{ nome, categoria, variaveisCampanha: Record<string,string>, variaveisCadastro: Record<string,string> } \| null` | depende da listagem de templates (R8) |
| `agenda` | `{ inicio: Date, janela: { de: "08:30", ate: "17:30" }, porMinuto: 2–20 }` | |
| `alocacao` | `{ modo: "filial" \| "manual", vendedores?: ObjectId[] }` | |
| `publicoEstimado` | `{ contatos, clientes, exclusoes: { foraFiliais, foraFiltros, semWhatsapp, optOut } }` | calculado ao salvar/submeter |
| `aprovacao` | `[{ acao: "submeter" \| "aprovar" \| "devolver" \| "retirar", userId, observacao?, em }]` | |
| `submetidaPor` | ObjectId \| null | não pode aprovar |
| `disparo` | `{ templateEnviado, textoEnviado, iniciadoEm?, concluidoEm? }` | congelado a partir do disparo |
| `metricas` | `{ envios, respostas, cotacoes, convertido }` | entregue/lida/custo real indisponíveis |

Índices: `{ companyId: 1, codigo: 1 }` único; `{ companyId: 1, status: 1, createdAt: -1 }`.

**Transições** (servidor, com permissão e auditoria):

```text
rascunho ──submeter──► aguardando_aprovacao ──aprovar (≠ quem submeteu)──► agendada
aguardando_aprovacao ──devolver (obs ≥ 5)──► rascunho
aguardando_aprovacao ──retirar (quem submeteu)──► rascunho
agendada ──iniciar disparo──► em_disparo           ┐
em_disparo ⇄ pausada ; em_disparo ──► concluida     ├ dependem do orquestrador (R8):
em_disparo/pausada ──abortar ("ABORTAR")──► abortada┘ desabilitadas com explicação
edição permitida só em rascunho e agendada
```

### CampaignRecipient — `campaign_recipients`

`companyId`, `campaignId`, `clientId`, `contactId`, `responsavelId`, `status` (`pendente | enviado |
falha | excluido`), `motivoExclusao`. Gerado ao aprovar (congelando o público). Índice
`{ companyId: 1, campaignId: 1, status: 1 }`.

---

## 6. Integrações *(globais — cópia do Smart Desk)*

| Coleção | Campos principais | Índices |
|---|---|---|
| `integration_configs` (Integration) | `integrationId` único, `environment` (`interno`/`externo`), `debugMode`, `swaggerUrl`, `publicValues` (Mixed), `secretValues` (Mixed de `{v,iv,tag,ct} \| null`), auditPlugin | `integrationId` único |
| `integration_statuses` (IntegrationStatus) | `integrationId` único, `status` (`ok`/`error`/`unknown`), `latencyMs`, `message`, `checkedAt`, `source` (`manual`/`scheduler`), `runningSince` | `integrationId` único |
| `integration_logs` (IntegrationLog) | `integrationId`, `level`, `message`, `data`, `ts`, `instance` | `{ ts: 1 }` TTL 48 h; `{ integrationId: 1, ts: -1 }` |
| `integration_cron_jobs` (CronJobState) | `jobId` único, `scheduleSignature`, `nextRunAt`, `lockedUntil`, `lockedBy`, `lastRunAt`, `lastFinishedAt`, `lastStatus`, `lastError`, `lastDurationMs` | `jobId` único; `nextRunAt` |

Índices criados explicitamente pela migração `repair-integration-indexes` (como no Smart Desk).

---

## 7. Relações

```text
Company 1─* Branch
Company 1─* Client 1─* Contact
Client 1─1(ativo) Lead 1─* LeadEvent ; Lead 1─* Quote *─1 Offer
Contact 1─1 Conversation 1─* Message ; Conversation 1─* ConversationEvent
Company 1─* Offer ; Company 1─* Campaign 1─* CampaignRecipient ; Campaign *─1 Offer
User *─* Company, User *─* Branch (por empresa) e User *─* Role: atribuição no Clerk (publicMetadata.zaturno)
```
