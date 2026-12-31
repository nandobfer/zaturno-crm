# Módulo: Central de alertas

O CRM avisa o que exige ação: atividade vencida, lead sem dono, proposta sem resposta, lead parado,
visita atrasada e lead sem próxima ação. Os avisos ficam no **sino** da barra superior e na tela
**Alertas** (`/[slug]/alertas`); cada empresa escolhe em **Configurações › Alertas** quais tipos usa e o
prazo de cada um. Os alertas aparecem **só no CRM**: nada vai por WhatsApp, e-mail ou mensagem.

## Onde fica

| Parte | Caminho |
|---|---|
| Constantes (tipos, faixas, prazos, limites, textos) | `src/features/alerts/constants.ts` |
| Schemas Zod (configuração, ignorar, filtros) | `src/features/alerts/schemas.ts` |
| Regras por tipo | `src/features/alerts/rules/{task-proposal-rules,lead-rules,visit-rule}.ts` |
| Motor (reconciliação do ciclo) | `src/features/alerts/services/alert-engine.ts` |
| Rotina `central-de-alertas` | `src/features/alerts/services/alert-job.ts` (registrada em `cron-scheduler.ts`; job em `lib/integrations/catalog.ts`) |
| Leitura e ações | `src/features/alerts/services/alert-service.ts` |
| Configuração | `src/features/alerts/services/alert-settings-service.ts` |
| Modelos | `Alert` (`alerts`), `AlertSettings` (`alert_settings`) |
| APIs | `src/app/api/[slug]/alerts/**`, `src/app/api/[slug]/settings/alerts/route.ts` |
| Telas | `components/AlertsView.tsx` (tela), `components/bell/AlertsBell.tsx` (sino), `components/settings/AlertSettingsTab.tsx` (aba) |
| Migração | `src/lib/db/migrations/alerts-permissions.ts` |

## Tipos

| Tipo (`tipo`) | Quando abre | Responsável | Prazo padrão (limites) | Faixa |
|---|---|---|---|---|
| Atividade vencida (`atividade_vencida`) | **Tarefa** aberta com prazo + tolerância já passado (dia de Brasília). Compromisso **não** entra (decisão D1: compromisso não tem status "concluído") | Responsável da tarefa | 0 dias de tolerância (0–30) | Agir agora |
| Lead sem responsável (`lead_sem_responsavel`) | Lead aberto (`emAndamento: true`, `OPEN_LEAD_FILTER` — fora da Venda e dos desfechos) sem responsável há mais de N horas desde a entrada (ou desde que perdeu o responsável, `ultimaAtribuicaoEm`, se depois) | Ninguém (aparece na Equipe) | 2 h (1–168) | Agir agora |
| Proposta sem resposta (`proposta_sem_resposta`) | Versão vigente (sem `substituidaEm`/`canceladaEm`), sem resultado (`responseStatusOf` = `sem_resposta`), último envio não falho há N **dias úteis** (mesmo horário, segunda a sexta, sem feriados) e nenhuma `Message` de entrada na conversa depois desse envio | Responsável da proposta | 2 dias úteis (1–30) | Atenção |
| Lead parado na etapa (`lead_parado`) | Lead aberto (`emAndamento: true`), com responsável, `ultimaMovimentacaoEm` há mais de N dias | Responsável do lead | 7 dias (1–180) | Atenção |
| Visita atrasada (`visita_atrasada`) | Empresa com **Visitas ligadas**; cliente com vendedor cuja última visita (`ultimaVisitaEm`; nunca visitado = desde a entrada na base) passou do ciclo pela Importância (`visit-cycle.ts`) há pelo menos N dias (N = 0: assim que vence). Entregue funcionando, pois Visitas trouxe o ciclo | Vendedor do cliente | 7 dias além do ciclo (0–180) | Atenção |
| Sem próxima ação (`sem_proxima_acao`) | Lead aberto (`emAndamento: true`), com responsável **e com cliente** (tarefa e compromisso exigem cliente), sem tarefa aberta nem compromisso agendado que ainda não terminou **para o cliente**, há N dias contados da entrada do lead ou da última atividade concluída (`concluidaEm`), cancelada (último `historico.em`) ou já realizada (`fimEm`) | Responsável do lead | 1 dia (1–60) | Acompanhar |
| Custo do WhatsApp perto do limite (`custo_whatsapp`, ZC-45, grupo **Custos** "Gasto com WhatsApp e limites") | Gasto estimado do ciclo (mês do plano) ≥ percentual de aviso do limite considerado, por escopo (total da empresa e/ou cada número). **Nasce desligado** (`padraoLigado: false`). Configuração própria (`config`, `whatsappCostAlertConfigSchema` em `features/whatsapp/costs/alert-config.ts`): aviso 50–99 (padrão 80), crítico > aviso até 100 (padrão 100), limite `menor`/`plano`/`empresa`/`numero`, escopo `{ empresa, numeros: "todos" \| ids }`, `faixaTopo` (padrão ligado). Percentual pelo mesmo `spendPercent` das barras e do bloqueio | Ninguém, sem filial (aparece na Equipe para quem tem `settings.whatsapp.costs.view`) | Sem prazo (ciclo = mês do plano) | Aviso → Atenção; crítico → Agir agora (`AlertOccurrence.faixa`) |
| Título vencido, Equipe em campo, Carteira desbalanceada | "Em desenvolvimento" (sem motor): dependem da consulta de títulos dos clientes e do painel por vendedor | — | — | — |

Cada alerta guarda **"Por que apareceu"** (`porque`, com as datas do caso, atualizado a cada avaliação) e
mostra **"Fecha sozinho quando"** (fixo por tipo, `ALERT_TYPE_DEFS[tipo].fechaQuando`).

## Ciclo (motor `reconcileAlerts`)

- **Ocorrência** = `chave` dentro do tipo, única por empresa (índice `{companyId, tipo, chave}`):
  - tarefa + prazo (adiar abre uma nova);
  - lead + início da falta de dono;
  - proposta + último envio (reenviar abre uma nova);
  - lead + última mudança de etapa;
  - cliente + última visita;
  - lead + data de base da próxima ação;
  - custo do WhatsApp: `{início do ciclo}:{empresa | numeroId}:{aviso | critico}` — subir de faixa fecha a de aviso e
    abre a crítica; virar o ciclo ou voltar abaixo do aviso fecha sozinho. Botão "Abrir custos" (`whatsapp_costs` →
    `/{slug}/configuracoes/whatsapp/custos`). Avaliado pela rotina, no "Salvar alertas" e na hora em que um limite é
    salvo (`evaluateAlertType`).
- Ocorrência sem alerta → **Aberto** com o histórico "Alerta criado" ("Rotina de alertas").
- Alerta aberto → acompanha o registro: responsável, filial e textos. A troca de responsável passa o alerta
  ao novo responsável.
- Alerta que **fechou sozinho** e cuja ocorrência volta → **reabre**, com o histórico "Alerta reaberto".
- Resolvido ou ignorado → a mesma ocorrência **não volta**.
- Aberto sem ocorrência, ou o tipo desligado → **Fechou sozinho**.
- Status: `aberto`, `fechou_sozinho`, `resolvido`, `ignorado`. Abas: Abertos / Resolvidos (os resolvidos à
  mão e os que fecharam sozinhos) / Ignorados.
- Escritas por `bulkWrite` condicional ao status (sem corrida com a ação da pessoa). Chave duplicada (rotina e
  "Salvar alertas" ao mesmo tempo) conta como sucesso; antes de gravar, o motor confere de novo se o tipo segue
  ligado (desligar durante a avaliação não reabre nada).
- Teto de 5000 ocorrências por tipo e empresa (`RULE_LIMIT`, ordem por `_id`): no teto, a lista pode estar
  incompleta e nada fecha por ausência naquela rodada.
- Tipo com `ALERT_TYPE_DEFS[tipo].ignoravel = false` fecharia só com **Marcar como resolvido** (409
  `ALERT_NOT_IGNORABLE`, fora do lote). Nenhum tipo ativo usa hoje.

## Rotina e reavaliação

- `central-de-alertas`: interna, a cada **15 min**, **nasce desligada**. É o mesmo agendador no Docker
  (`instrumentation.ts`) e na Vercel (cron do tick). Implantação: configurar Configurações › Alertas de
  cada empresa e só então ligar a rotina em Integrações › Crons; ligada antes, a primeira rodada abre os
  alertas de todos os tipos com o prazo padrão.
- Com a rotina desligada nada abre nem fecha sozinho, exceto ao **Salvar alertas** (abaixo), que avalia a
  empresa salva.
- `runAlertRoutine` avalia as empresas ativas, começando pelas avaliadas há mais tempo
  (`AlertSettings.avaliadoEm`), com orçamento de 45 s. A empresa que não couber fica para a próxima execução.
- Um tipo com erro não impede os outros.
- **Salvar alertas** reavalia a empresa na hora (`evaluateCompanyAlerts`). Se falhar, a rotina termina
  ("Os alertas são reavaliados em instantes").

## Quem vê e quem faz

| Permissão | Libera | Bootstrap |
|---|---|---|
| `alerts.view` (grupo **Alertas**, escopos `filial → filialId`, `carteira → responsavelId`) | Sino, menu Alertas (abaixo de Dashboard, com contador) e tela | Diretoria, Gerente, Supervisor, Vendedor |
| `alerts.resolve` | Marcar como resolvido e Ignorar | idem |
| `alerts.bulk_ignore` (exige `alerts.resolve`) | Ignorar em lote na tela Alertas (os filtrados e os selecionados) | Só o Gerente (grupo `alertas`); Diretoria, Supervisor e Vendedor recebem as folhas `alerts.view` + `alerts.resolve` |
| `settings.alerts.view` | Aba Configurações › Alertas (somente leitura) | Diretoria (Gerente pelo grupo) |
| `settings.alerts.edit` (`sensitive`) | Ligar, desligar e mudar prazos | Gerente (grupo `configuracoes-alertas`) |

- **Meus**: `responsavelId = subjectId` (respeita o "visualizar como"). O tempo real avisa o responsável.
- **Equipe**: `alerts.view` com a carteira **sem restrição** (`canSeeTeamAlerts`, mesmo critério de
  `agenda.team`). Mostra os alertas das filiais do escopo, inclusive os sem responsável.
- **Custo do WhatsApp (R6, ZC-45)**: na Equipe, `alertVisibilityFilter` inclui `custo_whatsapp` da empresa **sem** o
  filtro de filial para quem tem `settings.whatsapp.costs.view`, e o exclui para quem não tem (vale para lista, resumo e
  sino). A exceção é restrita a esse tipo. A mesma regra decide a faixa de custo no topo (`company-plan.md`).
- O Vendedor (carteira restrita) não tem a aba Equipe: `visao=equipe` dá 403 `ALERTS_TEAM_FORBIDDEN`.
- Alerta fora do que a pessoa vê → 404. Ação sobre alerta fechado → 409 `ALERT_ALREADY_CLOSED`
  ("Este alerta já foi fechado").
- No "visualizar como", resolver e ignorar dão 403 `VIEW_AS_READ_ONLY`.
- **Migração `alerts-permissions`** (uma vez, auditada):
  - `alerts.view` + `alerts.resolve` para quem tem `dashboard.view`;
  - `settings.alerts.view` para os cargos `diretoria` e `gerente`;
  - `settings.alerts.edit` para o `gerente`.
  - Tirar a chave depois não a devolve.
- **Migração `alerts-bulk-ignore-permission`** (uma vez, auditada, roda depois da `alerts-permissions`):
  `alerts.bulk_ignore` para os cargos `gerente` que já têm `alerts.resolve`.

## APIs (`withCompanyRoute`: 401 → 404 genérica → 403)

| Rota | Permissão | Retorno |
|---|---|---|
| `GET /api/{slug}/alerts?aba&visao&tipo&responsavel&pagina` | `alerts.view` | `AlertListDto`: páginas de 50 (`pagina` 0, 1, 2…; `temMais` indica a próxima) com os alertas (abertos pela abertura, os demais pelo fechamento, mais novos primeiro), contagem por aba, `podeVerEquipe` e os responsáveis com abertos (`responsavel=sem` = sem responsável) |
| `GET /api/{slug}/alerts/summary` | `alerts.view` | Contagem Meus/Equipe e até 8 abertos por aba (faixa, depois o problema mais antigo) |
| `GET /api/{slug}/alerts/{id}` | `alerts.view` | Detalhe com o histórico (mais recente primeiro) |
| `POST /api/{slug}/alerts/{id}/resolve` | `alerts.resolve` | Fecha como resolvido (sem motivo) |
| `POST /api/{slug}/alerts/{id}/ignore` | `alerts.resolve` | `{ motivo, detalhe }` |
| `POST /api/{slug}/alerts/bulk-ignore` | `alerts.bulk_ignore` | `{ visao, tipo, responsavel?, motivo, detalhe }` (filtrados) ou `{ visao, ids, motivo, detalhe }` (selecionados) → `{ ignorados, restantes }` |
| `GET`/`PUT /api/{slug}/settings/alerts` | `settings.alerts.view` / `.edit` | Tipos com ligado, prazo, limites e avisos; `PUT` grava, audita e reavalia |

- **Ignorar**:
  - motivo obrigatório: `ja_tratei`, `cliente_aguardar`, `nao_se_aplica` ou `outro` ("Escolha o motivo");
  - detalhe de até 500 caracteres, obrigatório em `outro` ("Conte o motivo").
- O motivo e o detalhe ficam no fechamento **e** na entrada "Ignorado" do histórico.
- **Ignorar em lote** (`bulkIgnoreAlerts`), em um de dois modos:
  - **os filtrados**: o cliente manda só os filtros (o **Tipo** é obrigatório: sem ele e sem `ids`, 400
    "Escolha o tipo de alerta"); o servidor refaz a busca da tela (`alertVisibilityFilter` + `listFilter` na
    aba Abertos, Responsável só na Equipe);
  - **os selecionados**: `ids` marcados na lista, de 1 a `ALERT_SELECTION_MAX` (200; acima, 400 "Selecione até
    200 alertas por vez"), de qualquer tipo; o servidor só ignora os abertos que a pessoa vê
    (`alertItemFilter`: os próprios e, com a Equipe, os do escopo). Id de outra empresa, fora do escopo ou
    inexistente é descartado sem erro e não entra na conta;
  - até `ALERT_BULK_LIMIT` (5.000) por vez, os mais recentes primeiro; acima disso, `restantes: true` e o
    aviso "Foram ignorados 5.000 alertas. Repita para ignorar os demais.";
  - `updateMany` condicionado a `status: "aberto"`: o que fechou no meio do caminho não entra na conta;
  - fechamento e histórico com `emLote: true` ("Ignorado em lote"); como no Ignorar de um, não volta para a
    mesma ocorrência;
  - Equipe sem a carteira sem restrição → 403; "visualizar como" → 403 `VIEW_AS_READ_ONLY`.
- **Auditoria**: `Alerta/ATUALIZAR` (status, motivo e detalhe), uma `Alerta/ATUALIZAR` por lote
  (`entidadeId: "lote"`, quantidade, filtros ou `{ selecionados: N }`, motivo) e `ConfiguracaoAlertas/ATUALIZAR` (antes e depois).
- **Tempo real do lote**: um `alerts-changed` só, nas filiais e nos responsáveis tocados.

## Tempo real

- **Evento** `alerts-changed`, disparado só pelo servidor depois de gravar. Payload `{}`.
- **Canais**: o `-all` da empresa, os canais das filiais tocadas e o `private-user-{id}` dos responsáveis
  (antigos e novos).
- **Cliente** (`useAlertsRealtime`, no `CompanyShell` e na tela): invalida `["alerts", slug]`, que atualiza o
  sino, o menu e a tela.

## Telas

- **Sino** (`AlertsBell`):
  - só dentro de um CRM e com `alerts.view`; fora disso, continua o botão "em desenvolvimento";
  - contador animado dos abertos da pessoa;
  - painel com as abas "Meus · N" / "Equipe · N". Sem alertas próprios, abre em Equipe;
  - componentes do Design System (`IconButton`, `Popover` com o título "Alertas", `Lozenge`), no visual da
    branch `produto`;
  - faixas Agir agora / Atenção / Acompanhar (etiqueta na cor da faixa), só as que têm alertas;
  - linha com o ícone no tom da faixa, título, tipo e "há N dias", e as ações na própria linha;
  - rodapé "Ver todos os alertas" / "Ver todos os N alertas" e "Configurar" (com `settings.alerts.view`).
  - Clicar no título abre `/[slug]/alertas?alerta={id}`.
- **Tela Alertas** (`AlertsView`):
  - componentes do Design System (`Tabs`, `Select`, `Card`, `Lozenge`, `Timeline`), no visual da branch
    `produto`: abas com a quantidade à esquerda e os filtros à direita, numa linha só;
  - filtros Meus/Equipe, Tipo e Responsável (só na Equipe), na URL (`useAlertsUrlState` sobre o
    `useUrlFilters`, padrões omitidos), junto com o alerta selecionado (`alerta`);
  - lista estreita à esquerda com rolagem infinita (`useInfiniteQuery` + `InfiniteRowList`, virtualizada
    acima de 50): ícone no tom da faixa, título, tipo e "há N dias" (o responsável fica no detalhe);
  - detalhe à direita, fixo ao rolar a página, com um cabeçalho compacto (o tipo no selo `Lozenge` com a situação; responsável e "Problema desde" numa linha), "Por que apareceu", "Fecha sozinho quando" ou
    "Resolvido por" / "Ignorado por", o botão para o registro, as ações e o histórico (`Timeline`, do mais recente para o mais antigo). Os botões do registro:
    - Abrir atividade → `/tarefas?cliente=` (com `visao=equipe` quando a tarefa é de outra pessoa);
    - Abrir no funil e Abrir proposta → `/funil/{clientId}`;
    - Abrir cliente → `/clientes/{id}`.
  - **Ignorar os N filtrados**: com um Tipo escolhido na aba Abertos e `alerts.bulk_ignore` (fora do
    "visualizar como"), a faixa `AlertListBulkBar` no topo do cartão da lista mostra o que o filtro pega ("3 alertas de
    Atividade vencida · Toda a equipe" / "Seus alertas" / o responsável) com "Ignorar os N". Abre o
    `BulkIgnoreDialog` (Modal do DS): resumo com o ícone e a faixa do tipo, Motivo/Detalhe e "Ignorar N
    alertas".
  - **Selecionar na lista**: com `alerts.bulk_ignore` na aba Abertos, cada linha ganha um Checkbox do DS
    (clicar na linha abre o detalhe; a caixa só marca) e a faixa fica sempre no topo, com "Selecionar todos os
    carregados" (parcial quando só parte está marcada). Com algo marcado, a faixa mostra só "N selecionados" e
    "Limpar" (no lugar do "Ignorar os N"), e um rodapé sobe no fim do cartão da lista com "Ignorar N
    selecionados" (`AlertListSelectionFooter`; desligado acima de 200, com "até 200 por vez" na faixa). O resumo do modal diz "Selecionados na lista" e mostra o tipo só quando todos são do
    mesmo ("Tipos variados" se não). Trocar aba, visão, Tipo ou Responsável limpa a seleção; o que fecha (aqui
    ou em tempo real) sai dela sozinho. Sem Tipo e sem nada marcado, a faixa diz "Selecione para ignorar
    em lote". Seleção pelo `useSelection` (o mesmo das Carteiras).
  - Os dois modos: sem resposta otimista (`useBulkIgnoreAlerts`): o botão carrega, o erro aparece dentro do modal e
    o sucesso fecha, limpa a seleção e avisa por toast ("N alertas ignorados. Se o problema voltar, um novo
    alerta aparece.").
  - **Ignorar alerta** (`IgnoreAlertDialog`) também no Modal do DS; os dois usam o `IgnoreReasonForm`
    (RadioGroup + TextArea do DS, mesmo schema da API).
  - **Resposta otimista** (`useCloseAlert`): o alerta sai na hora do sino, do menu e da lista; se falhar,
    volta com "Não foi possível fechar o alerta." (ou a mensagem do servidor).
  - Estados vazios por aba, skeleton e erro com "Tentar novamente".
- **Configurações › Alertas** (`AlertSettingsTab`, `?secao=alertas`):
  - blocos Vendas / Campo / Carteira e financeiro, com liga/desliga e o Prazo na unidade do tipo;
  - o Prazo fica bloqueado com o tipo desligado (`readOnly`, para o react-hook-form manter o valor);
  - tipos "Em desenvolvimento" travados, com o texto da dependência ("O prazo é o da tela de origem." nos sem
    prazo próprio);
  - Visita atrasada travada com aviso quando a empresa não usa Visitas;
  - sem `settings.alerts.edit`, somente leitura e sem os botões;
  - botões Descartar alterações / Salvar alertas.

## Testes

- `__tests__/features/alerts/alert-engine.test.ts`: o ciclo completo.
- `alert-rules.test.ts`: dias úteis, tolerância, proposta respondida e lead sem dono.
- `alert-routes.test.ts`: escopos Vendedor/Gerente, 403/404/409, ignorar, ignorar em lote (escopo, Responsável,
  limite, 400/403/404, histórico "em lote", uma auditoria e um evento), os selecionados (sem Tipo, descarta o
  que está fora do escopo, acima de 200 → 400), configuração e auditoria.
- `alerts-ui.test.tsx`: faixas do sino, ignorar, a faixa e o modal do lote, marcar na lista, "Selecionar todos
  os carregados" e "Limpar", e a aba.
- `__tests__/lib/db/alerts-permissions-migration.test.ts` e `alerts-bulk-ignore-permission-migration.test.ts`.
- `__tests__/lib/permissions/dependencies.test.ts`: `alerts.bulk_ignore` exige `alerts.resolve`; só o Gerente
  tem o lote no bootstrap.

## Painel de Marketing (ZC-102)

Em Configurações › Alertas › Marketing, os três tipos começam desligados. Padrões: 3 falhas definitivas de marcos distintos até novo aceite; credencial recusada ou reconexão (7 dias se houver vencimento definitivo, sem inferir pelo token renovável); queda de 15 pontos no aceite por etapa e destino entre semanas encerradas com 30 marcos conhecidos cada. Coleta incompleta preserva o episódio. Alertas agregados exigem visão de equipe e escopo integral de Marketing e funil.
