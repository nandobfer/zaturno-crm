# Módulo: Funil

Spec 001, US2 (FR-018–FR-029). Kanban de 4 colunas com arrastar e soltar animado, desfechos,
atribuição, cotações com qualquer produto ativo (preço da oferta ou de tabela), ficha do cliente,
propostas (`modules/proposals.md`) e tempo real.

## Onde fica

| Camada | Caminho |
|---|---|
| Constantes (etapas, regras, rótulos, motivos de perda) | `src/features/funnel/constants.ts` |
| Modelos | `src/lib/db/models/{Lead,LeadEvent,Quote}.ts` (`leads`, `lead_events`, `quotes`) |
| Regras puras | `src/features/funnel/utils/{transitions,interest,ordering,board-cache,drop-target}.ts` |
| Schemas | `src/features/funnel/schemas.ts` |
| Serviços | `src/features/funnel/services/{lead-access,lead-query,lead-service,lead-automation,quote-service}.ts` |
| Entradas no funil | `src/features/funnel/services/{lead-creation-service,lead-manual-service,lead-import-service,lead-link-service}.ts` |
| Migração (índices + permissões novas) | `src/lib/db/migrations/funnel-lead-entries.ts` |
| Rotas | `src/app/api/[slug]/leads/**` |
| Hooks | `src/features/funnel/hooks/{useFunnel,useFunnelMutations,useFunnelRealtime,useQuotes}.ts` |
| Tela | `src/app/[slug]/funil/page.tsx` → `FunnelView` (`FunnelFilters`, `FunnelBoard`, `FunnelColumn`, `LeadCard`, `LeadBadges`, `OutcomesPanel`, `BulkAssignBar`, `RoundRobinDialog`, `LostReasonDialog`, `new-lead/NewLeadDialog`, `UnlinkedLeadDialog`, `LeadImportControls`) |
| Visão Lista | `components/list/*` (`FunnelListView`, `FunnelListFilters`, `LeadTable`, `LeadTableCell`, `ColumnsMenu`, `LeadBulkBar`, `BulkMoveDialog`, `BulkResultDialog`), hooks `useFunnelList`, `useFunnelPreferences`, `useLeadSelection`, `useLeadBulkFlow`, `useFunnelBulk`; serviços `lead-table-query.ts`, `lead-bulk-service.ts`, `lead-export-service.ts`; regras puras `utils/lead-table.ts` e `utils/lead-table-columns.ts` |
| Ficha | `src/app/[slug]/funil/[clienteId]/page.tsx` → `src/features/clients/components/profile/ClientProfilePage.tsx` |

## Criação de lead (FR-019)

Lead nasce por quatro origens: mensagem recebida, criação manual, importação e **envio de campanha** (ver `campaigns.md`). Mensagem recebida e envio de campanha dependem do canal WhatsApp, em desenvolvimento. Toda criação passa por `createLead`
(`lead-creation-service.ts`), o **único** ponto que cria lead — um teste varre `src/` e falha se
surgir `new Lead(`/`Lead.create(`/`Lead.insertMany(` fora dele e do modelo. `createLead` põe o card
no topo da coluna, grava `LeadEvent { tipo: "criacao", caminho: inbound|manual|importacao|campanha }`,
audita `CRIAR` e publica `lead-created`. É idempotente: com lead em andamento para o cliente (ou
para o contato sem cliente) devolve o existente, inclusive na corrida do índice único. Nunca cria
lead para cliente ou contato em opt-out.

| Origem | Quando | Etapa | Responsável |
|---|---|---|---|
| Mensagem de número desconhecido (`onInboundMessage`) | contato não identificado sem lead em andamento | Prospecção (sem cliente) | nenhum |
| Mensagem de cliente cadastrado | cliente sem lead em andamento (mesmo com lead convertido/perdido antigo — nova oportunidade) | Lead (`respondeuEm` gravado) | vendedor do cliente |
| Criação manual (`POST /api/{slug}/leads`, `funnel.create`) | botão "+" das colunas Prospecção, Lead e Venda quente | a da coluna | quem cria; outro usuário exige `funnel.assign` |
| Importação de planilha (`funnel.import`) | ver "Importação de leads" | a da linha (vazio = Prospecção) | e-mail da linha, senão o vendedor do cliente |
| Envio de campanha (disparo em desenvolvimento) | cliente do público sem lead em andamento (com lead em andamento, mantém o lead) | Prospecção (`campanhaOrigemId` = campanha) | responsável congelado na aprovação (alocação por filial ou manual) |

Mensagens seguintes de um contato sem cliente **não** movem o card: ele fica em Prospecção até o
usuário vincular ou cadastrar o cliente. Mensagem de cliente com lead em andamento segue
`onClientReply` (Prospecção → Lead).

Um lead ATIVO (`prospeccao | lead | venda_quente`) por cliente e, sem cliente, um por contato
(índices únicos parciais `active_lead_per_client_v2` e `active_lead_per_contact`; a migração
`funnel-lead-entries` remove o índice antigo `active_lead_per_client`, que não filtrava
`clientId`).

### Lead sem cliente (temporário)

`Lead { clientId: null, contactId }` aponta para um contato não identificado (`Contact.clientId:
null`). Nasce da mensagem de número desconhecido ou do lead temporário manual/importado (nome +
WhatsApp → contato `origem: cadastro|importacao`; celular que já é de cliente → 409
`PHONE_BELONGS_TO_CLIENT`). Se a pessoa mandar mensagem depois, cai no mesmo contato e no mesmo
lead. `filialId` é a do contato (filial de entrada ou a escolhida no formulário; obrigatória
quando a empresa tem filiais) e pode faltar — lead sem filial só aparece para quem não é restrito
por filial. O card mostra o selo "Sem cliente" e o celular; abrir abre `UnlinkedLeadDialog`
(contato, histórico, abrir conversa, "Vincular ou cadastrar cliente") em vez da ficha. Sem cliente
não há cotação (409 `LEAD_WITHOUT_CLIENT`). A busca do funil encontra o lead sem cliente pelo nome
do contato (sem diferenciar acento) e qualquer lead pelo telefone (ver abaixo).

### Vínculo (`lead-link-service.ts`, chamado por `linkContact`)

`LinkContactDialog`: escolhido o cliente (busca ou cadastro rápido), o usuário clica em
**"Vincular"** ou **"Vincular e converter em lead"** (`converterEmLead`). O contato fica salvo no
cadastro do cliente (ou é unido ao contato de mesmo celular).

- Cliente sem lead em andamento → o lead do contato passa a ser do cliente (cliente, filial e,
  sem responsável, o vendedor do cliente); evento `vinculo`, AuditLog `ATUALIZAR`.
- Cliente já com lead em andamento → **mescla**: os `LeadEvent` vão para o lead do cliente, o lead
  do contato é removido (AuditLog `EXCLUIR` com `mescladoEm`, evento `mescla`, `lead-updated`
  com `removido`), e o responsável do contato só entra se o do cliente estiver vazio.
- "Vincular e converter": o lead resultante em Prospecção vai para Lead (caminho `vinculo`); sem
  lead nenhum, cria o do cliente já em Lead. Opt-out pendente do contato passa ao cliente e move o
  lead para Opt-out.

### Criação manual ("+")

Ícone "+" no cabeçalho das colunas Prospecção, Lead e Venda quente (só com `funnel.create`) abre
`NewLeadDialog` com abas animadas: **Cliente da base** (busca; clientes já no funil ou em opt-out
aparecem bloqueados; "Cadastrar cliente novo" cria e já usa) e **Temporário** (nome + WhatsApp +
filial, react-hook-form com `temporaryLeadSchema`, o mesmo da API). Schema da API:
`createLeadSchema` (união por `tipo`). Regras: cliente no escopo (404), lead no escopo do funil
(403 `OUT_OF_SCOPE`), cliente/contato já no funil → 409 `LEAD_ALREADY_OPEN` com a etapa,
Convertido não é etapa de criação (400). O card aparece na hora (`useCreateLead` +
`insertCardInBoard`) e some com animação e toast em falha.

### Importação de leads (`lead-import-service.ts`)

Padrão da importação de fretes do Smart Desk (`spreadsheet-import`): modelo
(`GET /leads/import/template`), upload, prévia (`POST /leads/import/validate`) e confirmação
(`POST /leads/import`, revalida e grava só as válidas), todas com `funnel.import`. Na tela, o
botão **Importar ▾** (`LeadImportControls` sobre o `ImportMenu`, o mesmo de produtos, ofertas e
clientes) tem "Leads", que abre a escolha do arquivo, e "Baixar modelo de leads". Colunas:
`Documento cliente` **ou** `Nome` + `Celular` (temporário), `Etapa` (Prospecção, Lead ou Venda
quente, com ou sem acento; vazio = Prospecção), `Filial código` (só temporário; obrigatória com
filiais), `Responsável e-mail`, `Interesse` (0–5).

- **Nova**: cria o lead (`caminho: importacao`).
- **Atualização**: já há lead em andamento → atualiza só responsável e interesse (eventos com
  `caminho: importacao`); a etapa é **mantida** e a prévia mostra "Mantém {etapa}".
- **Erro** com motivo: documento inválido, cliente inexistente/fora do escopo, opt-out, etapa
  inválida, interesse fora de 0–5, responsável sem acesso ou sem `funnel.assign` para atribuir a
  outro, celular de cliente cadastrado, sem nome/celular/filial no temporário, linha repetida.
- AuditLog `IMPORTAR` (`ImportacaoLeads`) com os totais; botão na barra do funil.

## Etapas e transições (`checkTransition`)

Colunas: Prospecção → Lead → Venda quente → Convertido; desfechos Perdido e Opt-out num painel
recolhível. Cada coluna mostra contagem animada, "Em cotação" (soma do valor dos cards:
em Venda quente, as cotações **abertas**; em Convertido, só a cotação **aceita mais recente** — a
conversão atual; lead reaberto e convertido de novo não soma a aceita anterior) e a regra de entrada/saída (tooltip `STAGE_RULE`).

**Carga do quadro (`listFunnel`, #303):** cada etapa é consultada à parte, com teto próprio de
`MAX_LEADS_PER_STAGE` (3.000) cards — colunas ativas pela `ordem`, desfechos pelos mais recentes —,
então o volume de uma coluna (ex.: Prospecção cheia por campanha) nunca esvazia as outras. A
contagem da coluna é a real (`countDocuments` quando a etapa bate no teto), e o total de registros
do Kanban soma essas contagens. Exceção: com filtro de **Interesse** (calculado, não gravado), a
contagem é a dos cards carregados. O cache otimista ajusta o total da coluna por ±1, sem recontar
os cards em memória.

| De → Para | Caminho | Permissão |
|---|---|---|
| entre prospeccao, lead, venda_quente e convertido (qualquer direção, inclusive lead sem cliente) | **manual** (arrastar/card); fora da automação exige **justificativa** (ver abaixo) | `funnel.move` |
| convertido → prospeccao/lead/venda_quente | manual (reabertura, evento `reabertura`), com justificativa | `funnel.reopen` |
| → convertido | só **manual**; exige **cotação aberta**; o vendedor escolhe a **cotação aceita** (e, com mais de um item, os **itens aceitos**) e as demais abertas são canceladas | `funnel.move` |
| prospeccao → lead | automático (resposta do cliente) ou "Vincular e converter em lead" (caminho `vinculo`) | — |
| prospeccao/lead → venda_quente | automático (primeira cotação) | — |
| ativa → perdido | só pelo card/ficha, **com motivo** (arrastar é recusado) | `funnel.mark_lost` |
| qualquer → opt_out | só automático/fluxo de opt-out (arrastar é recusado) | — |
| perdido → lead | manual (reabertura, evento `reabertura`), com justificativa | `funnel.reopen` |
| opt_out → qualquer | recusado | — |

O automático só avança (nunca volta etapa nem converte). Nenhuma origem cria lead em Convertido; a API
manual recusa (400). Transição inválida → 422 com mensagem
pt-BR. Movimentação concorrente (etapa mudou no meio) → 409. Converter sem cotação aberta → 422
`QUOTE_REQUIRED`.

**Cotações no movimento** (`lead-quote-rules.ts`: `planQuoteRules` valida antes de mover, nada muda
se falhar; `applyQuoteRules` aplica depois):

- **Converter** (RN-009, RN-010): `moveLeadSchema.cotacaoAceitaId` indica a cotação aceita; com uma
  só aberta ela vale sozinha; com mais de uma e sem escolha → 409 `QUOTE_CHOICE_REQUIRED`
  (`details.cotacoesAbertas`). A escolhida vira **aceita** (`aceitaEm`) e as demais abertas são
  canceladas (origem `conversao`), com as propostas ligadas. A proposta vigente da cotação aceita
  que aguardava o cliente fica **Aprovada** (origem funil). **Fechou a venda** (issue #86): cliente
  sem dono passa ao responsável do lead (cliente com dono não muda) — ver `clients.md`, "Dono do
  cliente e Histórico da carteira".
- **Itens aceitos** (#122): cotação com alternativas (ex.: dois pneus diferentes para o cliente
  escolher um) exige `moveLeadSchema.itensAceitos` (ids dos itens que o cliente levou, mínimo 1);
  sem ele → 409 `QUOTE_ITEMS_CHOICE_REQUIRED` (`details.itens`), nada muda; id que não é da cotação
  → 422 `QUOTE_ITEM_NOT_FOUND`; lista vazia → 400 (Zod). Os itens desmarcados ficam
  `aceito: false` e o **`total` da aceita passa a ser a soma só dos aceitos** — é esse total que
  todo valor convertido lê (dashboard, funil, campanhas, metas, Agente Vendedor); a economia e os
  indicadores de volume também ignoram os não aceitos (`isAcceptedItem`, `utils/quote-items.ts`).
  Cotação de um item, ou todos marcados, não muda o total. A auditoria (`Cotacao` `ATUALIZAR`)
  registra o total aceito e as descrições dos itens não aceitos. Cotações aceitas antes desta
  regra não têm a marcação e valem inteiras.
- **Marcar como Perdido**: as propostas vigentes que aguardavam o cliente ficam **Reprovadas** com
  o motivo da perda (origem funil); resultado já registrado não muda (RN-040).
- **Voltar para Prospecção ou Lead** com cotações abertas (RN-011): sem `cancelarCotacoes: true` →
  409 `OPEN_QUOTES_WILL_BE_CANCELLED` ("Mover para Lead? N cotações abertas serão canceladas, com
  as propostas ligadas."); confirmado, as abertas são canceladas (origem `volta_etapa`).
- Tela: `useQuoteMoveGuard` abre o diálogo **antes** de mover (nada otimista enquanto aberto) —
  `QuoteChoiceDialog` (TEL-007: cotações abertas com data, itens, propostas e total; uma só vem
  marcada; avisa o que será cancelado; cotação escolhida com mais de um item mostra "Itens que o
  cliente levou" (`AcceptedItemsField`) com todos marcados e o **Valor convertido** animado; sem
  nenhum marcado, "Converter lead" fica desabilitado) ou a confirmação de volta (`ConfirmDialog` listando as
  cotações; "Manter em {etapa}" cancela). Confirmada a conversão, o card entra em Convertido já com o
  valor da cotação aceita só com os itens marcados (`convertedValue`, das cotações em cache) e, na
  resposta, `useMoveLead` refaz todo o cache do funil (quadro, lista, cotações, propostas, histórico) e
  a ficha do cliente — a cotação aparece Aceita, com o item riscado, sem recarregar. Vale para arrastar (`useGuardedMove`), a ficha
  (`StageSection`). Aprovar uma proposta não converte o lead (RN-022). Se o servidor ainda responder um
  desses códigos (corrida), o diálogo abre do mesmo jeito e o movimento é repetido com a escolha
  (e com a mesma justificativa, se houver). Os códigos não viram toast de erro.

**Requisito da coluna destino no quadro** (`moveRequirement`, `useGuardedMove`,
`ConvertRequirementFlow`): o card traz `temCotacaoAberta`; soltar em Convertido sem cotação não
chama a API — abre o `QuoteEditor` (busca de oferta e de item com foto e preço; ver
`offers.md`, "Formulário de cotação") (ou, lead sem cliente, antes o "Vincular" do contato, porque
cotação é de um cliente; se os leads forem unidos, segue com o lead resultante). Salvou a cotação →
segue para a escolha da cotação aceita e conclui o movimento; cancelou → o card fica onde estava. Sem `quotes.edit` (ou sem
`clients.edit` para vincular) → toast explicando. Se o servidor ainda responder `QUOTE_REQUIRED`
(corrida), a resposta otimista é revertida e o formulário abre. Cotações aceitas de uma conversão
anterior não contam: reconverter exige nova cotação aberta.

### Justificativa de movimento manual (issue #6)

Movimento manual (arrastar ou card) que **foge da categorização automática** exige justificativa
(`justificationRequired`, `utils/move-justification.ts`, a mesma regra no cliente e no servidor):

| Movimento manual | Justificativa |
|---|---|
| Prospecção → Lead sem o cliente ter respondido (`respondeuEm` vazio; o card traz `respondeu`) | exige |
| Prospecção/Lead → Venda quente sem cotação **aberta** | exige |
| Voltar etapa (Venda quente → Lead/Prospecção, Lead → Prospecção) | exige (com cotações abertas, antes confirma o cancelamento delas) |
| Reabrir (sair de Convertido ou Perdido) | exige |
| Prospecção → Lead com resposta; → Venda quente com cotação aberta | segue direto |
| → Convertido (cotação), → Perdido (motivo), Opt-out, reordenar na coluna | regras próprias, sem justificativa |

- Texto livre, obrigatório (não vazio depois de `trim`), até 500 caracteres
  (`MOVE_JUSTIFICATION_MAX`), campo `justificativa` de `moveLeadSchema`.
- Servidor (`moveLead`): sem texto → 422 `JUSTIFICATION_REQUIRED`, nada gravado. Quem tem
  `funnel.move_unjustified` é dispensado (Gerente e Admin; Vendedor justifica).
- Tela: `useJustifiedMove` guarda o movimento e abre `MoveJustificationDialog` (etapa de origem →
  destino e campo "Justificativa") **antes** de mover — nada otimista é aplicado. Confirmar move
  com o texto; cancelar deixa o card onde estava. Vale para arrastar (`useGuardedMove`), "Reabrir"
  do painel de desfechos e "Mover para…"/"Reabrir como Lead" da ficha (`StageSection`). Se o
  servidor ainda responder `JUSTIFICATION_REQUIRED` (corrida, ex.: cotação cancelada), a resposta
  otimista é revertida e o modal abre.
- Registro: `LeadEvent.justificativa` (com quem, quando, de/para e caminho) e AuditLog `MOVER`
  (`depois.justificativa`). O relatório por vendedor fica para outra entrega.

Automáticas (`lead-automation.ts`, chamadas só pelo servidor): `onInboundMessage` (cria o lead ou
registra a resposta), `onClientReply` (grava `respondeuEm` e move prospecção → lead),
`onFirstQuote`, `onOptOut` (por cliente) e `onContactOptOut` (lead sem cliente).

## Ordem dos cards (`ordering.ts`)

Número; card que chega a uma coluna entra no **topo** (`min − 1024`); soltar entre A e B usa a
média; pontas ±1024; diferença < 1e-6 rebalanceia a coluna (múltiplos de 1024). A API recebe
`{ etapa, antesDe?, depoisDe? }` (card logo abaixo / logo acima). A ordem muda só por ação do
usuário (FR-024); "Por interesse" reordena só a exibição.

## Interesse (FR-029, `effectiveInterest`)

Vendedor define 0–5 (chamas no card/ficha, `funnel.move`). Exibição: 0 para opt-out ou quem nunca
respondeu; mínimo 1 se respondeu; mínimo 4 com cotação aberta; teto 3 com mais de 7 dias sem
movimentação e teto 2 com mais de 14 (não gravado).

## Atribuição (FR-025)

- No card (seletor, `funnel.assign`), em lote (checkbox + barra fixa animada, `funnel.assign_bulk`)
  e por **rodízio** (`funnel.round_robin`): a prévia informa quantos leads **sem responsável** do
  escopo serão atribuídos; a execução distribui em sequência e usa update condicional
  (`responsavelId: null`) — nunca troca responsável existente.
- Responsável precisa ter vínculo com a empresa (`company-members.ts`).
- Card sem responsável tem destaque próprio (borda âmbar, `data-sem-responsavel`).

## Histórico (FR-026)

`LeadEvent { tipo: criacao|etapa|responsavel|interesse|cotacao|reabertura|vinculo|mescla, de, para,
caminho: arrastar|card|lote|rodizio|automatico|importacao|inbound|manual|vinculo|campanha|atendimento, userId,
justificativa, em }` + AuditLog (`CRIAR`/`MOVER`/`ATRIBUIR`) com `companyId`. A ficha mostra o
histórico com quem, quando e caminho; mudanças de etapa ganham o selo "Automático", "Manual" ou
"Manual com justificativa", e a justificativa aparece abaixo.

## Permissões de entrada

`funnel.create` (criar lead manualmente: Admin, Gerente e Vendedor) e `funnel.import` (sensível,
importar planilha de leads: Admin e Gerente). Cargos já salvos recebem as folhas uma única vez pela
migração `funnel-lead-entries` (marcador em `schema_migrations`; retirar depois não é desfeito).
Guardas: rotas (`withCompanyRoute`) e UI (`can(...)` esconde o "+" e o botão de importar).

## Escopos

`LEAD_SCOPE_FIELDS = { filial: "filialId", carteira: "responsavelId" }`: Vendedor vê leads das
suas filiais que são seus ou sem responsável; Gerente, as filiais; Diretoria/Admin, tudo. Lead fora
do escopo → 404. Filtros ficam na URL (`useUrlFilters`) e só restringem dentro do escopo.

Tela no padrão das listas: `CadastroHeader` com as ações à direita (Rodízio, Importar leads,
"Perdidos / opt-out (N)", Novo cliente) e `FunnelFilters` sobre `ListFilters` (contador = leads
ativos + desfechos; "Limpar filtros" = `resetFilters`). Linha 1: Busca (razão social, fantasia,
documento, cidade ou celular do contato; regra única de busca das listas, issue #74: com 4+ dígitos
em qualquer formato, procura o **celular e o telefone fixo de todos os contatos** — o contato do
cliente encontra o lead do cliente e o contato de origem encontra o lead, sempre dentro do escopo),
Filial, Campanha (só com campanhas) e Responsável (inclui
"Sem responsável"). Linha 2 (`secondary`): Última movimentação e, em `OptionTabs`, Interesse
(Todos / Apenas 4+) e Campanha de origem (Todas / Encerrada, só com campanhas). As linhas quebram
quando não cabem (nada é cortado). Por último, a linha própria `display` (`ListDisplayControls`):
Ordenar (Ordem do funil / Por interesse — só no Kanban, entra e sai animado; no celular, o
`Select` do DS com o rótulo "Ordenar") e **Exibir** (Kanban / Lista, ver "Visão Lista"), depois inclusive dos filtros só da
Lista. Funil sem leads (ou sem resultado nos filtros) mostra só as colunas vazias,
sem aviso.

## Visão Lista (GO-DEV-754, issue #68)

**Exibir: Kanban / Lista** no painel de filtros (como em Produtos). A visão fica no navegador
(`useFunnelView`, `useStoredPreference`): na primeira vez, Kanban; depois, a última escolhida. Os
filtros em comum continuam ao trocar. Os filtros só da Lista (`etapa`, `parado`, `cotacao`,
`janela`) e a ordenação por coluna (`ordem`) e a página (`pagina`) ficam na URL também no Kanban,
que os ignora e não os mostra; ao voltar para a Lista, valem de novo. O Kanban mantém o "Ordenar"
dele, que some na Lista. Na Lista, "Rodízio" e "Perdidos / opt-out" saem do cabeçalho (o filtro
Etapa traz perdidos e opt-out) e o contador "N registros" mostra o total do filtro. A troca de
visão anima (`AnimatePresence mode="wait"`).

**Dados**: `GET /api/{slug}/leads/table` (`funnel.view`, escopo `filial`/`carteira`), schema
`leadTableQuerySchema` (filtros do kanban + `etapa[]`, `parado`, `cotacao`, `janela`, `ordem`
`coluna:asc|desc`, `pagina`, `porPagina` 25/50/100, `campos[]`) → `PaginatedResponse<LeadRowDto>`.
`lead-table-query.ts`: o que vive no lead vai ao Mongo (escopo e filtros do kanban via
`buildLeadFilter`; etapa — sem escolha, as 4 ativas; dias parado como faixa de
`ultimaMovimentacaoEm`); cotação, janela e interesse efetivo são aplicados sobre uma projeção leve
dos leads (até `MAX_TABLE_LEADS` = 10.000); a ordenação calcula só a chave da coluna pedida
(vazios por último, desempate por `_id`; sem `ordem` = ordem do funil: etapa e ordem do card); a
linha completa é montada só para a página.

| Coluna | Conteúdo |
|---|---|
| Cliente (sempre) | Razão social, documento e cidade/UF; selo "Sem cliente" (com o celular) |
| Etapa (sempre) | Etapa atual, inclusive Perdido (motivo na dica) e Opt-out |
| Responsável | Nome ou "Sem responsável" (linha com faixa âmbar, como o card) |
| Filial, Interesse | Nome da filial; chamas (interesse efetivo) |
| Cotação | Soma das cotações **abertas**, validade e selo "Agente"; sem cotação aberta, "—" |
| Última movimentação | Mais recente entre a mudança de etapa e a de responsável (`Lead.ultimaAtribuicaoEm`, gravado em atribuição no card, em lote, rodízio, importação e reatribuição pelo atendimento) |
| Dias parado | Dias desde a última mudança de **etapa** (`ultimaMovimentacaoEm`) |
| Campanha de origem | Nome e o selo "Campanha encerrada" |
| Última mensagem / Janela de 24 h | Da conversa mais recente do cliente (ou do contato sem cliente): `ultimaMensagemEm` e `janelaExpiraEm` > agora |
| Cotação não fechada | Opcional, oculta por padrão (GO-DEV-968): valor e data de envio da cotação não fechada **mais recente**, selo **Perdida** (com o motivo) ou **Vencida** e "+N" quando há outras. Ordena pela data de envio. Só carrega quando a coluna está visível (`ncColuna=1`) ou o filtro está ligado |
| Motivo do Bolsão / No Bolsão há | **Em desenvolvimento** (dependem da #50): no menu "Colunas" desligadas, sem dados |
| Campos do cliente | Qualquer campo personalizado ativo que a pessoa pode ver (`getVisibleCustomFields`) |
| Ações | Botão da conversa e "Mais ações" (`LeadChatButton`/`LeadMoreActions`, os mesmos do card) |

- **Validade da cotação** (`quoteValidity`): prazo do último envio da cotação aberta; sem prazo, o
  fim da oferta mais próxima entre os itens (ofertas ativas); sem nenhum dos dois, sem validade.
  Com várias abertas, vale a validade mais próxima. "Vencendo" = até 3 dias; "Vencida" = passou.
- **Filtros só da Lista** (`FunnelListFilters`, linha extra animada): Etapa (várias), Dias parado
  (Até 3, 4 a 7, 8 a 15, 16 a 30, Mais de 30), Cotação (Com cotação aberta, Sem cotação, Vencendo
  em até 3 dias, Vencida, **Não fechada**), Janela de 24 h (Aberta/Fechada) e **Bolsão "Em desenvolvimento"**.
- **Cotação "Não fechada"** (GO-DEV-968; regra em `unclosed-quotes.md`): escolhida, abre uma caixa animada
  com os recortes (período, situação, motivo, produto e valor, `UnclosedQuoteFields`). Os leads **Perdidos**
  entram na Lista mesmo sem a etapa Perdido no filtro Etapa (`buildTableFilter`); a Lista traz só o **lead dono**
  da cotação (cliente com um lead Perdido e outro em andamento vê só o que tem cotação não fechada que atende
  aos recortes). A regra de "o cliente sai" vale (converteu ou comprou depois não aparece). O filtro e os
  recortes ficam na URL com o prefixo `nc` (`ncPeriodo` atalho ou `entre`, `ncDe`, `ncAte`, `ncSituacao`,
  `ncMotivo`, `ncProduto`, `ncValorDe`, `ncValorAte`; defaults omitidos) e só valem com `cotacao=nao_fechada`:
  trocar a opção de Cotação limpa os recortes. Os mesmos parâmetros vão no corpo da seleção em lote e da
  exportação (`leadTableFiltersSchema`); a planilha leva a coluna. Sem histórico de compras a resposta traz
  `meta.cotacaoCompraIgnorada` e a Lista avisa. As ações do lead não mudam (reabrir lead Perdido continua com
  justificativa e cancelando as cotações, que então saem da visão).
- **Colunas** (`ColumnsMenu`): mostrar/ocultar; Cliente e Etapa travadas; "Restaurar padrão". A
  escolha fica no navegador por empresa (`crm:funil:colunas:{slug}`); `sanitizeVisibleColumns`
  descarta campos que deixaram de existir.
- **Tabela** (`LeadTable`, padrão `TaskTable` do Opex): cabeçalho fixo, clique no cabeçalho ordena
  crescente e de novo inverte (`nextTableSort`, `aria-sort`), linhas animadas
  (`AnimatePresence` + `layout`) e virtualizadas acima de 50; clique na linha abre a ficha (lead
  sem cliente: `UnlinkedLeadDialog`).
- **Paginação** (`ListPagination`): 50 por página por padrão; 25/50/100 lembrado no navegador.
  Mudar filtro ou ordenação volta para a página 1.
- **Seleção** (`useLeadSelection`): caixa por linha (Shift marca o intervalo) e no cabeçalho (a
  página); com a página inteira marcada, a barra oferece "Selecionar todos os {N} do filtro". Mudar
  filtro ou ordenação zera a seleção; trocar de página mantém.

### Ações em lote (`POST /api/{slug}/leads/bulk`, `lead-bulk-service.ts`)

Corpo `bulkLeadActionSchema`: `acao` `atribuir` (`responsavelId`) | `mover` (`etapa`,
`justificativa`, `cancelarCotacoes`) | `perder` (`motivoPerda`) e `selecao` `{ tipo: "ids", ids }`
(escopo + ids, qualquer etapa) ou `{ tipo: "filtro", filtros }` (refeito no servidor). Permissões:
`funnel.assign_bulk`, `funnel.move_bulk`, `funnel.mark_lost_bulk` (403 sem a da ação). Cada lead
passa por `moveScopedLead`/`applyAssignment` — as MESMAS regras da ação um a um (transição com
`caminho: "lote"`, permissão base, regras de cotação, justificativa, `LeadEvent` com caminho
`lote` e AuditLog `MOVER`/`ATRIBUIR`). Erros por lead viram `ignorados[{ leadId, nome, motivo }]`
(motivos pt-BR para `QUOTE_REQUIRED`, `QUOTE_CHOICE_REQUIRED`, `JUSTIFICATION_REQUIRED`; já na
etapa/responsável também conta). Resposta `{ total, aplicados, ignorados }`. Tempo real: um único
`leads-bulk-updated` (`{ acao, total }`) em `-all` e nas filiais tocadas; `useFunnelRealtime`
refaz quadro e lista. A rota tem `maxDuration` 300 s e o lote processa até 10.000 leads, em
sequência.

Fluxo na tela (`useLeadBulkFlow`): escolher → confirmar com a quantidade → aplicar → resumo
(`BulkResultDialog`: "1.180 leads movidos. 60 não puderam ser movidos." e "Ver motivos").

- **Mover de etapa** (`BulkMoveDialog`): Prospecção, Lead, Venda quente ou Convertido; título "Mover
  N leads para X?". Uma justificativa vale para todos (some para quem tem `funnel.move_unjustified`;
  não aparece para Convertido); o servidor só a exige nos leads cujo movimento foge da automação.
  Para Prospecção/Lead, `POST .../leads/bulk/preview` conta os leads com cotação aberta e o diálogo
  avisa que serão canceladas com as propostas; ao confirmar, vai `cancelarCotacoes: true`.
  Convertido: só entra lead com exatamente uma cotação aberta **de um item** (vira a aceita); os
  demais ficam no resumo ("Cotação com mais de um item: marque os itens aceitos na ficha do lead.").
- **Marcar como perdido**: `LostReasonDialog` com um motivo para todos.
- **Atribuir**: seletor da barra (`BulkAssignBar`) + confirmação "Atribuir N leads a {nome}?".
- **Exportar** (`POST /api/{slug}/leads/export`, `funnel.export`, `lead-export-service.ts`):
  planilha `.xlsx` com os selecionados (sem seleção, todos os leads do filtro), só as colunas
  visíveis, na ordem da lista (`columnText`); AuditLog `EXPORTAR` com total e colunas. Botão
  "Exportar" acima da tabela e na barra de lote.
- A barra mostra cada ação só com a permissão de lote **e** a base (`funnel.move`/
  `funnel.mark_lost`). Vendedor não vê Mover de etapa, Marcar como perdido nem Exportar.

**Pendente da #50**: filtro Bolsão, Motivo do Bolsão, colunas do Bolsão, selo "Conversa esperando
há…" e a ordem padrão do Bolsão. "Pedir para minha carteira" não existe na Lista (fica na #50).

## Cotações (FR-022/FR-022a, GO-DEV-705; `quote-service.ts`)

- **Código** (RN-047): `COT-000045`, sequencial por empresa (`counters`, `quote:{companyId}`),
  independente da numeração das propostas. Migração `quote-codes` numera as cotações antigas pela
  ordem de criação. Aparece no cartão, no assistente, na conversão, no PDF e nas mensagens
  (`quoteLabel`).
- **Montada pelo agente** (issue #30): `createQuote(ctx, leadId, input, { origem: "agente" })` grava
  `Quote.origem = "agente"` (mesmas regras de preço e piso), autoria "Agente Vendedor" na auditoria,
  eventos do lead sem usuário e move o lead para Venda quente. O DTO traz `montadaPeloAgente` (selo no
  cartão) e o card do funil, `cotacaoDoAgente` (selo "Agente" no valor). Ver `sales-agent.md`.
- **Até 100 itens** por cotação (MSG-057, `QUOTE_MAX_ITEMS`): Zod da API e do editor; no editor, o
  catálogo para de adicionar e mostra o aviso.
- **Lead Perdido** (RN-052): as cotações ficam só leitura — editar, cancelar, enviar, atualizar
  preços e gerar proposta → 409 `LEAD_LOST_READ_ONLY` ("Lead perdido: reabra o lead…"). O cartão
  mostra o aviso e mantém "Baixar PDF". Reabrir o lead devolve as ações.
- Criadas para leads em andamento (prospecção, lead, venda quente) com **qualquer produto ativo**
  do catálogo da empresa, **vários por cotação** (item `{ productId, quantidade, precoUnitario? }`;
  inativo → 422 `PRODUCT_INACTIVE`, de outra empresa → 422 `PRODUCT_NOT_FOUND`, o mesmo produto
  duas vezes → 422 `PRODUCT_DUPLICATED` "… já está na cotação. Ajuste a quantidade na linha
  existente."). Lead fora de andamento → 409 `LEAD_NOT_QUOTABLE`.
- **Filial da venda** (ADR 0004, D-P6; `sale-branch.ts`): a cotação vende por uma filial, padrão a
  do cliente. Outra filial só se estiver ativa e no escopo `filial` de quem cota (senão 403
  `SALE_BRANCH_OUT_OF_SCOPE`; inexistente → 422 `BRANCH_NOT_FOUND`). A cotação guarda
  `filialVenda` (id, nome, UF) e cada item guarda a `uf` do preço congelado (`"*"` = Todas as UFs;
  `null` em itens antigos). Trocar a filial exige os itens e **recalcula todos** pela UF nova.
  No editor, `SaleBranchField` (com confirmação) troca a filial e o catálogo refaz os preços.
  Cotação antiga sem filial vale pela filial do cliente.
- **Preço de entrada** (`quote-pricing.ts`): o **preço cheio da UF** da filial da venda
  (`resolvePrice`; sem preço na UF — ou preço ≤ 0 salvo antes da #54, que vale como sem preço e não
  aparece no catálogo → 422 `PRODUCT_WITHOUT_PRICE`). Oferta cujo preço final fica R$ 0,00 é ignorada
  para aquele produto. Produto em **oferta cotável** da
  filial (`quotableFilter`: ativa, vigente agora, filial da venda ou "todas") entra pelo **menor**
  preço final (`finalPrice` sobre o preço da UF), com `offerId`/`offerItemId`/`ofertaNome`; sem
  oferta, pelo preço cheio da UF (`offerId: null`).
- **Piso de preço** (RN-005): o preço de entrada é congelado na inclusão em `pisoPreco`; o vendedor
  pode negociar acima (`precoUnitario`), **nunca abaixo** → 422 `PRICE_BELOW_FLOOR` ("O preço mínimo
  de {item} é R$ X."). Itens antigos sem piso usam o próprio preço como piso (`floorOf`).
- Preço de tabela (`precoTabela`), descrição (`SKU · nome`), unidade e piso são **congelados**;
  editar um item já cotado (com `id`) muda só quantidade e preço negociado; total sempre calculado
  no servidor. `economia` (DTO) = Σ max(0, tabela − cotado) × quantidade.
- Mudança real dos itens grava `itensAlteradosEm` (base da proposta "Desatualizada"); salvar sem
  mudança não grava nada.
- **Situações**: aberta → **aceita** (conversão com esta cotação escolhida) ou **cancelada**
  (`canceladaEm`, `cancelamentoOrigem`: `manual`, `conversao` ou `volta_etapa`). Aceita ou
  cancelada não muda mais (409 `QUOTE_CLOSED`). Na ficha, item não aceito da cotação aceita aparece
  riscado com o selo "Não aceito". Cancelar (`quote-lifecycle.ts`,
  `cancelOpenQuotes`) também cancela **todas as propostas ligadas** (`Proposal.canceladaEm`) e
  audita cada cotação (`Cotacao` `CANCELAR`). Grava também quem cancelou (`canceladaPor`: `userId`,
  `nome`) e, na volta de etapa, a etapa de destino (`canceladaEtapa`), usados na causa do
  cancelamento do histórico do cliente (`proposals.md`); cancelamentos antigos não têm esses campos.
- **Cancelamento manual**: `POST /api/{slug}/leads/{id}/quotes/{quoteId}/cancel` (`quotes.edit`) →
  `{ propostas }`. Na ficha, "Cancelar cotação" pede confirmação dizendo quantas propostas serão
  canceladas junto; resposta otimista com reversão.
- **Alerta de crédito** (RN-013, `quote-credit.ts`): `GET .../quotes/credit[?total=]`
  (`quotes.view`) compara o total de cada cotação aberta (e o total em edição) com o limite do
  painel de crédito da fonte dos clientes (hoje nenhuma fonte tem o painel, então não há alerta). Nunca bloqueia: acima do limite mostra o excedente e o limite
  para quem tem `clients.credit.view` (sem ela, só "Acima do limite de crédito do cliente…"); limite
  zero = "Sem limite · venda à vista."; limite não informado = "Limite não informado · depende de
  análise."; sem vínculo ou com falha da fonte, nenhum alerta (a falha vai para o log).
- A primeira cotação move o lead para Venda quente (automático).
- Lead sem cliente não tem cotação: 409 `LEAD_WITHOUT_CLIENT` ("Vincule um cliente...").
- **Catálogo da cotação**: `GET /api/{slug}/leads/{id}/quotes/catalog?busca&oferta=todos|com|sem&filialVendaId`
  (escopo do lead) → `{ filialVenda, produtos }`: produtos ativos com preço na UF da filial (busca por
  nome ou SKU, até 50) com o preço com que entrariam agora e a oferta aplicada.
- Rotas de ofertas cotáveis por filial (`GET /api/{slug}/offers/quotable?clientId&filialId&quoteId`)
  continuam como API do módulo de ofertas (`offers.md`).
- Editor (`QuoteEditor` + `QuoteProductCatalog` + `QuoteItemRows` + `QuoteSummary`, estado em
  `useQuoteEditor`, em `src/features/funnel/`): busca com debounce pelo `SearchInput` (ícone e texto
  sempre alinhados: caixa de altura fixa que não estica) e filtro em `OptionTabs` (Todos / Com
  oferta / Sem oferta) **na mesma linha e com a mesma altura** (`h-9`; em tela estreita, a busca
  fica em cima). A lista do catálogo mostra **5 produtos por vez** (linhas `h-14`, rolagem no
  resto). Um **divisor** com o título "Itens da cotação (N)" (contador animado) separa o catálogo
  dos itens adicionados. Cada produto mostra miniatura, selo da oferta, preço de entrada e o de
  tabela riscado; vários produtos entram sem fechar a busca (o já incluído fica "Na cotação"). Cada
  linha tem quantidade, preço unitário (`MoneyInput` com mínimo = piso, "Mínimo R$ X" e o erro
  abaixo dele) e subtotal; rodapé com total e economia animados e o alerta de crédito. Sair com
  alterações pede confirmação. react-hook-form + schema da API.
- Na ficha, a seção **Cotações** mostra **1 cotação** e "Ver mais (+N)"; expandida, até 3 sem
  rolagem e, acima disso, rolagem interna (`ExpandableList`, D5). Cada cotação (`QuoteCard`) mostra
  código, situação, itens com selo da oferta (vermelho "· encerrada" quando a oferta acabou),
  economia, "Preços de oferta válidos até DD/MM/AAAA", o aviso da janela das ofertas com as saídas
  (ver `proposals.md`, "Janela das ofertas"), o alerta de crédito, os **envios diretos** e as ações:
  **Baixar PDF** e **Enviar cotação** (`quotes.send`), **Gerar proposta** (`proposals.create`),
  **Editar** e **Cancelar cotação**. O cartão mostra "Venda por {filial} · preços de {UF}".
- **Atualizar preços** (D3, `quote-reprice-service.ts`): `GET .../quotes/{quoteId}/reprice` mostra o
  antes e depois dos itens com **oferta encerrada** (outra oferta cotável vigente ou o preço de
  tabela, que vira o novo piso; o negociado só sobe se ficar abaixo dele; produto inativo só pode
  ser removido — `semPreco`); `POST` aplica, marca `itensAlteradosEm` (propostas ficam
  Desatualizadas) e audita (`origem: oferta_encerrada`). `quotes.edit`.
- **Envio direto da cotação** (RN-045 a RN-051, `quote-send-service.ts`, `quotes.send`):
  - `POST .../quotes/{quoteId}/send` (`quoteSendSchema`): só cotação aberta com itens (409
    `QUOTE_NOT_SENDABLE`/`QUOTE_EMPTY`); gera um **PDF novo** com os valores atuais
    (`QuoteDocument`, layout padrão da empresa: logo e cor da marca, "Venda por {filial da venda} ·
    preços de {UF}" (cotação antiga: a filial do cliente), "Cotação" + código e
    data, cliente e contato, itens com o preço de tabela riscado quando há oferta, total, economia,
    validade, observação, vendedor e a frase "Cotação para negociação. Valores sujeitos à
    confirmação na proposta."), guardado em `companies/{id}/quotes/{quoteId}/` como foi enviado
    (`Cotacao-COT-000045.pdf`), pela conversa do contato — mesmas guardas e formas do envio da
    proposta (janela aberta: documento com a mensagem MSG-053; fechada: modelo com documento).
  - **Prazo** opcional de 1 a 30 dias, nunca além do fim das ofertas (422
    `VALIDITY_EXCEEDS_OFFER`, MSG-055); oferta encerrada → 422 `OFFER_ENDED`. Sem prazo, o PDF diz
    "Preços de oferta válidos até …" (ou nada, sem oferta). **Observação** até 500.
  - Cada envio fica em `Quote.envios[]` (contato, conversa, mensagem, tipo, situação, quem, quando,
    prazo, validade, observação, total e o PDF). A situação avança pelos eventos `message.status`
    (`applyQuoteDeliveryStatus`; falha não rebaixa). Auditoria `Cotacao` `ENVIAR`; `lead-updated`.
  - **Envio pelo Agente Vendedor** (`sendQuoteFromAgent`, sem rota): mesmo PDF e registro, pela
    conversa do atendimento e só com a janela aberta; o prazo configurado na aba do agente passa ao
    fim das ofertas quando as excede; rodapé com o vendedor da carteira (ou só a empresa); a entrega
    é do agente (não assume a conversa); o envio fica sem usuário (`userId: null`, "por Agente
    Vendedor ({nome})") e a auditoria leva `origem: "agente"`. O prazo segue `agentQuoteDays`
    (`utils/quote-validity.ts`, junto da linha de validade `quoteValidityLine`). Ver `sales-agent.md`.
  - **Prévia em tela** (`QuotePreview`, dados `QuotePreviewDto`): o mesmo conteúdo e ordem do PDF,
    com as cores do tema da empresa e a tabela `QuoteItemsTable` (compartilhada com a prévia da
    proposta); a frase do rodapé é `QUOTE_FOOTER` (`constants.ts`). Usada no Simulador do agente.
  - `POST .../quotes/{quoteId}/sends/{sendId}/resend`: o **mesmo PDF** ao mesmo contato num novo
    envio. `GET .../sends/{sendId}/pdf` (`quotes.view`): URL assinada do PDF enviado.
    `GET .../quotes/{quoteId}/pdf` (`quotes.send`): baixa o documento atual sem registrar envio;
    com `?inline=1` só exibe no navegador (`Content-Disposition: inline`) e basta `quotes.view`
    (modal do histórico do cliente).
  - Cotação alterada depois do último envio mostra "Alterada depois do último envio" (MSG-052).
  - Enviar não muda o funil, a situação da cotação nem o resultado das propostas (RN-050).
  - Tela: `SendQuoteDialog` (reaproveita destinatários, mensagem e modelo do envio da proposta).
- **Histórico** da ficha: 5 eventos e "Ver mais"; expandido, até 10 sem rolagem e, acima disso,
  rolagem interna.
- **Estoque no editor** (issue #116, só com fonte de estoque e `stock.view`): por item,
  "Disponível na filial: {n}" com a situação na filial da venda (a do cliente por padrão), selo
  **Insuficiente** (quantidade acima do disponível) ou **Sem estoque** e "Disponível em outras
  filiais: {filial} ({n}), …" (`useQuoteStock`, `QuoteItemStockInfo`). Só aviso: salvar e enviar
  continuam liberados; PDF, prévia e mensagem não mostram estoque. Ver `stock.md`.

## Compras pela conversão (Agente Garimpeiro)

- converter grava os itens da cotação aceita como compras do cliente (`client_purchases`, origem
  `crm`);
- tirar o lead de Convertido apaga essas compras;
- em seguida, a última compra e a frequência média do cliente são recalculadas.

Isso roda depois da resposta e nunca bloqueia o movimento.

## Ficha do cliente (FR-027/FR-028)

Página própria compartilhável (`/{slug}/funil/{clienteId}`); abrir o card leva a ela levando a
query string, e "Voltar ao funil" preserva os filtros. `GET /api/{slug}/clients/{id}` compõe:
cadastro, contatos, memórias, lead (`getClientLead`, se o usuário vê o funil) e a conversa mais
recente (`getConversationPreview`, se vê o atendimento: só `conversationId`, janela de 24 h e
responsável — sem mensagens). Seções: etapa com regra e ações, cotações, histórico, conversa
(janela 24 h), contatos, memórias; **Crédito**, **Histórico de compras** e **Frota** pelos painéis da
fonte (`ClientSourcePanels`, ver `clients.md`).

O card **Conversa** (`ConversationPreviewCard`) não tem balões próprios: usa
`ConversationPreviewTimeline` (`src/features/conversations/components/`), que é a MESMA linha do
tempo do Atendimento (`useConversationTimeline` + `MessageTimeline` + `MediaViewer`, endpoint
`GET /conversations/{id}/timeline` com permissão e escopo) em modo **somente leitura**
(`canInteract`/`canRetry` falsos: sem responder, reagir nem reenviar), com `compact` (balões até
85% da largura), altura fixa com rolagem, "Carregar mensagens anteriores" e tempo real
(`useConversationRealtime`). Qualquer melhoria nos balões do Atendimento vale também aqui.

## Resposta otimista e animação

`useMoveLead`/`useAssignLeads` aplicam a mudança em todos os quadros em cache
(`board-cache.ts`), restauram o snapshot em falha (o `layout` do Framer Motion anima a volta) e
mostram toast. Kanban com `@dnd-kit/core` + `sortable` + `DragOverlay` (padrão
`MarketStatusProducts` do Smart Desk): sensores mouse/touch/teclado, card acompanha o cursor,
cursor `grabbing`. Colunas com mais de 50 cards usam TanStack Virtual.

## Tempo real

Servidor publica `lead-created`, `lead-moved`, `lead-assigned` (+ `private-user-{novo}`) e
`lead-updated` (cotações; lead removido na mescla) em `private-company-{id}-all` e `-branch-{filial}`;
as ações em lote publicam um único `leads-bulk-updated` (`{ acao, total }`) por canal. `useFunnelRealtime` assina conforme
o escopo (`useCompanyRealtime`) e refaz o quadro. Sem Pusher: polling de 30 s.

## Testes

`__tests__/features/funnel/{transitions,move-justification,interest,ordering,FunnelBoard,history-section,lead-entries,lead-table,funnel-list-ui}.test.*`,
`__tests__/app/api/leads-table.test.ts` (lista, lote e exportação), `__tests__/lib/db/funnel-bulk-permissions-migration.test.ts`,
`__tests__/app/api/{leads,leads-import,quotes,quote-send}.test.ts`, `__tests__/features/funnel/offer-window.test.ts`,
`__tests__/lib/db/{funnel-lead-entries,funnel-move-justification}-migration.test.ts`.
