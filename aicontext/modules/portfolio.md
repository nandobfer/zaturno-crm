# Módulo: Minha carteira

Tela `/[slug]/carteira`, no menu **Vendas** ("Minha carteira", depois de Funil): o vendedor vê os
próprios clientes em ordem de prioridade. Subtítulo: "Seus clientes, com os em risco primeiro e depois os de
maior importância." Usa o vendedor da carteira, a situação de compra, a última compra do ERP, o lead no
Funil e a Importância do cliente (`clients.md`, "Importância do cliente"). Selos Provisório/Volta ao Bolsão, filtro "Perto de voltar ao
Bolsão" e "Pedir mais clientes" vêm de `portfolios.md`; tarefas e agenda, de `agenda.md`.

Código: `src/features/portfolio` (tela, hooks, textos) e `src/features/clients/services/portfolio-service.ts`
(consulta). Regras de clientes e do Bolsão: `clients.md`. O vendedor da carteira é gravado só pelo CRM
(eventos, importação por planilha com "Vendedor e-mail" e ações do gerente, `portfolios.md`); a fonte de
dados dos clientes nunca o define. Toda troca entra no Histórico da carteira da ficha (`clients.md`, "Dono do cliente e Histórico da
carteira").

## Abas

- **Minha carteira** e **Bolsão {total}**. A aba Bolsão (e a barra de abas) só existe com "Ver o
  Bolsão" (`conversations.bolsao`); sem ela, um link com `?aba=bolsao` abre a carteira. A aba fica na
  URL (`aba=bolsao`; padrão omitido) e troca com `AnimatePresence mode="wait"` + `tabMotionProps`. O
  total é o Bolsão inteiro da pessoa (`useClientBolsao` sem filtros), animado (`AnimatedNumber`).
- Abas no desenho de Configurações (`PAGE_TAB_CLASS_NAME`/`PAGE_TAB_LIST_CLASS_NAME`,
  `features/cadastros/components/page-tabs.ts`).

## Aba Minha carteira

`GET /api/{slug}/clients/portfolio` (`listPortfolio`; permissão `clients.portfolio`):

- **Visão** (`visao`): `minha` (padrão) = clientes em que a pessoa é o vendedor (`vendedorId =
  subjectId`, então respeita o "visualizar como"), nas filiais do escopo de `clients.view`. Clientes
  sem vendedor nunca entram (ficam no Bolsão). Em cobertura temporária ativa, entram também os
  clientes dos titulares que a pessoa cobre hoje (nas filiais do escopo). `equipe` = clientes **com** vendedor no escopo de
  `clients.view` (gerente: as filiais dele; Diretoria: a empresa toda); só para quem **não tem a
  carteira restrita** (`canSeeTeamPortfolio`) — com carteira restrita, 403 `PORTFOLIO_TEAM_FORBIDDEN`.
  `vendedor[]` só restringe, e só vale na equipe. A resposta traz `podeVerEquipe`.
- **Busca** (`busca`): a mesma de Clientes e do Bolsão (`clientSearchFilter`: campo `busca`
  ignorando acento e maiúsculas, documento com ou sem máscara, e celular ou fixo de qualquer contato
  ativo do cliente). Quando a regra única de busca das listas chegar aqui, trocar também.
- **Situação de compra** (`compras[]`, várias): `ativo`, `em_risco`, `inativo`, `sem_compra`, cada
  cliente pela regra da filial dele (ou da empresa). Sem a faixa "Em risco" em nenhuma regra,
  `em_risco` é ignorado e a opção some do filtro (`faixaEmRisco`).
- **Alerta** (`alerta[]`): `tarefa_atrasada` = só os clientes com tarefa atrasada visível à
  pessoa (a opção aparece só com `agenda.own`); `perto_bolsao` = na janela de aviso da Devolução ao
  Bolsão (a opção aparece só com a devolução ligada, `devolucaoAtiva`).
- **Importância** (`importancia[]`, várias): `alta`, `media`, `baixa`, `sem_compra` (inclui o
  cliente ainda sem cálculo).
- **Ordem** (`ordem`): `prioridade` (padrão) = primeiro os clientes com **tarefa atrasada** (trecho `_id ∈ atrasados`, os demais trechos com `_id ∉`) — só com "Tarefa atrasada no topo da
  Prioridade" ligado em Configurações › Carteira › Importância (padrão: ligado) —; depois os **Em risco**
  (pela importância, Alta → Sem compra, e a compra mais antiga); depois os demais pela **importância**
  (um trecho por nível: Alta, Média, Baixa, Sem compra), em cada um a última compra mais antiga primeiro e,
  no empate, o contato mais antigo (`carteiraContatoEm`); em Sem compra, quem tem compra registrada
  vem antes de "Sem registro" (pelo contato mais antigo e o nome). `nome`; `ultima_compra` = da compra mais
  antiga para a mais nova, "Sem registro" no fim; `faturamento` ("Faturamento em 12 meses") = do maior
  para o menor, sem faturamento no fim. A paginação (`offset`/`limit`) atravessa os trechos, com
  `countDocuments` de cada um. Índices `{ companyId, vendedorId, ultimaCompraEm }`,
  `{ companyId, vendedorId, importancia.ordem, ultimaCompraEm }` e `{ companyId, vendedorId,
  importancia.faturamento12m }`.
- **Item**: nome, cidade/UF e filial ("Cascavel/PR · Filial Cascavel"), vendedor (só na equipe),
  situação de compra (o mesmo `PurchaseStatusBadge` da ficha) e o selo da importância
  (`ImportanceBadge`), última compra ("02/08/2026 · há 80 dias"; sem compra, "Sem registro") com o
  faturamento abaixo ("R$ {valor} em 12 meses" ou "Sem faturamento em 12 meses"; `importancia`) e `lead { id, etapa }` = lead em andamento (`OPEN_STAGES`) do
  cliente na empresa; `proximoPasso` (`null` sem `agenda.own`) = próximo compromisso
  futuro `{ tipoNome, cor, data, inicio }` e as tarefas abertas (`tarefasAbertas`, `tarefaAtrasada`).
  Contam só as tarefas e compromissos que a pessoa vê: na visão Minha, os dela; na Da equipe, os do
  escopo (`client-next-step.ts`).
- Tela (`PortfolioTab`): painel FILTROS (`ListFilters`, com o contador) — busca, **Carteira**
  (`OptionTabs` Minha / Da equipe, só sem carteira restrita; voltar para "Minha" limpa o vendedor),
  **Vendedor** (só em "Da equipe", entra e sai animado), **Situação de compra** (`PurchaseStatusFilter`,
  o mesmo de Clientes), **Importância** (`ImportanceFilter`, o mesmo de Clientes) e **Ordenar por**. Filtros na URL (`usePortfolioFilters`, padrões omitidos).
  **Alerta** ("Com tarefa atrasada", com `agenda.own`), coluna **Próximo passo** (`NextStepCell`:
  "Reunião · 23/10, 14h", "2 tarefas abertas", "Tarefa atrasada" em destaque ou "Nada agendado").
  Lista em `InfiniteRowList` (rolagem infinita, virtualização acima de 50, entrada/saída animadas).
- **Estados** (troca animada): esqueleto; carteira vazia ("Carteira vazia", "Os clientes em que você
  é o vendedor aparecem aqui." e "Ver o Bolsão", só com a permissão, que abre a aba); "Da equipe"
  vazia ("Nenhum cliente na equipe"); sem resultado com filtros ("Nenhum cliente com esses filtros" +
  "Limpar filtros"); erro com "Tentar novamente".

## Movimentação da carteira

- Selos no item (`PortfolioMovementBadges`): **"Provisório: {nome} até dd/mm"** (`cobertura`, cobertura ativa
  do dono), **"Sem venda: volta ao Bolsão em {n} dias"** (`semVendaVoltaEm`, cliente em teste depois de sair do
  Bolsão — `portfolios.md`) e **"Volta ao Bolsão em {n} dias"** (`voltaAoBolsaoEm`, só na janela de aviso).
- Faixa animada **"{n} clientes voltam ao Bolsão em breve"** (`pertoDoBolsao`, toda a visão sem os filtros)
  com "Ver os clientes", que aplica o alerta `perto_bolsao`.
- **Pedir mais clientes** (com `clients.portfolio.request_more`): botão no topo e, na carteira vazia, no lugar
  de "Ver o Bolsão" para quem não vê o Bolsão; abre o painel `MyRequestsSheet` (formulário + "Meus pedidos").
- Aba Bolsão: menu **"Pedir para minha carteira"** (`clients.portfolio.request` + "Ver o Bolsão") e o selo
  "Pedido por {nome} em análise". Regras em `portfolios.md`.

## Ações por cliente

Clicar na linha (ou no nome) abre a ficha (`/[slug]/clientes/{id}`). Menu "…" (`ClientActionsMenu`):

- **Abrir a ficha**.
- **Abrir lead** (`/[slug]/funil/{clientId}`), quando o cliente tem lead em andamento e a pessoa vê o
  Funil (`funnel.view`) — no lugar de "Criar lead".
- **Criar lead ▸ Prospecção / Lead / Venda quente** (só com `funnel.create` e sem lead em andamento):
  o mesmo `POST /api/{slug}/leads` do "+" do Funil (`postLead`), cliente da base. Resposta otimista
  (`useCreateClientLead`): o menu vira "Abrir lead" na hora; em falha volta e o toast explica (ex.: 409
  "Já está no funil"). Sucesso: toast "Lead criado: {nome}" e o quadro do Funil é refeito.
- **Agendar compromisso** e **Nova tarefa** (com `agenda.own`): abrem os formulários de
  `modules/agenda.md` com o cliente (e o lead em andamento) já preenchidos.

Tempo real: a consulta fica sob `["clients", slug, "portfolio"]` (os eventos de clientes do
`useClientsRealtime` a refazem) e `usePortfolioRealtime` refaz com `lead-created`, `lead-moved`,
`lead-assigned`, `lead-updated`, `leads-bulk-updated`, `tasks-changed` e `appointments-changed`.

## Aba Bolsão

Sobre `GET /api/{slug}/clients/bolsao` (`clients.md`, "Bolsão de clientes"):

- Linha: nome, cidade/UF · filial, situação de compra, motivo (`motivoTexto`) e há quanto tempo
  ("Há 3 dias", "Hoje"), selo **"Conversa esperando há {tempo}"** e **Assumir** (com conversa
  esperando e `conversations.take`); menu com "Abrir a ficha".
- **Assumir** (`useTakeBolsaoClient`): `POST .../conversations/{id}/take` (o mesmo do Atendimento,
  que torna a pessoa vendedora do cliente) e abre `/[slug]/atendimento?conversa={id}`. O cliente sai
  da lista na hora (saída animada, total descontado); em falha volta. Se outro vendedor assumiu antes
  (409 `ALREADY_TAKEN`): "Outro vendedor assumiu este cliente."
- Filtros na URL com chaves próprias (`busca_bolsao`, `cidade`, `motivo`, `esperando=1`): busca,
  cidade (opções = `cidades` da resposta), motivo e "Com conversa esperando". O filtro de filial fica
  para a tela Carteiras.
- Vazio: "Nenhum cliente no Bolsão" e "Os clientes sem dono das suas filiais aparecem aqui."
- Quando um cliente sai do Bolsão (assumido, atribuído), `client-bolsao-changed` refaz a lista.
- "Pedir para minha carteira" e "Pedido por {nome} em análise": ver "Movimentação da carteira".

## Agente Classificador

Com o Classificador ligado, cada cliente mostra o selo da classe e a carteira ganha os filtros Classe e
Recompra na URL (`classe`, `recompra`). Ver `classificador.md`.

## Permissões

| Ação | Chave |
|---|---|
| Ver a tela (menu, rota e API) | `clients.portfolio` ("Ver a Minha carteira", grupo Clientes; exige `clients.view`) |
| "Da equipe" | sem chave própria: escopo de `clients.view` sem carteira restrita |
| Aba Bolsão | `conversations.bolsao` ("Ver o Bolsão") |
| Assumir do Bolsão | `conversations.take` (+ "Ver o Bolsão") |
| Criar lead / Abrir lead | `funnel.create` / `funnel.view` |

Bootstrap: Diretoria, Gerente (grupo `clientes`), Supervisor e Vendedor. Migração `portfolio-permission`
(uma vez, auditada) dá a chave aos perfis salvos com `clients.view`.

## Visitas na Minha carteira

Com Visitas ligado (`visitasAtivo` na resposta): alerta **"Visita vencida"** (`alerta=visita_vencida`, inclui
nunca visitado; `overdueVisitFilter`), selo do ciclo na coluna de situação (`VisitCycleBadge`: "Visita vencida
há {n} dias"/"Nunca visitado"), item `visita` e `localizacao` (raio do check-in no aparelho) em cada cliente e
"Fazer check-in" no menu "…" (com `visits.checkin`). Desligado, o alerta é ignorado e nada aparece. Ver
`visits.md`.

## Abas com caminho próprio (ZC-27)

As abas **Carteira** e **Bolsão** ficam no caminho (`/{empresa}/carteira/carteira|bolsao`, ZC-27), com os filtros na query string; o endereço antigo `?aba=bolsao` redireciona e `Pedir mais clientes` abre `/bolsao?pedido=…`. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
