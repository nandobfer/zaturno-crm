# Módulo: Dashboard

No comparativo de campanhas e no PDF, custos usam a moeda da Meta, sem soma entre moedas. O retorno só é calculado em BRL. Campanhas fora da janela da Meta ou sem dados suficientes não mostram custo zero nem impedem consultar as demais; os avisos acompanham o relatório.

Tela inicial da empresa com abas por papel, filtros na URL,
indicadores com tendência e estados independentes por aba. Gráficos com recharts (Chart do
shadcn), todos com tooltip, nas cores da empresa (`--chart-1..6`, sempre geradas da cor da marca por
`brandChartPalette`, aplicadas pela página; não são configuráveis). Padrão de gráficos:
`aicontext/use-para-atualizar-tema-e-componentes-ui.md`, "Gráficos".

## Onde fica

| Camada | Caminho |
|---|---|
| Schemas (query, abas) | `src/features/dashboard/schemas.ts` |
| DTOs | `src/features/dashboard/types.ts` |
| Regras puras | `src/features/dashboard/utils/{period,trend,tabs,format,campaign-report-aggregate,campaign-report-filters,goal-breakdown,sales-agent-aggregate,legacy-agent-url}.ts`; status/ritmo das metas em `src/features/campaigns/utils/goal-status.ts` |
| Rótulos (filas, cartões do Time) | `src/features/dashboard/constants.ts` |
| Serviços | `src/features/dashboard/services/{dashboard-scope,my-day,my-results,my-campaign-goals,team,results,base-and-campaigns,campaign-report,sales-agent-dashboard,sales-agent-scope}.ts`; meta financeira em lote `src/features/campaigns/services/campaign-goal-summary.ts` |
| Rotas | `src/app/api/[slug]/dashboard/{my-day,my-results,my-campaign-goals,team,results,base,campaigns,campaign-report,sales-agent,sales-agent/sessions}/route.ts` |
| Aba "Por campanha" | `src/features/dashboard/components/campaign-report/*` + `hooks/useCampaignReport.ts` |
| Aba "Agente Atendente" | `src/features/dashboard/components/sales-agent/*` + `hooks/useSalesAgentDashboard.ts` |
| Hooks | `src/features/dashboard/hooks/{useDashboardFilters,useDashboardTab,useDashboardQuery,useMyDay,useMyResults,useMyCampaignGoals,useTeam,useResults,useBase,useDashboardCampaigns,useTableSort}.ts` |
| Tela | `src/app/[slug]/dashboard/page.tsx` → `DashboardView` (`DashboardTabsBar`, `DashboardFilters`, `IndicatorCard`, `TabContent` (`Section` com "?" de ajuda), `charts/*`, `MyDayTab`, `MyResultsTab`, `TeamTab` + `TeamCards`/`SellersTable`/`UnassignedLeads`, `ResultsTab`, `BaseTab`, `CampaignsTab` + `CampaignsComparisonTable`) |

`/{slug}` redireciona para `/{slug}/dashboard` (é o destino do menu, do logo e do seletor de
empresa). A página resolve a empresa (`notFound()` para slug inexistente/sem acesso) e, se o cargo
restringe por filial e o usuário não tem filial vinculada, mostra o estado de escopo vazio
(`ProvisionalHome emptyScope`) em vez de números.

## Abas por papel e aba lembrada

`dashboardTabs(can)` deriva o papel das permissões:

| Quem | Abas |
|---|---|
| Tem `dashboard.base` (Diretoria/Administrador) | Resultados, Base, Campanhas |
| Tem `dashboard.team` (Gerente) | Time, Resultados, Campanhas |
| Só `dashboard.view` (Vendedor) | Minhas filas, Meus resultados |
| Sem `dashboard.view` | nenhuma (estado vazio) |

Qualquer papel com `dashboard.campaign_report` ganha "Por campanha" no **fim** da lista. Depois
dela entra "Agente Atendente" (`sales_agent.view`), só quando a empresa **usa o agente**
(`isSalesAgentInUse`: ligado ou com algum atendimento, calculado na página e passado como
`agentInUse` ao `DashboardView`).

Cada aba ainda exige a própria permissão (`TAB_PERMISSION`). A última aba escolhida fica no
`localStorage` (`crm-dashboard-tab`, via `useDashboardTab`); se o cargo não permitir mais, cai na
primeira disponível (`initialTab`). Barra de abas WAI-ARIA (setas/Home/End), sublinhado com
`layoutId` e troca de conteúdo com `AnimatePresence mode="wait"` (`tabSwap`). `?aba={aba}` na URL
(ex.: o endereço antigo `/{slug}/agente-vendedor`) escolhe a aba uma vez, vira a lembrada e sai da
URL; aba não permitida é ignorada.

## Filtros

Na URL (`useUrlFilters`, defaults omitidos), portanto preservados ao trocar de aba:

- `periodo`: `todo | hoje | 7d | 30d (padrão) | mes | personalizado`; em Personalizado, `de`/`ate`
  (`yyyy-MM-dd`) pelo `PresetDateRangeFilter` (só o calendário, `presets={[]}` — os botões de período já são os atalhos), enviados como meio-dia de Brasília para o servidor
  resolver início do dia inicial e fim do dia final. `de` depois de `ate` (ex.: link editado) vale
  como o mesmo intervalo na ordem certa: `useDashboardFilters` já devolve as datas ordenadas e
  corrige a URL, e `resolvePeriod` também ordena no servidor (nunca um período vazio nem 400).
- `campanha` (lista): só aparece para quem tem `campaigns.view` (alimentado por `GET /{slug}/campaigns`).
- `filial` (lista): só aparece quando `GET /{slug}/branches?para=dashboard` devolve mais de uma filial.

Filtros de tela só restringem: o servidor sempre aplica `companyId` + escopo do recurso.

A aba "Por campanha" esconde esses filtros e usa os próprios (ver abaixo).

## Tendência

Indicadores com período vêm como `{ valor, anterior, tendencia }` contra o período anterior de
mesmo tamanho. Variação menor que 2% é "estável"; sem comparação ("Todo o período", anterior
inexistente ou zero) é "sem base anterior". `IndicatorCard` anima o número (`AnimatedNumber`),
mostra seta + rótulo e o valor anterior. `null` é exibido como "sem dado", nunca zero.

## Abas

| Aba | Endpoint | Conteúdo |
|---|---|---|
| Minhas filas (antes "Meu dia" — renomeada quando surgiu a tela Meu dia do menu Vendas; o id `meu-dia` da aba continua, para a aba lembrada e os links) | `my-day` | Filas de ação das minhas conversas com destaque das críticas (cards + rosca "Minhas conversas por fila", críticas em vermelho); "Próximas ações" (até 8, link `/{slug}/atendimento?conversa={id}`); leads quentes (4–5) e recém-atribuídos (links `/{slug}/funil/{clientId}`) |
| Meus resultados | `my-results` | Cards de convertido, respostas, tempo médio de resposta e leads sem proposta (crítico quando > 0); medidor da taxa de conversão (sobre valor, com o valor anterior) e funil de valor "Do potencial ao convertido" (a coluna de `automacoes.primeiraCotacao` com o nome dela, carteira em cotação, convertido; com a automação desligada, todas as colunas de andamento com cotação aberta) — sem comparação com colegas; bloco "Metas das campanhas" (`my-campaign-goals`, ver "Metas das campanhas") |
| Time | `team` | Cartões interativos (aguardando, SLA estourado, sem responsável, abandonadas, paradas) que expandem a lista de conversas; "Carga por vendedor" (barras empilhadas: demais, aguardando no prazo, SLA estourado); vendedores com filial em ordem alfabética, sem ranking; leads sem responsável com seletor (`funnel.assign`) |
| Resultados | `results` | Convertido, cotação aceita de campanha, funil por etapa (`funil: Record<string, number>`, um degrau por coluna do quadro da empresa, na ordem dela; Perdido e Opt-out à parte; conta os leads com criação, mudança de etapa ou reabertura no período — `LeadEvent` `criacao`/`etapa`/`reabertura` —, cada um na etapa atual; coluna criada depois aparece pelo nome dela e coluna excluída some; "Todo o período" conta todos os leads do escopo), convertido por filial (`RankedBarsCard`: barras ordenadas por valor, 8 maiores no card e "Ver todas" em diálogo; regional no tooltip; sem dado no fim); para a Diretoria também rosca por regional e linha mês a mês contra o ano anterior (mês sem dado = lacuna); card "Metas das campanhas" (ver abaixo) |
| Base | `base` | Só agregados: clientes, novos (tendência), com WhatsApp, opt-out, taxa de opt-out, não identificados; rosca "Alcance pelo WhatsApp" (`alcance`: com WhatsApp e sem opt-out × opt-out × sem WhatsApp; opt-out vence) e clientes por filial (`RankedBarsCard`: ordenado pela quantidade, 8 maiores + "Ver todas") |
| Campanhas | `campaigns` | "Acompanhamento dos disparos" (agendadas, em envio e pausadas, nessa ordem e mais recentes primeiro; estado atual, **independe do período** e respeita só o filtro `campanha` — consulta própria, até 50) com anel de progresso do disparo (sem progresso enquanto o disparo pelo WhatsApp está em desenvolvimento); demais blocos usam as campanhas criadas no período; colunas de convertido por campanha (cor = situação) e pirulito da taxa de resposta; comparativo por campanha: disparos (enviados; hoje 0, disparo em desenvolvimento), taxa de resposta (respostas ÷ enviados), leads (`campanhaOrigemId`), opt-outs (clientes do público em opt-out depois do início), convertido (pela regra das linhas da campanha: as cotações aceitas dos leads da campanha em Convertido) e **meta financeira** (% atingida + status; "—" sem meta). Todas as colunas ordenam (`useTableSort` + `SortableTableHead`: 1º clique do maior para o menor, texto A→Z; "—" sempre no fim; linhas reordenam com `motion.tr`). Para a Diretoria com `dashboard.campaigns.costs`: **custo real** da Meta (ZC-37: um `pricing_analytics` por número de envio no período de todas as campanhas dele, pontos recortados pela faixa de dias de cada campanha e rateados por `shareCampaignCost` — `campaigns.md`, "Custo real"; `custoParcial` enquanto alguma está em andamento ou concluída há menos de 24 h; falha da Meta → "—" com `custoIndisponivel` "Não foi possível obter o custo real na Meta."; número removido → "—"), retorno (`convertido ÷ custo`) e taxa de opt-out; o PDF usa os mesmos campos (`services/campaigns-dashboard.ts`) |

**Valor convertido em todas as abas** (`features/dashboard/services/converted-value.ts`): o lead vale a
soma das suas cotações aceitas. Vale para Convertido de Meus resultados (`convertedValueTotal`),
Resultados (convertido, cotação aceita de campanha, por filial e mês a mês — `convertedValueByLead`), o
comparativo da aba Campanhas e as metas (pelas linhas da campanha). A taxa de conversão de Meus
resultados continua sobre as cotações (aceitas ÷ criadas). O Agente Atendente continua com as cotações dele.

## Aba "Por campanha" (relatório de uma campanha)

`GET /api/{slug}/dashboard/campaign-report` (`dashboard.campaign_report`), serviço
`services/campaign-report.ts`. Resultado de **uma** campanha já disparada (`disparo.iniciadoEm`),
dentro do escopo de campanhas; sem escolha, abre a mais recente. Base: uma linha por cliente do
público (`features/campaigns/services/campaign-client-rows.ts`, compartilhada com a tela de
clientes da campanha).

**Cabeçalho:** código, nome e pílula de status, mais a vigência do disparo: "Disparo desde
dd/mm/aaaa até dd/mm/aaaa" com os envios concluídos; sem conclusão, "· pausado" para campanha
Pausada e "· em andamento" para as demais.

**Filtros (na URL, próprios da aba):** `campanhaId`, `diaDe`/`diaAte` (atalhos Hoje, Ontem e
Últimos 7 dias; "Ver toda a campanha" limpa), `regional`, `filiais`, `vendedores` (os três últimos
com os mesmos nomes da tela de clientes). Encadeados (regional → filial → vendedor): as opções saem
das linhas já no escopo do usuário (`utils/campaign-report-filters.ts`) e valor fora delas (ex.:
editado na URL) é descartado — o filtro nunca amplia. Regional/filial só aparecem com mais de uma
opção; vendedor (com "Sem responsável") não aparece para quem tem `carteira` restrita.

**Atribuição:** o cliente vai para a filial e o vendedor do lead da campanha (o do envio; senão o
criado pela campanha); sem lead, filial do cliente e vendedor do envio. A regional vem da filial.
Escopo `dashboard.view` (filial, carteira) aplicado sobre essa atribuição.

**Regras:**
- Contatado: entregue/lida em ao menos um contato; dia do contato = dia do envio entregue.
- Motivos de não contato (situação atual, `campaigns/utils/recipient-contact.ts`): na fila;
  Sem WhatsApp (Meta 131026); Limite ou bloqueio (131049, 131048, 131056, 130429); Optou por não
  receber marketing (131050); Enviado, não entregue / aguardando entrega (prazo **configurado pela
  empresa**, padrão 24 h); Outros motivos. "Aguardando entrega" e "Outros" só aparecem com clientes.
  Falhas anteriores à gravação do `metaCode` caem em "Outros motivos".
- Convertido: lead em Convertido com cotação **aceita**; valor = soma dos `total` das aceitas — só os
  itens que o cliente levou, ver `funnel.md`, "Itens aceitos"; dia = quando o lead foi para Convertido
  (`LeadEvent`) (`campaign-client-rows.ts`).
- **Indicadores de volume** (configurados em Configurações → Dashboards): por indicador ativo, soma
  das quantidades cujo produto está numa das categorias do indicador (categoria atual; comparação sem
  acento/caixa) — dos itens
  **aceitos** das cotações aceitas. Item antigo de cotação sem `productId` resolve o produto pelo item da
  oferta. Nada fixo no código: sem indicador, não há card, coluna nem ordenação de volume.
- Recorte de dias (limitado à vigência do disparo): contatados, entrega, respostas, convertidos,
  valor e volumes contam só o período; público, motivos e etapas são a situação atual.
- Metas: a conversão conta até a data fim do período (`convertedInGoalPeriod`).

**Blocos:** cabeçalho (situação, vigência, "Ver clientes da campanha" levando regional/filial/
vendedor efetivos e "Abrir campanha"); indicadores (Clientes, Contatados, Não contatados,
Convertidos, Valor convertido + um por indicador de volume); funil; pizza com × sem contato;
colunas por etapa; barras por responsável; ranking; rosca de motivos com origem; entrega
(público → enviadas → entregues → lidas → responderam, em clientes); evolução diária (últimos
92 dias, dias fora do recorte esmaecidos, acumulado em % do público).

**Ranking** (`dashboard.ranking`, exceção controlada à carteira): todos os vendedores, só nome e
resultado (vendas, cada volume e valor, mais % de conversão sobre as oportunidades); ordena por
quantidade, por volume de cada indicador ou por valor; "(você)" destacado (aparece mesmo sem venda
quando tem oportunidades). Com filial restrita alterna "Minhas filiais" (filiais do escopo +
regional/filial escolhidas, **ignora** o filtro de vendedor) × "Empresa" (empresa inteira).

**Tempo real:** `useCampaignReportRealtime` refaz o relatório e a tela de clientes em
`campaign-updated` e nos eventos de lead (no máximo a cada 5 s); em disparo também a cada 60 s
(quem tem filial restrita não recebe `campaign-updated`, publicado só no canal da empresa).

Privacidade: o DTO nunca traz nome nem documento de cliente; a lista nominal fica na tela de
clientes da campanha (`campaigns.md`).

Atribuir lead no Time: remove o lead da lista na hora (resposta otimista), chama `useAssignLeads`
do funil e recarrega o Time; em falha a lista volta e o toast explica o motivo.

**Agente Atendente nesta campanha** (só com `sales_agent.view` e quando o agente atendeu clientes
da campanha): atendimentos, passagens, cotações do agente, conversão e valor convertido, pelas
regras da aba "Agente Atendente", no recorte de dias e nas filiais escolhidas (`agente` no DTO).

## Aba "Agente Atendente"

Substitui a antiga tela `/{slug}/agente-vendedor` (o endereço redireciona para
`/{slug}/dashboard?aba=agente-vendedor`, levando os filtros; período 7 → "7 dias", 30 → padrão, 90 →
personalizado dos últimos 90 dias — `utils/legacy-agent-url.ts`). Permissão `sales_agent.view`
(grupo Dashboard, escopos `filial` e `carteira`).

`GET /api/{slug}/dashboard/sales-agent` (blocos) e `GET .../sales-agent/sessions` (lista
paginada), com os filtros do dashboard (`periodo`, `de`, `ate`, `campanha`, `filial`) e os do
agente (`motivo`, `destino` vendedor|bolsao, `cotacao` com|sem, `segmento`, `grupo`
jogadas|controle) — todos na URL e valendo para todos os blocos. Campanha = campanha do atendimento
(`AgentSession.campanhaId`); filial = filial do atendimento.

**Escopo** (`services/sales-agent-scope.ts`): `filial` pela filial do atendimento; `carteira`
conforme Configurações → Dashboards (`settings.md`): responsável do lead (padrão: próprios e sem
responsável, por `$lookup` no lead), destino da passagem (`destino.userId`: próprio, Bolsão ou não
passado) ou só a filial.

**Regras de cálculo** (`utils/sales-agent-aggregate.ts`, puras):
- Atendimentos entram pelo início (`iniciadoEm`) no período. **% com cotação** = atendimentos com
  cotação do agente (`quoteId`) ÷ atendimentos.
- **Cotação do agente** = `Quote.origem = "agente"` ou com envio feito pelo agente
  (`envios.userId = null`). Conta na **conversão** e no **valor convertido** quando `status = aceita`,
  `aceitaEm` no período e **dentro da validade do último envio** (sem prazo ou nunca enviada: conta).
  Valor = `total` da cotação aceita (mesmo com itens ajustados pelo vendedor). Cotação do vendedor
  nunca conta.
- Cada cotação é atribuída a um atendimento (`quoteId`; senão o último do mesmo lead iniciado até
  a criação da cotação); escopo e filtros valem sobre esse atendimento, mesmo de outro período.
- **Conversão (%)** = cotações do agente aceitas ÷ atendimentos do período.
- Período anterior de mesmo tamanho (`resolvePeriod`); "Todo o período" sem comparação (cards sem
  variação). Taxas sem atendimento são "sem dado".

**Blocos** (resultado → análise → lista; vazio do bloco = "Sem dados no período"; sem nenhum
atendimento, `EmptyState` "Nenhum atendimento no período" com "Limpar filtros" quando há filtro):
1. Indicadores (Atendimentos, Passagens, % com cotação, Conversão, Duração média) com a variação em %
   (`IndicatorCard variation`: "▲ 12%").
2. Funil do agente (Atendimentos → Com cotação do agente → Convertidos, com % sobre a etapa anterior,
   limitada a 100%) e, ao lado, os cards Valor convertido e **Passados ao vendedor** (= KPI
   Passagens, com a divisão Vendedor × Bolsão da rosca Destino). A passagem não é etapa do funil: o
   agente converte sem passar e quem é passado pode não ter cotação do agente — como etapa, ela
   zerava o funil antes de "Convertidos". O funil não é configurável.
3. Evolução (`LinesChart`): atendimentos, passagens (data da passagem) e conversões (data do aceite);
   por dia até 31 dias, por semana acima.
4. Motivos de passagem (barras, do maior para o menor) e Destino (rosca Vendedor × Bolsão). Abaixo, **Mensagens de robô
   ignoradas** (ZC-69): total animado e por motivo, contado das pílulas `agente_robo` do período, no mesmo escopo de
   filial e carteira dos atendimentos (`DTO.robo`); motivo, destino, cotação, segmento e grupo não se aplicam e, com filtro
   de campanha, o total é zero.
5. Por segmento (atendimentos, % com cotação, conversão) e Jogadas (oferecidas = aceitas + recusadas,
   aceitas, % de aceite).
6. Com jogadas × Controle (% com cotação, conversão, % de atendimentos com jogada aceita) — só
   com atendimentos de controle no período (entra/sai com `AnimatePresence`).
7. Por filial (atendimentos, passagens, % com cotação, conversão, valor convertido).
8. Lista de atendimentos (cada linha abre `/{slug}/atendimento?conversa={id}`).

Clicar num motivo, destino, segmento ou grupo aplica o filtro (clicar de novo tira) e atualiza a
aba toda e a lista. `BarsChart`/`DonutChart` aceitam `onSelect`/`selected`; os botões de teclado
ficam em `ChartSelectButtons` (aparecem ao receber foco). Tempo real: `useSalesAgentRealtime`
refaz a aba em `conversation-updated`/`conversation-taken`/`lead-moved` (no máximo a cada 5 s).

**Aba Campanhas:** com `sales_agent.view`, a tabela comparativa ganha "Atendimentos do agente" e
"Conversão do agente" (`agentCampaignSummaries`, toda a vida da campanha); "—" quando o agente
não atendeu.

## Privacidade

As visões da Diretoria (Resultados, Base, Campanhas) nunca exibem nome ou documento de cliente: os
DTOs dessas abas não carregam esses campos.

## Metas das campanhas

As metas cadastradas na campanha (`campaigns.md`, "Regras, metas e período") aparecem no
dashboard com a MESMA regra do detalhe da campanha (realizado sobre `campaign-client-rows.ts`).

**Ritmo esperado e status** (`campaigns/utils/goal-status.ts`, um só lugar para todas as telas):
- Fase: abortada, ou envios concluídos com a data fim passada, ou hoje depois da data fim =
  encerrada; antes da data início = não iniciada; senão em andamento. Sem período (campanha
  antiga): sem ritmo.
- Ritmo (só em andamento; marca na barra + "Ritmo esperado hoje"): financeira e conversão =
  meta × dias passados ÷ dias do período (conta o 1º dia e hoje: dia 10 de 30 = 33%);
  acionamento = meta × envios que o **plano de envio** previa até agora ÷ total do plano (dias
  anteriores inteiros + a fração já passada da janela de hoje). O plano é a cópia
  `disparo.planoEnvio` gravada na aprovação (e regravada em "Iniciar agora");
  campanha antiga sem cópia recalcula com o limite atual da Meta e, se a Meta falhar, fica sem
  ritmo de acionamento.
- Status (texto + cor, `GOAL_STATUS_LABEL`/`GoalStatusBadge`): Aguardando o realizado
  (personalizada sem realizado) → Atingida (realizado ≥ meta, a qualquer momento) → Não atingida
  (encerrada) → Não iniciada → No ritmo / Abaixo do ritmo. Personalizadas: só Aguardando,
  Atingida e Não atingida, sem ritmo; mostram "Informado por {nome} em dd/mm/aaaa".
- Componentes compartilhados: `campaigns/components/goals/{GoalProgress,GoalStatusBadge}.tsx`
  (também no `CampaignGoalsCard` do detalhe da campanha).

**Por campanha** — bloco "Metas da campanha" (`CampaignGoalsBlock`) logo abaixo do cabeçalho;
`CampaignReportDto.metas` (`null` = "Esta campanha não tem metas."). Meta e realizado são da
campanha INTEIRA: regional/filial/vendedor não mudam. Meta financeira e meta de conversão têm
detalhamento (`utils/goal-breakdown.ts`, `GoalBreakdownTable` com `OptionTabs` Filial/Vendedor):
realizado e participação no total, do maior para o menor (só linhas com realizado ou dentro do
filtro; "Sem filial"/"Sem responsável" como linhas). Financeira = valor convertido; conversão =
clientes acionados convertidos (com a taxa da linha) e participação sobre os convertidos. Com
filtro: "Filtro atual: {rótulo} · {valor} ({%} do realizado)" e as linhas com clientes dentro do
filtro ficam destacadas (`data-filtrada`). Visibilidade segue o ranking: por Filial para todos
com a aba; por Vendedor só com `dashboard.ranking`.

**Campanhas** — coluna "Meta financeira" (`metaFinanceira: { progresso, status } | null`) via
`financialGoalSummaries` (só campanhas com meta financeira; antes da aprovação sem realizado).

**Resultados** — card "Metas das campanhas" (`metasCampanhas`, `CampaignGoalsSummaryCard`):
campanhas aprovadas do escopo de campanhas (`campaignScopeFilter`) e do filtro `campanha`, com
meta financeira e período cruzando o período filtrado: "N de M campanhas atingiram a meta
financeira" (em andamento conta quando já chegou à meta), total realizado × total das metas com a
% e "Ver campanhas" (abre a aba Campanhas, se o cargo a tiver). Nenhuma → "Nenhuma campanha com
meta no período.".

**Meus resultados** — `GET /api/{slug}/dashboard/my-campaign-goals` (`dashboard.view`,
`useMyCampaignGoals`, independe do período): campanhas da empresa em andamento (aprovadas, não
abortadas, período vigente) com clientes atribuídos ao `subjectId` (mesma atribuição do
relatório). Mostra meta/realizado/ritmo/status da campanha inteira e só a contribuição do
vendedor ("Você: R$ …" na financeira, "Você: N clientes convertidos" na conversão), nunca números
de outros vendedores. Sem campanha, o bloco não aparece.

## Relatório em PDF pelo assistente (ZC-30)

Cada aba (e as telas do Classificador) pode virar um relatório em PDF pelo Agente Assistente ou pelo MCP
(`relatorio_pdf_gerar`). O relatório chama o **mesmo serviço** da aba com a query validada pelo mesmo schema, então o
mesmo período e filtros dão os mesmos números da tela; a permissão exigida é a da aba. Ver `modules/reports.md`.

## Guia de primeiros passos (ZC-24)

A tela tem um guia de fábrica (`modules/guides.md`). Elementos identificados: `dashboard.abas` (barra de abas),
`dashboard.aba.<aba>` (uma por aba, com a permissão dela; o guia pula as que o perfil não vê), `dashboard.filtros` e
`dashboard.painel` (gráficos e indicadores da aba aberta).

## Estados

Cada aba tem a sua consulta (TanStack Query, `["dashboard", slug, endpoint, filtros]`) e o seu
`TabContent`: skeleton no carregamento, `ErrorState` com "Tentar novamente" e `EmptyState` quando
não há dados. Erro em uma aba não afeta as outras.

## Testes

- `__tests__/features/dashboard/trend.test.ts` — período e tendência.
- `__tests__/app/api/dashboard.test.ts` — rotas, permissões, escopo e 404.
- `__tests__/features/dashboard/DashboardTabs.test.tsx` — abas por permissão, aba lembrada,
  filtros preservados na URL, estados independentes, "sem dado", 404 da página, a aba "Por
  campanha" (posição, cards de volume, atalho com filtros, ranking, vazio, metas com filtro atual e
  detalhamento) e as metas em Resultados, Campanhas (coluna ordenável) e Meus resultados.
- `__tests__/features/campaigns/goal-status.test.ts` — ritmo esperado e status das metas.
- `__tests__/features/dashboard/campaign-report-utils.test.ts` — recorte de dias, agregação,
  ranking por volume e filtros encadeados/sanitizados.
- `__tests__/app/api/campaign-report.test.ts` — relatório (volume só das categorias configuradas,
  recorte, escopo por papel, filtro fora do escopo, ranking, metas com ritmo/status/detalhamento,
  Meus resultados e bloco do agente) e clientes da campanha (404/403).
- `__tests__/app/api/dashboard.test.ts` também cobre o card de metas de Resultados e a coluna Meta
  financeira da aba Campanhas.
- `__tests__/features/dashboard/sales-agent-aggregate.test.ts` — cotação do agente, validade,
  atribuição, funil sem a passagem (regressão), evolução dia/semana, variação, jogadas, grupos e filial.
- `__tests__/app/api/sales-agent-dashboard.test.ts` — aceite em outubro de cotação de setembro,
  cotação do vendedor fora, filtros, regras de carteira, resumo por campanha, rotas (403/404/400).
- `__tests__/features/dashboard/legacy-agent-url.test.ts` — redirecionamento do endereço antigo.
- `DashboardTabs.test.tsx` também cobre a aba "Agente Atendente" (posição, empresa sem agente,
  `?aba=`, variação, clique no motivo, grupos condicionais, vazio) e as colunas do agente na aba
  Campanhas.

## Abas com caminho próprio (ZC-27)

As abas do Dashboard (**Minhas filas, Meus resultados, Time, Resultados, Base, Campanhas, Por campanha, Agente Atendente**) ficam no caminho (`/{empresa}/dashboard/<aba>`, ZC-27), com os filtros na query string preservados na troca. O caminho-base leva à última aba lembrada no navegador (`localStorage`) ou à primeira visível; a aba que o cargo não vê redireciona. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
