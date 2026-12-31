# Módulo: MCP do Zaturno (ZC-19)

Servidor **MCP** (Model Context Protocol) do app para agentes de IA (Claude, OpenCode…) lerem e operarem o CRM
**como a pessoa dona do token**: mesmas empresas, filiais, permissões, escopos (`filial`/`carteira`) e bloqueios
(termos pendentes, empresa pendente, hierarquia). Código em `src/features/mcp/`; rota `src/app/api/mcp/route.ts`.

## Token pessoal (Meu perfil › Acesso por agentes)

- Aba **"Acesso por agentes (MCP)"** em `/perfil` (`?aba=mcp`, `ProfileMcpTab`): só existe com
  `profile.api_token.view`; sem ela, `?aba=mcp` cai em Dados gerais. Mostra "Como conectar" (endereço
  `https://<host>/api/mcp` e exemplo de configuração, copiáveis) e a lista de tokens vigentes: nome, prefixo
  (`ztn_xxxxxxxx…`), acesso, domínios, criado em, último uso e validade.
- Com `profile.api_token.manage` (sensível): **Gerar token** (nome, acesso, domínios, validade), **Gerar outro**
  (o novo nasce com o nome e o escopo do atual; o atual é revogado primeiro, num update condicional, e só então o
  novo é criado — duas abas no mesmo token: a segunda recebe 404 sem criar token a mais) e **Revogar** (confirmação
  explícita; resposta otimista com reversão). O valor completo aparece **uma única vez**, no diálogo de criação.
- Vários tokens por pessoa (um por agente/dispositivo), até **10 ativos** (409 `TOKEN_LIMIT`).
- Escopo do token (vale no máximo o que a pessoa pode, nunca mais):
  - **Acesso**: `escrita` (leitura e escrita) ou `leitura` (só ferramentas de risco `read`);
  - **Domínios**: lista de `MCP_DOMAINS` (`src/features/mcp/constants.ts`); vazio = todos. O domínio `geral` está
    sempre liberado e só tem ferramentas sem dado de negócio (`conta_resumo`, `empresas_listar_minhas` e a
    documentação do app); membros e filiais da empresa ficam no domínio selecionável `equipe`. Menos domínios = lista de ferramentas menor, o que
    ajuda clientes MCP com teto de ferramentas.
- Validade: 30, 90 (padrão) ou 365 dias, ou sem expiração.
- Coleção `personal_api_tokens` (`PersonalApiToken`, global, sem `companyId`): `userId`, `authId`, `nome`,
  `prefixo`, `hash` (SHA-256, único), `acesso`, `dominios`, `expiraEm`, `ultimoUsoEm` (gravado no máximo a cada
  5 min), `revogadoEm`. O valor e o hash nunca vão para resposta de listagem, auditoria nem log.
- API (sessão, `withAuthRoute`): `GET /api/users/me/api-tokens` (`view`), `POST` (`manage`; corpo
  `personalTokenInputSchema`, devolve `{ token, item }`), `DELETE /api/users/me/api-tokens/{tokenId}` (`manage`;
  token de outra pessoa ou inexistente → 404). Durante "visualizar como", gerar e revogar respondem 403
  `VIEW_AS_READ_ONLY`; a lista é sempre do usuário real.
- Auditoria: entidade `TokenPessoal`, `CRIAR` (gerar) e `EXCLUIR` (revogar), com nome, prefixo, acesso, domínios e
  validade. Dado pessoal, sem tempo real (o cache do TanStack Query é invalidado na própria tela).

## Endpoint `POST /api/mcp`

- Transporte **Streamable HTTP sem estado**, respostas JSON (sem SSE): `initialize`, `ping`, `notifications/*`
  (HTTP 202), `tools/list` e `tools/call`, mensagem única ou lote (`src/features/mcp/protocol.ts`, copiado do
  servidor MCP do Opex). `GET`/`DELETE` → 405.
- `Authorization: Bearer ztn_…`. Rota pública no middleware (`/api/mcp`, padrão exato) e documentada na OpenAPI
  (`/api/docs`, esquema `personalToken`).

| Situação | HTTP | Erro JSON-RPC |
|---|---|---|
| Sem token, inválido ou dono inativo | 401 + `WWW-Authenticate: Bearer` | -32001 |
| Token revogado ou expirado | 403 | -32003 |
| Dono sem `profile.api_token.view` (perdeu a permissão) | 403 | -32003 |
| JSON inválido | 400 | -32700 |

- Tirar `profile.api_token.view` do perfil da pessoa desliga na hora todos os tokens dela; desativar a pessoa também
  (o perfil é relido a cada requisição).

### Como cada ferramenta age como a pessoa

1. A rota autentica o token e executa tudo dentro de `runWithTokenPrincipal` (`src/lib/auth/token-principal-store.ts`).
2. `loadRealAuthContext` (`src/lib/auth/server.ts`) lê o perfil do `authId` do token em vez da sessão do navegador,
   e o "visualizar como" é ignorado.
3. Cada ferramenta de rota (`routeTool`) chama **o handler da rota existente** (`route-invoker.ts`, sem rede), que
   aplica a mesma ordem da tela: autenticação → empresa pelo slug (404 genérica) → termos → empresa pendente →
   permissão (403) → escopo, além da validação Zod, da auditoria e do tempo real.
4. Em cada `tools/call` também são conferidos os termos e a empresa pendente (inclusive nas ferramentas sem rota).

- **Empresa**: as ferramentas de empresa aceitam `empresa` (slug). Omitido: a última empresa acessada (se ainda
  acessível), senão a única acessível; com várias, a ferramenta pede o slug e lista as disponíveis. Nenhuma
  ferramenta aceita `companyId`.
- **`tools/list`** mostra só o que o token (acesso e domínios) e a pessoa (qualquer uma das permissões da
  ferramenta) podem usar. Chamar uma ferramenta sem a permissão volta com `isError` e o 403 da rota (`FORBIDDEN`).
- Falhas voltam como resultado com `isError: true` e texto `CÓDIGO: mensagem` (`FORBIDDEN`, `NOT_FOUND`,
  `INVALID_INPUT`, `TOKEN_SCOPE`, `RATE_LIMITED`, `COMPANY_REQUIRED`, o `code` da rota…). Resultado acima de 60 mil
  caracteres é cortado com aviso para paginar.
- **Auditoria**: `recordAudit` grava `origem: { canal: "mcp", tokenId, tokenPrefixo, ferramenta }` em toda ação
  feita pelo MCP, e `loggerFor` inclui o mesmo marcador. Na tela de auditoria aparece o selo "via MCP · ztn_…" e a
  API aceita `origem=mcp` (ver `audit.md`).
- **Ações destrutivas** (`risco: "destructive"`, anotação `destructiveHint`): exclusões, abortar e descartar, o reset da conversa do contato, e todo
  **envio real pelo WhatsApp** — responder, reagir, reenviar e template no atendimento, iniciar conversa, enviar e
  reenviar cotação, enviar proposta, e aprovar, aprovar alteração, iniciar e retomar campanha (que disparam para o
  público). Elas exigem o argumento **`confirmar: true`** (o papel do diálogo de confirmação da tela): sem ele,
  `INVALID_INPUT` e nada é executado. O campo não vai para a rota espelhada.
- **Limite de uso**: 120 chamadas de ferramenta por minuto por token (`mcp_rate_buckets`, janela fixa com `$inc`,
  igual na Vercel e no Docker) → `RATE_LIMITED` com o tempo de espera. Se o contador falhar, a ferramenta não executa e
  volta `INTERNAL` genérico (sem a mensagem do banco).
- **Registro de chamadas** (`mcp_call_logs`, apagado após 30 dias): ferramenta, empresa, resultado, status, código e
  duração, sem argumentos nem resposta; mais uma linha Pino por chamada.

## Executor compartilhado com o Agente Assistente (ZC-20)

O executor das ferramentas (`executeTool`, `toolInputSchema`, `personCanUse`, `errorOutcome`) fica em
`src/features/mcp/server/tool-executor.ts`: o `/api/mcp` é só o adaptador JSON-RPC sobre ele e o **Agente Assistente**
é o segundo cliente (mesmas ferramentas, mesma execução pela rota espelhada; ver `assistant.md`). O principal do
`token-principal-store` é uma união: `mcp` (token) ou `assistente` (sessão de conversa), e a auditoria grava o canal.

**Schema de entrada em JSON Schema: regra única** (`toolJsonSchema`, `src/features/mcp/tool-json-schema.ts`). O
`tools/list` (`toolDescriptor`) e o turno do assistente convertem pela mesma função (`z.toJSONSchema` com
`io: "input"`):

- campo de data (`z.coerce.date()`, sem equivalente em JSON Schema) vira `{ type: "string", format: "date-time" }`
  com a descrição "Data e hora em ISO 8601" (a descrição própria do campo, quando houver, prevalece);
- outro tipo sem equivalente vira `{}`;
- a validação continua no Zod (`toolInputSchema(...).safeParse`), que converte a string ISO em `Date`.

Nunca entregue o Zod cru a quem converte com a regra padrão (ela lança em datas).

**Lista fechada visível no schema** (ZC-60): campo que só aceita alguns valores mostra a lista ao modelo. Prefira
`z.enum`/união de literais; quando o campo precisa de `z.coerce` ou `refine` (que o JSON Schema não mostra), declare
os valores com `.meta({ enum, description })` e repita-os na mensagem de erro. Exemplos: `porPagina` da tabela de
leads (25/50/100, ajustado ao mais próximo), `meses` das carteiras (3/6/12/24) e `uf` dos produtos (sigla ou `*`).
Depois de um `transform`, o Zod não leva o `default` ao JSON Schema de entrada: escreva o padrão na descrição.

## Conectar um cliente MCP

OpenCode (`opencode.json`):

```json
{ "mcp": { "zaturno": { "type": "remote", "url": "https://<host>/api/mcp", "headers": { "Authorization": "Bearer ztn_…" } } } }
```

Claude: conector personalizado com o mesmo endereço e o cabeçalho `Authorization`. Comece por `conta_resumo` e
`empresas_listar_minhas`.

## Documentação do app pelo MCP

`list_app_docs`, `read_app_doc` e `search_app_docs` (domínio `geral`) leem os Markdown de `aicontext/` a partir do
diretório do processo (`process.cwd()`): em dev, a raiz do repositório; na imagem Docker, `/app/aicontext` (cópia no
estágio runner do `Dockerfile`); na Vercel, pelo `outputFileTracingIncludes` do `next.config.ts`. Só `.md` dentro da
pasta (symlink para fora é recusado); pasta ausente → erro "Documentação do app indisponível…", nunca lista vazia.

## Ferramentas por domínio

Gerada do registro (`src/features/mcp/tools/index.ts`); o teste `__tests__/features/mcp/tools-registry.test.ts`
confere nomes, permissões, rotas e as exclusões. Toda ferramenta de envio diz na descrição que manda mensagem real
pelo WhatsApp.

### Geral (sempre liberado) (`geral`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `conta_resumo` | leitura | só o token | — |
| `empresas_listar_minhas` | leitura | só o token | — |
| `list_app_docs` | leitura | só o token | — |
| `read_app_doc` | leitura | só o token | — |
| `search_app_docs` | leitura | só o token | — |

### Membros e filiais da empresa (`equipe`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `empresa_membros_listar` | leitura | `clients.view`, `funnel.view`, `conversations.view`, `campaigns.view`, `dashboard.team` | `GET /api/{slug}/members` |
| `empresa_filiais_listar` | leitura | `clients.view`, `funnel.view`, `conversations.view`, `campaigns.view`, `offers.view`, `dashboard.view`, `quotes.view`, `portfolios.view` | `GET /api/{slug}/branches` |

### Dashboard (`dashboard`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `dashboard_minhas_filas` | leitura | `dashboard.view` | `GET /api/{slug}/dashboard/my-day` |
| `dashboard_meus_resultados` | leitura | `dashboard.view` | `GET /api/{slug}/dashboard/my-results` |
| `dashboard_minhas_metas_campanha` | leitura | `dashboard.view` | `GET /api/{slug}/dashboard/my-campaign-goals` |
| `dashboard_time` | leitura | `dashboard.team` | `GET /api/{slug}/dashboard/team` |
| `dashboard_resultados` | leitura | `dashboard.results` | `GET /api/{slug}/dashboard/results` |
| `dashboard_base` | leitura | `dashboard.base` | `GET /api/{slug}/dashboard/base` |
| `dashboard_campanhas` | leitura | `dashboard.campaigns` | `GET /api/{slug}/dashboard/campaigns` |
| `dashboard_relatorio_campanha` | leitura | `dashboard.campaign_report` | `GET /api/{slug}/dashboard/campaign-report` |
| `dashboard_agente_vendedor` | leitura | `sales_agent.view` | `GET /api/{slug}/dashboard/sales-agent` |
| `dashboard_agente_vendedor_sessoes` | leitura | `sales_agent.view` | `GET /api/{slug}/dashboard/sales-agent/sessions` |

### Meu dia (`meu_dia`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `meu_dia_quem_atender` | leitura | `my_day.view` | `GET /api/{slug}/my-day/who-to-serve` |

### Alertas (`alertas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `alertas_listar` | leitura | `alerts.view` | `GET /api/{slug}/alerts` |
| `alertas_resumo` | leitura | `alerts.view` | `GET /api/{slug}/alerts/summary` |
| `alertas_detalhar` | leitura | `alerts.view` | `GET /api/{slug}/alerts/{id}` |
| `alertas_resolver` | escrita | `alerts.resolve` | `POST /api/{slug}/alerts/{id}/resolve` |
| `alertas_ignorar` | escrita | `alerts.resolve` | `POST /api/{slug}/alerts/{id}/ignore` |

### Funil (`funil`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `funil_listar_leads` | leitura | `funnel.view` | `GET /api/{slug}/leads` |
| `funil_tabela_leads` | leitura | `funnel.view` | `GET /api/{slug}/leads/table` |
| `funil_eventos_lead` | leitura | `funnel.view` | `GET /api/{slug}/leads/{id}/events` |
| `funil_criar_lead` | escrita | `funnel.create` | `POST /api/{slug}/leads` |
| `funil_mover_lead` | escrita | `funnel.move`, `funnel.mark_lost`, `funnel.reopen` | `PATCH /api/{slug}/leads/{id}/move` |
| `funil_atribuir_lead` | escrita | `funnel.assign` | `PATCH /api/{slug}/leads/{id}/assign` |
| `funil_interesse_lead` | escrita | `funnel.move` | `PATCH /api/{slug}/leads/{id}/interest` |
| `funil_quadro_ler` | leitura | `funnel.view` | `GET /api/{slug}/funnel/board` |
| `funil_coluna_criar` | escrita | `funnel.columns.edit` | `POST /api/{slug}/funnel/columns` |
| `funil_coluna_editar` | escrita | `funnel.columns.edit` | `PATCH /api/{slug}/funnel/columns/{key}` |
| `funil_colunas_reordenar` | escrita | `funnel.columns.edit` | `PUT /api/{slug}/funnel/columns/order` |
| `funil_coluna_excluir` | destrutiva (sob confirmação) | `funnel.columns.edit` | `DELETE /api/{slug}/funnel/columns/{key}` |
| `funil_automacoes_editar` | escrita | `funnel.columns.edit` | `PUT /api/{slug}/funnel/automations` |
| `funil_quadro_restaurar` | destrutiva (sob confirmação) | `funnel.columns.edit` | `POST /api/{slug}/funnel/restore` |

As etapas são chaves do quadro de cada empresa (ZC-29): as ferramentas de lead e de campanha aceitam a
chave da coluna sem mudança própria (chave inexistente → 400 `COLUMN_NOT_FOUND`), e a orientação é
chamar `funil_quadro_ler` antes de mover, criar ou filtrar por etapa. Ver `funnel.md`, "Quadro
configurável".

### Clientes (`clientes`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `clientes_listar` | leitura | `clients.view` | `GET /api/{slug}/clients` |
| `clientes_detalhar` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}` |
| `clientes_criar` | escrita | `clients.edit` | `POST /api/{slug}/clients` |
| `clientes_editar` | escrita | `clients.edit` | `PATCH /api/{slug}/clients/{id}` |
| `clientes_trocar_filial` | escrita | `clients.branch.edit` | `PATCH /api/{slug}/clients/{id}/branch` |
| `clientes_historico` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}/history` |
| `clientes_campos_personalizados` | leitura | `clients.view` | `GET /api/{slug}/clients/custom-fields` |
| `clientes_bolsao` | leitura | `clients.view` | `GET /api/{slug}/clients/bolsao` |
| `clientes_minha_carteira` | leitura | `clients.portfolio` | `GET /api/{slug}/clients/portfolio` |
| `clientes_situacao_fonte` | leitura | só o token | `GET /api/{slug}/clients/source-status` |
| `clientes_registrar_opt_out` | escrita | `conversations.opt_out` | `POST /api/{slug}/clients/{id}/opt-out` |
| `clientes_contato_criar` | escrita | `clients.edit` | `POST /api/{slug}/clients/{id}/contacts` |
| `clientes_contato_editar` | escrita | `clients.edit` | `PATCH /api/{slug}/clients/{id}/contacts/{contactId}` |
| `clientes_contato_excluir` | **destrutiva** (`confirmar: true`) | `clients.edit` | `DELETE /api/{slug}/clients/{id}/contacts/{contactId}` |
| `clientes_vincular_contato` | escrita | `clients.edit` | `POST /api/{slug}/contacts/{contactId}/link` |
| `clientes_memoria_criar` | escrita | `clients.memories` | `POST /api/{slug}/clients/{id}/memories` |
| `clientes_memoria_excluir` | **destrutiva** (`confirmar: true`) | `clients.memories` | `DELETE /api/{slug}/clients/{id}/memories/{memoryId}` |
| `clientes_memoria_restaurar` | escrita | `clients.memories` | `POST /api/{slug}/clients/{id}/memories/{memoryId}/restore` |
| `clientes_memorias_contato_listar` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}/contact-memories` (`arquivadas: true` → `?arquivadas=true`, as 5 arquivadas mais recentes) |
| `clientes_memoria_contato_editar` | escrita | `conversations.contact_memories` | `PATCH /api/{slug}/clients/{id}/contact-memories/{memoryId}` |
| `clientes_memoria_contato_excluir` | **destrutiva** (`confirmar: true`) | `conversations.contact_memories` | `DELETE /api/{slug}/clients/{id}/contact-memories/{memoryId}` |
| `clientes_memoria_contato_restaurar` | escrita | `conversations.contact_memories` | `POST /api/{slug}/clients/{id}/contact-memories/{memoryId}/restore` |
| `clientes_localizacao_obter` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}/location` |
| `clientes_localizacao_atualizar` | escrita | `clients.edit` | `PUT /api/{slug}/clients/{id}/location` |
| `clientes_painel_compras` | leitura | `clients.purchases.view` | `GET /api/{slug}/clients/{id}/paineis/compras` |
| `clientes_painel_resumo` | leitura | `clients.purchases.view` | `GET /api/{slug}/clients/{id}/paineis/resumo` |
| `clientes_painel_credito` | leitura | `clients.credit.view` | `GET /api/{slug}/clients/{id}/paineis/credito` |
| `clientes_painel_frota` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}/paineis/frota` |
| `clientes_documentos` | leitura | `proposals.view`, `quotes.view` | `GET /api/{slug}/clients/{id}/documents` |
| `clientes_classificador` | leitura | `clients.view` | `GET /api/{slug}/clients/{id}/classificador` |

### Carteiras (`carteiras`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `carteiras_clientes_listar` | leitura | `portfolios.view` | `GET /api/{slug}/portfolios/clients` (filtros da tela, inclusive "Comprou o produto": `produtos` + `meses` 3/6/12/24, devolvendo `compraProduto` e `historicoCompras`) |
| `carteiras_vendedores` | leitura | `portfolios.view` | `GET /api/{slug}/portfolios/sellers` |
| `carteiras_pendencias` | leitura | `portfolios.view` | `GET /api/{slug}/portfolios/pending` |
| `carteiras_coberturas_listar` | leitura | `portfolios.view` | `GET /api/{slug}/portfolios/coverages` |
| `carteiras_cobertura_previa` | leitura | `portfolios.coverage` | `POST /api/{slug}/portfolios/coverages/preview` |
| `carteiras_cobertura_criar` | escrita | `portfolios.coverage` | `POST /api/{slug}/portfolios/coverages` |
| `carteiras_cobertura_encerrar` | escrita | `portfolios.coverage` | `POST /api/{slug}/portfolios/coverages/{id}/end` |
| `carteiras_pedidos_listar` | leitura | `clients.portfolio.request`, `clients.portfolio.request_more` | `GET /api/{slug}/portfolio-requests` |
| `carteiras_pedido_criar` | escrita | `clients.portfolio.request` | `POST /api/{slug}/portfolio-requests` |
| `carteiras_pedido_mais_clientes` | escrita | `clients.portfolio.request_more` | `POST /api/{slug}/portfolio-requests/more` |
| `carteiras_pedido_cidades` | leitura | `clients.portfolio.request_more` | `GET /api/{slug}/portfolio-requests/cities` |
| `carteiras_pedido_aprovar` | escrita | `portfolios.requests.decide` | `POST /api/{slug}/portfolio-requests/{id}/approve` |
| `carteiras_pedido_recusar` | escrita | `portfolios.requests.decide` | `POST /api/{slug}/portfolio-requests/{id}/reject` |
| `carteiras_pedido_atender` | escrita | `portfolios.requests.decide` | `POST /api/{slug}/portfolio-requests/{id}/fulfill` |

### Tarefas e Agenda (`agenda`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `tarefas_listar` | leitura | `agenda.own` | `GET /api/{slug}/tasks` |
| `tarefas_detalhar` | leitura | `agenda.own` | `GET /api/{slug}/tasks/{id}` |
| `tarefas_criar` | escrita | `agenda.own` | `POST /api/{slug}/tasks` |
| `tarefas_editar` | escrita | `agenda.own` | `PATCH /api/{slug}/tasks/{id}` |
| `tarefas_concluir` | escrita | `agenda.own` | `POST /api/{slug}/tasks/{id}/complete` |
| `tarefas_reabrir` | escrita | `agenda.own` | `POST /api/{slug}/tasks/{id}/reopen` |
| `tarefas_adiar` | escrita | `agenda.own` | `POST /api/{slug}/tasks/{id}/postpone` |
| `tarefas_cancelar` | escrita | `agenda.own` | `POST /api/{slug}/tasks/{id}/cancel` |
| `tarefas_repassar` | escrita | `agenda.team` | `POST /api/{slug}/tasks/{id}/reassign` |
| `compromissos_listar` | leitura | `agenda.own` | `GET /api/{slug}/appointments` |
| `compromissos_criar` | escrita | `agenda.own` | `POST /api/{slug}/appointments` |
| `compromissos_editar` | escrita | `agenda.own` | `PATCH /api/{slug}/appointments/{id}` |
| `compromissos_reagendar` | escrita | `agenda.own` | `POST /api/{slug}/appointments/{id}/reschedule` |
| `compromissos_cancelar` | escrita | `agenda.own` | `POST /api/{slug}/appointments/{id}/cancel` |
| `compromissos_repassar` | escrita | `agenda.team` | `POST /api/{slug}/appointments/{id}/reassign` |
| `compromissos_tipos_listar` | leitura | `agenda.own`, `settings.portfolio.view` | `GET /api/{slug}/settings/appointment-types` |

### Visitas (`visitas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `visitas_listar` | leitura | `visits.view` | `GET /api/{slug}/visits` |
| `visitas_detalhar` | leitura | `visits.view` | `GET /api/{slug}/visits/{id}` |
| `visitas_configuracao` | leitura | `visits.view` | `GET /api/{slug}/visits/config` |
| `visitas_atual` | leitura | `visits.checkin` | `GET /api/{slug}/visits/current` |

### Cotações (`cotacoes`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `cotacoes_listar` | leitura | `quotes.view` | `GET /api/{slug}/leads/{id}/quotes` |
| `cotacoes_criar` | escrita | `quotes.edit` | `POST /api/{slug}/leads/{id}/quotes` |
| `cotacoes_editar` | escrita | `quotes.edit` | `PATCH /api/{slug}/leads/{id}/quotes/{quoteId}` |
| `cotacoes_cancelar` | escrita | `quotes.edit` | `POST /api/{slug}/leads/{id}/quotes/{quoteId}/cancel` |
| `cotacoes_reprecificar_previa` | leitura | `quotes.edit` | `GET /api/{slug}/leads/{id}/quotes/{quoteId}/reprice` |
| `cotacoes_reprecificar` | escrita | `quotes.edit` | `POST /api/{slug}/leads/{id}/quotes/{quoteId}/reprice` |
| `cotacoes_catalogo` | leitura | `quotes.edit` | `GET /api/{slug}/leads/{id}/quotes/catalog` |
| `cotacoes_credito` | leitura | `quotes.view` | `GET /api/{slug}/leads/{id}/quotes/credit` |
| `cotacoes_ofertas_cotaveis` | leitura | `quotes.edit` | `GET /api/{slug}/offers/quotable` |
| `cotacoes_enviar` | **destrutiva** (`confirmar: true`) | `quotes.send` | `POST /api/{slug}/leads/{id}/quotes/{quoteId}/send` |
| `cotacoes_reenviar` | **destrutiva** (`confirmar: true`) | `quotes.send` | `POST /api/{slug}/leads/{id}/quotes/{quoteId}/sends/{sendId}/resend` |

### Propostas (`propostas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `propostas_listar` | leitura | `proposals.view` | `GET /api/{slug}/leads/{id}/proposals` |
| `propostas_contexto` | leitura | `proposals.create` | `GET /api/{slug}/leads/{id}/proposals/context` |
| `propostas_modelos` | leitura | `proposals.create` | `GET /api/{slug}/leads/{id}/proposals/templates` |
| `propostas_revalidacao` | leitura | `proposals.create` | `GET /api/{slug}/leads/{id}/proposals/revalidation` |
| `propostas_gerar` | escrita | `proposals.create` | `POST /api/{slug}/leads/{id}/proposals` |
| `propostas_registrar_resultado` | escrita | `proposals.create` | `POST /api/{slug}/leads/{id}/proposals/{proposalId}/result` |
| `propostas_desfazer_resultado` | escrita | `proposals.create` | `DELETE /api/{slug}/leads/{id}/proposals/{proposalId}/result` |
| `propostas_destinatarios` | leitura | `proposals.send` | `GET /api/{slug}/leads/{id}/proposals/recipients` |
| `propostas_enviar` | **destrutiva** (`confirmar: true`) | `proposals.send` | `POST /api/{slug}/leads/{id}/proposals/{proposalId}/send` |

### Atendimento (`atendimento`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `atendimento_conversas_listar` | leitura | `conversations.view` | `GET /api/{slug}/conversations` |
| `atendimento_conversa_detalhar` | leitura | `conversations.view` | `GET /api/{slug}/conversations/{id}` |
| `atendimento_linha_do_tempo` | leitura | `conversations.view` | `GET /api/{slug}/conversations/{id}/timeline` |
| `atendimento_bolsao_contagem` | leitura | `conversations.bolsao` | `GET /api/{slug}/conversations/bolsao` |
| `atendimento_conversa_campanha` | leitura | `conversations.view` | `GET /api/{slug}/conversations/{id}/campaign` |
| `atendimento_agente_status` | leitura | `conversations.view` | `GET /api/{slug}/conversations/{id}/agent` |
| `atendimento_responder` | **destrutiva** (`confirmar: true`) | `conversations.reply` | `POST /api/{slug}/conversations/{id}/messages` |
| `atendimento_enviar_template` | **destrutiva** (`confirmar: true`) | `conversations.send_template` | `POST /api/{slug}/conversations/{id}/messages` |
| `atendimento_reagir` | **destrutiva** (`confirmar: true`) | `conversations.reply` | `POST /api/{slug}/conversations/{id}/messages/{messageId}/reaction` |
| `atendimento_reenviar_mensagem` | **destrutiva** (`confirmar: true`) | `conversations.reply`, `conversations.send_template` | `POST /api/{slug}/conversations/{id}/messages/{messageId}/retry` |
| `atendimento_marcar_lida` | escrita | `conversations.view` | `POST /api/{slug}/conversations/{id}/read` |
| `atendimento_assumir` | escrita | `conversations.take` | `POST /api/{slug}/conversations/{id}/take` |
| `atendimento_devolver` | escrita | `conversations.take` | `POST /api/{slug}/conversations/{id}/release` |
| `atendimento_devolver_ao_agente` | escrita | `conversations.take` | `POST /api/{slug}/conversations/{id}/agent-return` |
| `atendimento_atribuir` | escrita | `conversations.assign` | `POST /api/{slug}/conversations/{id}/assign` |
| `atendimento_vendedores_elegiveis` | leitura | `conversations.assign` | `POST /api/{slug}/conversations/assignable-sellers` |
| `atendimento_templates_listar` | leitura | `conversations.send_template` | `GET /api/{slug}/conversations/whatsapp-templates` |
| `atendimento_templates_enviaveis_listar` | leitura | `conversations.send_template` | `GET /api/{slug}/conversations/templates` |
| `atendimento_iniciar_conversa` | **destrutiva** (`confirmar: true`) | `conversations.send_template` | `POST /api/{slug}/contacts/{contactId}/conversation` |
| `atendimento_abrir_conversa_whatsapp_web` | escrita | `conversations.reply` | `POST /api/{slug}/contacts/{contactId}/conversation/open` (ZC-47: abre a conversa numa instância de WhatsApp Web, sem template; a primeira mensagem vai por `atendimento_responder`) |
| `atendimento_conversa_reset_opcoes` | leitura | `conversations.reset` | `GET /api/{slug}/contacts/{contactId}/conversation/reset` (ZC-42: se é preciso escolher o número, os números em que o contato tem conversa + "todos" e quantas memórias ele tem; lida antes do reset) |
| `atendimento_conversa_resetar` | **destrutiva** (`confirmar: true`) | `conversations.reset` | `POST /api/{slug}/contacts/{contactId}/conversation/reset` com `{ contactId, numero?, apagarMemorias? }` (ZC-42: apaga mensagens, pílulas, sessões e arquivos das conversas do contato — de todos os números ou do escolhido — e as memórias do Agente Atendente quando é o último número com histórico ou a pessoa escolhe; 422 `WHATSAPP_NUMBER_REQUIRED`/`MEMORY_CHOICE_REQUIRED`; ver `conversations.md`) |

`whatsapp_numeros_envio_listar` aceita `canal` (`meta` | `web`) e cada número traz `canal`, `conexao` e `selecionavel`;
`atendimento_conversa_detalhar` mostra `numero.canal` (ZC-47).

#### WhatsApp Web (`configuracoes`, ZC-47)

Espelham `/api/{slug}/settings/whatsapp/web/instances/**` (`src/features/mcp/tools/whatsapp-web.ts`), sem segredo e
com o vocabulário "WhatsApp Web". R3: as mesmas chaves dos números da Meta.

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `configuracoes_whatsapp_web_instancias` | leitura | `settings.whatsapp.view` | `GET …/instances` (instâncias, disponibilidade e uso do plano) |
| `configuracoes_whatsapp_web_instancia_criar` | escrita | `settings.whatsapp.edit` | `POST …/instances` |
| `configuracoes_whatsapp_web_instancia_conectar` | escrita | `settings.whatsapp.edit` | `POST …/{id}/connect` (pareamento devolve o código; QR só na tela, a ferramenta orienta abrir `/whatsapp/web?instancia={id}`) |
| `configuracoes_whatsapp_web_instancia_renomear` | escrita | `settings.whatsapp.edit` | `PUT …/{id}` |
| `configuracoes_whatsapp_web_instancia_reiniciar` | escrita | `settings.whatsapp.edit` | `POST …/{id}/restart` |
| `configuracoes_whatsapp_web_instancia_ativar` | **destrutiva** | `settings.whatsapp.select` | `PUT …/{id}/active` |
| `configuracoes_whatsapp_web_instancia_desconectar` | **destrutiva** | `settings.whatsapp.edit` | `POST …/{id}/logout` |
| `configuracoes_whatsapp_web_instancia_excluir` | **destrutiva** | `settings.whatsapp.edit` | `DELETE …/{id}` |
| `configuracoes_whatsapp_web_instancia_sincronizar_historico` | escrita | `settings.whatsapp.edit` | `POST …/{id}/history-sync` |
| `configuracoes_whatsapp_web_instancia_confirmacao_leitura_salvar` | escrita | `settings.whatsapp.edit` | `PUT …/{id}/read-receipt` |
| `configuracoes_whatsapp_web_instancia_resposta_celular_salvar` | escrita | `settings.whatsapp.edit` | `PUT …/{id}/phone-reply` (R4) |
| `configuracoes_whatsapp_web_instancia_leads_salvar` | escrita | `settings.whatsapp.edit` | `PUT …/{id}/leads` (R5) |

### Agente Classificador (`classificador`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `classificador_oportunidades` | leitura | `classificador.opportunities` | `GET /api/{slug}/classificador/opportunities` |
| `classificador_resultados` | leitura | `classificador.results` | `GET /api/{slug}/classificador/results` |
| `classificador_status` | leitura | só o token | `GET /api/{slug}/classificador/status` |

### Agente Garimpeiro (`garimpeiro`, ZC-50)

Espelha `/api/{slug}/settings/garimpeiro/**` (a aba global `/ai/garimpeiro/**` fica fora). Nenhuma cria acesso.

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `garimpeiro_config_ler` | leitura | `garimpeiro.view` | `GET /api/{slug}/settings/garimpeiro` |
| `garimpeiro_config_alterar` | escrita | `garimpeiro.configure` | `PATCH /api/{slug}/settings/garimpeiro` |
| `garimpeiro_situacao_alterar` | destrutiva | `garimpeiro.configure` | `POST …/garimpeiro/toggle` |
| `garimpeiro_criterio_criar` | escrita | `garimpeiro.configure` | `POST …/garimpeiro/criteria` |
| `garimpeiro_criterio_alterar` | escrita | `garimpeiro.configure` | `PATCH …/garimpeiro/criteria/{criterionId}` |
| `garimpeiro_criterio_excluir` | destrutiva | `garimpeiro.configure` | `DELETE …/garimpeiro/criteria/{criterionId}` |
| `garimpeiro_criterios_ordenar` | escrita | `garimpeiro.configure` | `PUT …/garimpeiro/criteria/order` |
| `garimpeiro_motivos_listar` | leitura | `garimpeiro.view` | `GET …/garimpeiro/reasons?arquivados=1` |
| `garimpeiro_motivo_criar` (ZC-52) | escrita | `garimpeiro.configure` | `POST …/garimpeiro/reasons` (`{ texto }`; repetido → 409 `REASON_ALREADY_EXISTS`) |
| `garimpeiro_motivo_alterar` | escrita | `garimpeiro.configure` | `PATCH …/garimpeiro/reasons/{reasonId}` (`{ texto?, arquivado? }`) |
| `garimpeiro_desqualificados_listar` | leitura | `garimpeiro.view` | `GET …/garimpeiro/disqualified` |
| `garimpeiro_execucoes_listar` | leitura | `garimpeiro.view` | `GET …/garimpeiro/runs` |
| `garimpeiro_execucao_detalhar` | leitura | `garimpeiro.view` | `GET …/garimpeiro/runs/{runId}` |

- `garimpeiro_motivo_criar` grava o texto como veio (sem a redação da IA). Mudança de contrato da ZC-52 em
  `garimpeiro_motivo_alterar`: `arquivado` passou a ser opcional e entrou `texto` (ao menos um dos dois; quem só
  arquiva continua funcionando). Editar o texto atualiza os leads já barrados.
- No domínio funil, `funil_desqualificar_lead` (escrita, `funnel.move`/`funnel.mark_lost`,
  `POST /api/{slug}/leads/{id}/disqualify`).

### Campanhas (`campanhas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `campanhas_listar` | leitura | `campaigns.view`, `funnel.view`, `dashboard.campaigns` | `GET /api/{slug}/campaigns` |
| `campanhas_detalhar` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/{id}` |
| `campanhas_criar` | escrita | `campaigns.edit` | `POST /api/{slug}/campaigns` |
| `campanhas_editar` | escrita | `campaigns.edit` | `PATCH /api/{slug}/campaigns/{id}` |
| `campanhas_metas_listar` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/{id}/goals` |
| `campanhas_meta_editar` | escrita | `campaigns.edit` | `PATCH /api/{slug}/campaigns/{id}/goals/{goalTypeId}` |
| `campanhas_destinatarios` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/{id}/recipients` |
| `campanhas_clientes` | leitura | `campaigns.clients` | `GET /api/{slug}/campaigns/{id}/clients` |
| `campanhas_previa_publico` | leitura | `campaigns.edit` | `POST /api/{slug}/campaigns/audience-preview` |
| `campanhas_publicos_prontos` | leitura | `campaigns.edit` | `POST /api/{slug}/campaigns/ready-audiences` |
| `campanhas_clientes_publico` | leitura | `campaigns.edit`, `campaigns.view` | `POST /api/{slug}/campaigns/audience-clients` |
| `campanhas_previa_agenda` | leitura | `campaigns.view` | `POST /api/{slug}/campaigns/{id}/schedule-preview` |
| `campanhas_limite_canal` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/channel-limit` (`numero` opcional) |
| `campanhas_alocacao_opcoes` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/allocation-options` (ZC-90: `agente.disponivel` e `motivo`) |
| `campanhas_custo_real` | leitura | `dashboard.campaigns.costs` | `GET /api/{slug}/campaigns/{id}/cost` (ZC-37) |
| `campanhas_templates_whatsapp` | leitura | `campaigns.view` | `GET /api/{slug}/campaigns/whatsapp-templates` |
| `campanhas_categorias_produto` | leitura | `campaigns.edit`, `campaigns.view`, `settings.audiences.edit` | `GET /api/{slug}/campaigns/product-categories` |
| `campanhas_campos_cliente` | leitura | `campaigns.edit`, `campaigns.view`, `settings.audiences.edit` | `GET /api/{slug}/campaigns/client-fields` (campos de lista do cliente para `filtros.camposCliente`, ZC-87) |
| `campanhas_sugestoes_cidade` | leitura | `campaigns.edit` | `GET /api/{slug}/campaigns/city-suggestions` |
| `campanhas_demanda_estoque` | leitura | `campaigns.view` | `POST /api/{slug}/campaigns/stock-demand` |
| `campanhas_submeter` | escrita | `campaigns.submit` | `POST /api/{slug}/campaigns/{id}/submit` |
| `campanhas_retirar` | escrita | `campaigns.submit` | `POST /api/{slug}/campaigns/{id}/withdraw` |
| `campanhas_aprovar` | **destrutiva** (`confirmar: true`) | `campaigns.approve` | `POST /api/{slug}/campaigns/{id}/approve` |
| `campanhas_devolver` | escrita | `campaigns.approve` | `POST /api/{slug}/campaigns/{id}/return` |
| `campanhas_alteracao_submeter` | escrita | `campaigns.submit` | `POST /api/{slug}/campaigns/{id}/change` |
| `campanhas_alteracao_descartar` | **destrutiva** (`confirmar: true`) | `campaigns.submit` | `DELETE /api/{slug}/campaigns/{id}/change` |
| `campanhas_alteracao_aprovar` | **destrutiva** (`confirmar: true`) | `campaigns.approve` | `POST /api/{slug}/campaigns/{id}/change/approve` |
| `campanhas_alteracao_devolver` | escrita | `campaigns.approve` | `POST /api/{slug}/campaigns/{id}/change/return` |
| `campanhas_iniciar` | **destrutiva** (`confirmar: true`) | `campaigns.dispatch` | `POST /api/{slug}/campaigns/{id}/start` |
| `campanhas_pausar` | escrita | `campaigns.dispatch` | `POST /api/{slug}/campaigns/{id}/pause` |
| `campanhas_retomar` | **destrutiva** (`confirmar: true`) | `campaigns.dispatch` | `POST /api/{slug}/campaigns/{id}/resume` |
| `campanhas_concluir` | escrita | `campaigns.dispatch` | `POST /api/{slug}/campaigns/{id}/complete` |
| `campanhas_abortar` | **destrutiva** (`confirmar: true`) | `campaigns.abort` | `POST /api/{slug}/campaigns/{id}/abort` |

### Produtos (`produtos`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `produtos_listar` | leitura | `products.view` | `GET /api/{slug}/products` |
| `produtos_detalhar` | leitura | `products.view` | `GET /api/{slug}/products/{id}` |
| `produtos_opcoes` | leitura | `products.view`, `offers.view`, `portfolios.view` (filtro "Comprou o produto" das carteiras) | `GET /api/{slug}/products/options` |
| `produtos_campos_personalizados` | leitura | `products.view` | `GET /api/{slug}/products/custom-fields` |
| `produtos_criar` | escrita | `products.edit` | `POST /api/{slug}/products` |
| `produtos_editar` | escrita | `products.edit` | `PUT /api/{slug}/products/{id}` |
| `produtos_excluir` | **destrutiva** (`confirmar: true`) | `products.edit` | `DELETE /api/{slug}/products/{id}` |
| `produtos_precos_definir` | escrita | `products.edit` | `PUT /api/{slug}/products/{id}/prices` |
| `produtos_precos_remover` | **destrutiva** (`confirmar: true`) | `products.edit` | `DELETE /api/{slug}/products/{id}/prices` |
| `produtos_ofertas_listar` | leitura | `offers.view` | `GET /api/{slug}/products/{id}/offers` |
| `produtos_oferta_criar` | escrita | `offers.edit` | `POST /api/{slug}/products/{id}/offers` |
| `produtos_oferta_incluir` | escrita | `offers.edit` | `POST /api/{slug}/products/{id}/offers/{offerId}` |
| `produtos_oferta_editar` | escrita | `offers.edit` | `PUT /api/{slug}/products/{id}/offers/{offerId}` |
| `produtos_oferta_excluir` | **destrutiva** (`confirmar: true`) | `offers.edit` | `DELETE /api/{slug}/products/{id}/offers/{offerId}` |
| `produtos_condicoes_pagamento` | leitura | `settings.products.view`, `products.view` | `GET /api/{slug}/settings/payment-conditions` |

### Estoque (`estoque`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `estoque_listar` | leitura | `stock.view` | `GET /api/{slug}/stock` |
| `estoque_consultar` | leitura | `stock.view` | `GET /api/{slug}/stock/lookup` |
| `estoque_produto` | leitura | `stock.view` | `GET /api/{slug}/products/{id}/stock` |
| `estoque_configuracao` | leitura | `stock.view` | `GET /api/{slug}/stock/settings` |

### Ofertas (`ofertas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `ofertas_listar` | leitura | `offers.view` | `GET /api/{slug}/offers` |
| `ofertas_detalhar` | leitura | `offers.view` | `GET /api/{slug}/offers/{id}` |
| `ofertas_criar` | escrita | `offers.edit` | `POST /api/{slug}/offers` |
| `ofertas_editar` | escrita | `offers.edit` | `PUT /api/{slug}/offers/{id}` |
| `ofertas_ativar` | escrita | `offers.edit` | `PATCH /api/{slug}/offers/{id}/active` |
| `ofertas_excluir` | **destrutiva** (`confirmar: true`) | `offers.edit` | `DELETE /api/{slug}/offers/{id}` |

### Configurações (`configuracoes`)

Leitura (`configuracoes.ts`), escrita (`configuracoes-edicao.ts`, ZC-28) e configuração dos agentes (`agentes.ts`, ZC-28),
todas no mesmo domínio. **Mudança de contrato (ZC-28):** o rótulo do domínio passou de "Configurações (leitura)" para
"Configurações", e **tokens já emitidos com esse domínio e acesso de escrita passam a gravar configurações** (decisão do
dono). Quem quiser só leitura emite o token em modo leitura.

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `configuracoes_alertas` | leitura | `settings.alerts.view` | `GET /api/{slug}/settings/alerts` |
| `configuracoes_dashboards` | leitura | `settings.dashboards.view` | `GET /api/{slug}/settings/dashboards` |
| `configuracoes_metas` | leitura | `settings.goals.view`, `campaigns.edit`, `campaigns.view` | `GET /api/{slug}/settings/goal-types` |
| `configuracoes_campos_cliente` | leitura | `settings.clientprofile.view` | `GET /api/{slug}/settings/custom-fields` |
| `configuracoes_campos_produto` | leitura | `settings.products.view` | `GET /api/{slug}/settings/products/custom-fields` |
| `configuracoes_situacao_compra` | leitura | `settings.clientprofile.view` | `GET /api/{slug}/settings/purchase-status` |
| `configuracoes_perfil_compra` | leitura | `settings.clientprofile.view` | `GET /api/{slug}/settings/purchase-profile` |
| `configuracoes_carteira_devolucao` | leitura | `settings.portfolio.view` | `GET /api/{slug}/settings/portfolio-return` |
| `configuracoes_carteira_importancia` | leitura | `settings.portfolio.view` | `GET /api/{slug}/settings/portfolio-importance` |
| `configuracoes_resumo_matinal` | leitura | `settings.portfolio.view` | `GET /api/{slug}/settings/morning-summary` |
| `configuracoes_visitas` | leitura | `settings.portfolio.view` | `GET /api/{slug}/settings/visits` |
| `configuracoes_vendas_preferencias` | leitura | `settings.sales.view` | `GET /api/{slug}/settings/sales-preferences` |
| `configuracoes_modelos_proposta` | leitura | `settings.sales.view` | `GET /api/{slug}/settings/proposal-templates` |
| `configuracoes_categorias_proposta` | leitura | `settings.sales.view` | `GET /api/{slug}/settings/proposal-categories` |
| `configuracoes_fontes_dados` | leitura | `settings.datasources.view` | `GET /api/{slug}/settings/data-sources` |
| `configuracoes_templates_whatsapp` | leitura | `settings.whatsapp.view` | `GET /api/{slug}/settings/whatsapp/templates` |
| `configuracoes_whatsapp_custos` (ZC-45) | leitura | `settings.whatsapp.costs.view` | `GET /api/{slug}/settings/whatsapp/costs` (estimado por origem/categoria e limites) |
| `configuracoes_whatsapp_custo_real` (ZC-45) | leitura | `settings.whatsapp.costs.view` | `GET /api/{slug}/settings/whatsapp/costs/real` |
| `configuracoes_whatsapp_limite_definir` (ZC-45) | **destrutiva** (confirmação; pode bloquear envios) | `settings.whatsapp.costs.edit` | `PUT /api/{slug}/settings/whatsapp/costs/limits` |
| `whatsapp_precos_ler` (ZC-45) | leitura | `integrations.meta.view` | `custom` → `getPricingTable` (rotas `/integrations/*` seguem proibidas para ferramenta de rota) |
| `whatsapp_precos_salvar` (ZC-45) | **destrutiva** (muda o custo de todas as empresas) | `integrations.meta.edit` | `custom` → `savePricing`, o mesmo serviço da tela, auditado com a origem |

A configuração do alerta de custo entra por `configuracoes_alertas` / `configuracoes_alertas_salvar` (tipo
`custo_whatsapp` com `config`; ausente no corpo, mantém o gravado).
No assistente, o cartão de confirmação de `configuracoes_whatsapp_limite_definir` informa quais envios serão afetados
ao salvar se o limite já estiver atingido, ou avisa que não foi possível conferir o consumo atual.

#### Escrita das configurações (ZC-28)

Edição parcial (`*_editar`) muda só os campos enviados: os schemas de edição de meta, público pronto e campo
personalizado (inclusive `usos` e `apresentacao`) não têm `.default()`, então um campo ausente nunca reativa, apaga a
descrição ou desliga um uso. A tela, que envia o formulário inteiro, não muda.

Cada ferramenta espelha a rota da tela: a rota resolve a empresa (404), confere a permissão (403), valida com o schema da
feature e audita com antes/depois e a origem (`mcp` ou `assistente`). O retorno é o estado salvo; a descrição orienta o
modelo a ler antes, propor a mudança e confirmar com a pessoa, citando a aba da tela (`/{empresa}/configuracoes?secao=…`).

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `configuracoes_whatsapp_numeros` | leitura | `settings.whatsapp.view` | `GET …/settings/whatsapp/numbers` (ZC-37; ativos primeiro; segredos só como `accessTokenConfigurado`/`appSecretConfigurado`) |
| `configuracoes_whatsapp_numero_cadastrar` | **destrutiva** | `settings.whatsapp.edit` | `POST …/settings/whatsapp/numbers` (segredos: `accessToken`, `appSecret`, `twoStepPin`; mesmo número na empresa → 409 `NUMBER_ALREADY_REGISTERED`; acima do plano → `PLAN_LIMIT_REACHED`) |
| `configuracoes_whatsapp_numero_alterar` | **destrutiva** | `settings.whatsapp.edit` | `PUT …/settings/whatsapp/numbers/{numeroId}` (mesmos segredos; WABA e Phone ID não mudam) |
| `configuracoes_whatsapp_numero_remover` | **destrutiva** | `settings.whatsapp.edit` | `DELETE …/settings/whatsapp/numbers/{numeroId}` |
| `configuracoes_whatsapp_numero_ativar` | **destrutiva** | `settings.whatsapp.select` | `PUT …/settings/whatsapp/numbers/{numeroId}/active` |
| `configuracoes_whatsapp_numero_atualizar` | escrita | `settings.whatsapp.view` | `POST …/settings/whatsapp/numbers/{numeroId}/refresh` |
| `configuracoes_whatsapp_confirmacao_leitura_salvar` | escrita | `settings.whatsapp.edit` | `PUT …/settings/whatsapp/numbers/{numeroId}/read-receipt` |
| `configuracoes_whatsapp_template_criar` · `_editar` | escrita | `settings.whatsapp.templates` | `POST …/whatsapp/templates`, `PUT …/whatsapp/templates/{templateId}` (`numeroId` opcional; vai para análise da Meta; mídia só pela tela) |
| `configuracoes_whatsapp_template_excluir` | **destrutiva** | `settings.whatsapp.templates` | `DELETE …/whatsapp/templates/{templateId}` (`numeroId` opcional) |
| `configuracoes_envio_documentos` · `_salvar` | leitura · escrita | `settings.sales.view` · `settings.sales.preferences.edit` | `GET/PUT …/settings/document-sending` (número de envio de propostas e cotações e a regra) |
| `configuracoes_fontes_dados_trocar` | escrita | `settings.datasources.manage` | `PUT …/settings/data-sources/{entidade}` |
| `configuracoes_campos_cliente_criar` · `_editar` · `_ordenar` | escrita | `settings.clientprofile.manage` | `POST/PATCH …/settings/custom-fields[/{id}]`, `PUT …/custom-fields/reorder` |
| `configuracoes_paineis_cliente_salvar` | escrita | `settings.clientprofile.manage` | `PUT …/settings/client-panels` |
| `configuracoes_situacao_compra_salvar` · `configuracoes_perfil_compra_salvar` | escrita | `settings.clientprofile.manage` | `PUT …/settings/purchase-status`, `PUT …/settings/purchase-profile` |
| `configuracoes_campos_produto_criar` · `_editar` · `_ordenar` | escrita | `settings.products.manage` | `…/settings/products/custom-fields/**` |
| `configuracoes_condicoes_pagamento_criar` · `_editar` · `_ordenar` | escrita | `settings.products.manage` | `…/settings/payment-conditions/**` |
| `configuracoes_dashboards_salvar` | escrita | `settings.dashboards.edit` | `PUT …/settings/dashboards` |
| `configuracoes_metas_criar` · `_editar` | escrita | `settings.goals.edit` | `POST/PATCH …/settings/goal-types[/{id}]` |
| `configuracoes_publicos_prontos` | leitura | `settings.audiences.edit` | `GET …/settings/audience-presets` |
| `configuracoes_publicos_prontos_criar` · `_editar` · `_ordenar` | escrita | `settings.audiences.edit` | `…/settings/audience-presets/**` (sem exclusão: desativar) |
| `configuracoes_alertas_salvar` | escrita | `settings.alerts.edit` | `PUT …/settings/alerts` |
| `configuracoes_carteira_devolucao_salvar` | escrita | `settings.portfolio.return` | `PUT …/settings/portfolio-return` |
| `configuracoes_carteira_venda_teste` · `_salvar` | leitura · escrita | `settings.portfolio.view` · `settings.portfolio.return` | `GET/PUT …/settings/portfolio-sale-trial` |
| `configuracoes_carteira_importancia_salvar` | escrita | `settings.portfolio.importance` | `PUT …/settings/portfolio-importance` |
| `configuracoes_resumo_matinal_templates` · `configuracoes_resumo_matinal_salvar` | leitura · escrita | `settings.portfolio.morning_summary` | `GET …/morning-summary/templates`, `PUT …/settings/morning-summary` |
| `configuracoes_visitas_templates` · `configuracoes_visitas_salvar` | leitura · escrita | `settings.portfolio.visits` | `GET …/visits/templates`, `PUT …/settings/visits` |
| `configuracoes_tipos_compromisso_criar` · `_editar` | escrita | `settings.portfolio.edit` | `POST/PATCH …/settings/appointment-types[/{id}]` |
| `configuracoes_vendas_preferencias_salvar` | escrita | `settings.sales.preferences.edit` | `PUT …/settings/sales-preferences` |
| `configuracoes_modelo_proposta_criar` · `_editar` | escrita | `settings.sales.edit` | `POST/PUT …/settings/proposal-templates[/{templateId}]` (imagem só pela tela) |
| `configuracoes_modelo_proposta_excluir` | **destrutiva** | `settings.sales.edit` | `DELETE …/settings/proposal-templates/{templateId}` |
| `configuracoes_categoria_proposta_criar` · `_editar` | escrita | `settings.sales.edit` | `POST/PUT …/settings/proposal-categories[/{categoryId}]` |
| `configuracoes_categoria_proposta_excluir` | **destrutiva** | `settings.sales.edit` | `DELETE …/settings/proposal-categories/{categoryId}` |
| `configuracoes_empresa` | leitura | `company.data.view` | `GET /api/{slug}/company` |
| `configuracoes_empresa_salvar` | **destrutiva** | `company.data.edit` | `PATCH /api/{slug}/company` (o novo identificador entra como `identificador` e vira `slug` no corpo; logo e capa só pela tela) |

#### Agentes (ZC-28)

| Ferramenta | Risco | Permissão | Rota ou serviço |
|---|---|---|---|
| `agente_vendedor_config_ler` | leitura | `sales_agent.configure` | `GET …/settings/sales-agent` |
| `agente_vendedor_config_salvar` | escrita | `sales_agent.configure` | `PATCH …/settings/sales-agent` (só as seções enviadas; `AGENT_NAME_REQUIRED`) |
| `agente_vendedor_situacao_alterar` | **destrutiva** | `sales_agent.configure` | `POST …/sales-agent/toggle`. A confirmação da ação não presume a das conversas: desligar com conversas em andamento → 409 `AGENT_HAS_CONVERSATIONS` com o total; só `confirmarConversas: true` (depois do aceite da pessoa, e visível no cartão) vira `confirmar: true` no corpo |
| `agente_vendedor_fichas_listar` · `_ficha_salvar` · `_ficha_excluir` | leitura · escrita · **destrutiva** | `sales_agent.configure` | `…/sales-agent/cards[/{familia}]` |
| `agente_vendedor_documentos_listar` · `_documento_editar` · `_documento_reprocessar` · `_documento_excluir` | leitura · escrita · escrita · **destrutiva** | `sales_agent.configure` | `…/sales-agent/knowledge/**` (upload só pela tela) |
| `agente_vendedor_memorias_listar` · `_criar` · `_editar` · `agente_vendedor_memoria_excluir` | leitura · escrita · escrita · **destrutiva** | `sales_agent.configure` | `…/sales-agent/memories/**` (50 por escopo, 409 `MEMORY_LIMIT`) |
| `agente_vendedor_memorias_globais_listar` · `_criar` · `_editar` · `agente_vendedor_memoria_global_excluir` | leitura · escrita · escrita · **destrutiva** | `integrations.ai.view`/`.edit` **e** perfil sem restrição de empresa (`companyAccess: "all"`) | `custom` → `agent-memory-service` no escopo global (o mesmo de `/api/ai/memories`) |
| `classificador_config_ler` · `classificador_config_salvar` | leitura · escrita | `classificador.configure` | `GET/PATCH …/settings/classificador` (`CLASS_IN_USE` → repetir com `removerFiltroCampanhas: true`) |
| `classificador_situacao_alterar` | **destrutiva** | `classificador.configure` | `POST …/classificador/toggle` |
| `classificador_afinidades_listar` · `_afinidade_criar` · `_afinidade_editar` · `_afinidade_excluir` | leitura · escrita · escrita · **destrutiva** | `classificador.configure` | `…/classificador/affinities/**` |
| `agente_assistente_config_ler` | leitura | `integrations.ai.view` | `custom` → `loadAiFeature("assistant")`: nome, cor, ligado e, só para consulta, ferramentas desligadas e ajustes de confirmação (nunca provedor, modelo nem instruções) |
| `agente_assistente_config_salvar` | escrita | `integrations.ai.edit` | `custom` → `saveAiFeature("assistant")` com entrada estrita `{ displayName?, fabColor? }` |
| `ia_custos_por_agente` (ZC-63) | leitura | `integrations.ai.view` | `custom` → `computeAiCosts` (a mesma agregação do painel "Custos por agente" e de `GET /api/ai/costs`): entrada estrita `{ de?, ate?, agente?, empresa? }` (sem `de`, os últimos 30 dias; `empresa` = id da empresa ou `sem-empresa`, convertido para `company`/`none`; as opções vêm em `companyOptions`); custo de tabela, efetivo e economia em US$ e R$ por agente, por dia e por provedor, modelo, chave/plano e empresa; `null` = desconhecido, `partial` = totais parciais. Dado global (todas as empresas) |

As exceções `custom` existem porque `/ai/**` segue proibido para ferramentas de rota: elas chamam o mesmo serviço da
tela e expõem só os campos liberados. A política de ferramentas do assistente (desligadas e confirmações), provedor,
modelo, instruções e skills continuam só na tela: o agente não afrouxa a própria política.

**Segredos (`segredos` no `McpToolDef`):** a ferramenta grava, mas o valor nunca volta. `maskSecrets` troca o valor por
`"definido"` no passo gravado do chat do assistente e no resumo da confirmação; o registro de chamadas do MCP nunca
guarda argumentos. A mensagem em que a pessoa cola o segredo continua no histórico da conversa (risco aceito pelo dono).

Fora das escritas, de propósito: tokens da API de entrada (criam acesso), uploads (logo, capa, mídia de template, imagem
de proposta, documento do agente), simular e sugestões de IA do Agente Vendedor e do Classificador (custo de IA), e as
integrações da plataforma (termos, planos, Landing Page), que não são da empresa.

### Empresas e filiais (`empresas`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `empresas_listar` | leitura | `companies.view`, `users.invite_batch` | `GET /api/companies` |
| `empresas_detalhar` | leitura | `companies.view` | `GET /api/companies/{id}` |
| `empresas_criar` | escrita | `companies.edit` | `POST /api/companies` |
| `empresas_editar` | escrita | `companies.edit` | `PATCH /api/companies/{id}` |
| `filiais_listar` | leitura | `companies.view`, `users.view` | `GET /api/companies/{id}/branches` |
| `filiais_criar` | escrita | `branches.edit` | `POST /api/companies/{id}/branches` |
| `filiais_editar` | escrita | `branches.edit` | `PATCH /api/companies/{id}/branches/{branchId}` |
| `regionais_listar` | leitura | `companies.view`, `users.view` | `GET /api/companies/{id}/regions` |
| `regionais_criar` | escrita | `branches.edit` | `POST /api/companies/{id}/regions` |
| `regionais_editar` | escrita | `branches.edit` | `PATCH /api/companies/{id}/regions/{regionId}` |

### Usuários (`usuarios`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `usuarios_listar` | leitura | `users.view` | `GET /api/users` |
| `usuarios_perfis_atribuiveis` | leitura | `users.edit`, `users.invite_batch` | `GET /api/users/assignable-roles` |
| `usuarios_editar` | escrita | `users.edit` | `PATCH /api/users/{id}` |
| `usuarios_excluir` | **destrutiva** (`confirmar: true`) | `users.edit` | `DELETE /api/users/{id}` |

### Perfis (`perfis`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `perfis_listar` | leitura | `roles.view`, `users.view`, `users.edit` | `GET /api/roles` |
| `perfis_detalhar` | leitura | `roles.view` | `GET /api/roles/{id}` |
| `empresa_perfis_listar` | leitura | `company.roles.view` | `GET /api/{slug}/roles` |
| `empresa_perfis_detalhar` | leitura | `company.roles.view` | `GET /api/{slug}/roles/{id}` |

### Auditoria (`auditoria`)

| Ferramenta | Risco | Permissão (qualquer uma) | Rota espelhada |
|---|---|---|---|
| `auditoria_listar` | leitura | `audit.view` | `GET /api/audit-logs` |

### Guias de primeiros passos (`guias`, ZC-24)

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `guias_listar` · `guias_detalhar` · `guias_versao_detalhar` · `guias_rotas_listar` · `guias_elementos_listar` | leitura | `integrations.guides.view` | `GET /api/integrations/guides/{guias,guias/{id},guias/{id}/versoes/{versao},rotas,elementos}` |
| `guias_criar` · `guias_editar_rascunho` · `guias_descartar_rascunho` · `guias_publicar` · `guias_ativar_versao` · `guias_alterar_status` | escrita | `integrations.guides.edit` | `POST/PUT/DELETE/PATCH /api/integrations/guides/guias/**` |
| `guias_arquivar` | destrutiva | `integrations.guides.edit` | `PATCH /api/integrations/guides/guias/{id}` (`arquivado: true`) |

O realce na tela da pessoa (`tela_destacar`) é ferramenta própria do assistente, fora do MCP: cliente MCP não tem
navegador. Detalhes em `modules/guides.md`.

### Página de apresentação (`landing`, ZC-58)

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `landing_conteudo_ler` | leitura | `integrations.landing.view` | `GET /api/integrations/landing/versions` (`versao` opcional: o conteúdo de uma versão do histórico) |
| `landing_publicar` | destrutiva (confirmação sempre) | `integrations.landing.edit` | `POST /api/integrations/landing/versions` |

O conteúdo é o inteiro da integração "Landing Page": a página `/` e as páginas dos agentes (bloco `agentes`), mais o destaque do
botão Agentes (bloco `destaqueAgentes`, ZC-61, também obrigatório e sem `default`). Publicar
manda o conteúdo completo, com `agentes` obrigatório e inteiro no JSON Schema (sem o texto de fábrica como `default`;
faltando o bloco ou uma página, a rota recusa) — a descrição orienta ler a vigente antes e mudar só o pedido; é destrutiva porque o site
público muda na hora. Igual à vigente → 400 `LANDING_UNCHANGED`; corrida → 409 `VERSION_CONFLICT`. Auditoria
(`LandingPagePlataforma`/`PUBLICAR`, com a origem MCP ou assistente) e o evento `landing-published` são os da rota. Ver
`modules/landing.md`.

### Relatórios e planilhas (`relatorios`, ZC-30 e ZC-89)

| Ferramenta | Risco | Permissão | Rota espelhada |
|---|---|---|---|
| `relatorio_pdf_gerar` | leitura (confirmação desligada) | nenhuma na ferramenta; a rota exige a permissão da área de cada tipo (`personalizado`: só o acesso à empresa) | `POST /api/{slug}/reports/pdf` |
| `relatorio_planilha_gerar` | leitura (confirmação desligada) | nenhuma na ferramenta; a rota exige a permissão da área de cada tipo (`personalizado`: só o acesso à empresa) | `POST /api/{slug}/reports/spreadsheet` |

O PDF sai com a identidade da empresa e do Zaturno; a planilha, em XLSX (padrão) ou CSV, com os mesmos tipos e filtros
e o `personalizado` com qualquer dado que o agente consultou. As duas guardam o arquivo na pasta da empresa e devolvem
resumo, avisos e o arquivo com uma URL assinada curta (10 min); a planilha devolve também formato, filtros e abas. No
assistente, a URL sai do texto do modelo e o arquivo vira cartão no chat. O download posterior, comum aos formatos
(`GET /api/{slug}/reports/{id}/download`), não é espelhado. Detalhes em `modules/reports.md`.

## O que fica fora do MCP, e por quê

| Fora | Motivo |
|---|---|
| Importações (planilhas), exportações, PDFs e downloads | Arquivo e ação em massa; o fluxo prévia → confirmação é da tela. Únicas exceções: a **geração** do relatório em PDF (`POST /[slug]/reports/pdf`, ZC-30) e em planilha (`POST /[slug]/reports/spreadsheet`, ZC-89), que devolvem JSON; o download (`/reports/[id]/download`) segue fora; o `FORBIDDEN_PATHS` do teste do registry guarda o padrão |
| Lotes (`leads/bulk`, `assign-bulk`, `round-robin`, `alerts/bulk-ignore`, atribuição de conversas em lote, `portfolios/transfer`) | Nada de ação em massa implícita |
| Uploads e mídia (URLs de upload, imagens, logo, capa, mídia de mensagem, transcrição) | Binário por URL assinada do S3 |
| Check-in e check-out de visita | Exige presença física (localização e foto) |
| Tokens da API de entrada (`settings/data-sources/tokens`), simular e sugestões de IA dos agentes | Criam acesso ou têm custo de IA; as demais gravações de configuração entram pela ZC-28 |
| Edição de perfis (`roles` POST/PUT/DELETE, membros, ordem) | Escalada de privilégio |
| Cadastro de usuário (`POST /api/users`) | Definiria e-mail e senha de login de uma conta nova: acesso que sobrevive à revogação do token. Editar e excluir usuários existentes continuam (sem senha nem e-mail) |
| Integrações (`integrations/**`, `ai/**`, `engramind/**`) | Segredos de servidor. Exceções, que não guardam segredo: `integrations/guides/**` (Guias, ZC-24) e `integrations/landing/versions` (Landing Page, ZC-58); o `FORBIDDEN_PATHS` do teste do registry guarda o padrão |
| Tokens (`users/me/api-tokens`, tokens da API de entrada) | Token não cria nem perpetua token |
| Conta própria (`users/me/*`), `view-as/**`, Aprender, Pusher, rotinas, webhooks, API de entrada, storage, CEP | Da pessoa na tela, ou não é operação de CRM |

## Evolução

OAuth do MCP (cliente sem colar token) pode conviver com o token pessoal: o Bearer continua aceito em `/api/mcp`.
`whatsapp_numeros_envio_listar` expõe a mesma lista resumida de números ativos da tela e usa as mesmas permissões alternativas, sem credenciais.

## Domínio `marketing` (ZC-93)

`src/features/mcp/tools/marketing.ts`: jornada, campanhas publicitárias, configuração, autorização e privacidade (rotas reais) e os prazos globais (`marketing_prazos_ler|simular|alterar`, `custom` sobre o serviço da tela). Registrar, revogar, configurar, alterar prazos e eliminar são destrutivas, com confirmação. `funil_listar_leads` e `funil_tabela_leads` aceitam os filtros publicitários. Os eventos e as conversões (ZC-95, `marketing_evento*` e `marketing_convers*`) são consulta e simulação sem gravação; criar e alterar evento são destrutivas. Sites, formulários e links (ZC-94, `tools/marketing-sites.ts`): cadastrar, alterar, ativar e reprocessar são destrutivas; nenhuma ferramenta emite, mostra, troca ou revoga a credencial privada do site nem mostra os dados enviados num formulário. Google Ads (ZC-98, `tools/marketing-google-ads.ts`): só ler as contas e localizar uma ação pelo ID são escrita simples; escolher contas, desconectar, vincular, ativar, pausar, validar e repetir são destrutivas, e nenhuma conecta uma conta Google.

Meta Ads — WhatsApp (ZC-100): `marketing_meta_whatsapp_*` espelham as rotas do vínculo, com simular e reprocessar. Configurar, verificar, testar, ativar, pausar e reprocessar são destrutivas. Não há ferramenta para cadastrar o vínculo, trocar a credencial, comprovar o canal ou conferir um resultado incerto. Ver `marketing-meta-whatsapp.md`.

Meta Ads (ZC-99, `tools/marketing-meta-web.ts`): `marketing_meta_web_*`, com as mesmas regras. Revogar também fica só na tela. Ver `marketing-meta-web.md`.

Formulários da Meta (ZC-96): `marketing_meta_*` consulta páginas, formulários e recebimentos, simula, verifica, sincroniza e recupera; configurar, ativar ou pausar e desconectar são destrutivas. Conectar página não tem ferramenta.

### Meta — Formulários (ZC-101)

As 11 ferramentas `marketing_conversion_leads_*` consultam, simulam, alteram mapeamentos, verificam, testam, ativam, pausam e reprocessam pelas rotas da empresa. Mutações exigem confirmação. Cadastro, troca do token e conferência de incerteza ficam na interface. Veja [Conversion Leads](marketing-meta-conversion-leads.md).

## Painel de Marketing (ZC-102)

O domínio marketing expõe painel_consultar, origens_comparar, campanhas_com_vendas, leads_listar, leads_sem_atendimento, envios_diagnosticar, reconciliacoes_listar e reconciliacao_ler (prefixo `marketing_`). `todasPermissoes` exige as duas folhas na descoberta. Recuperações continuam destrutivas com confirmação e dados da tentativa.
