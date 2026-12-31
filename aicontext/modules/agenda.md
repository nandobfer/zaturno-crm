# Módulo: Tarefas e Agenda

Tarefas e compromissos do vendedor, com as telas **Tarefas** (`/[slug]/tarefas`) e **Agenda**
(`/[slug]/agenda`) no menu Vendas, blocos na ficha do cliente e o "Próximo passo" da Minha carteira.
Sem sincronização com Google ou Outlook.

Código: `src/features/tasks/` (tarefas), `src/features/agenda/` (compromissos, tipos, acesso
compartilhado `services/agenda-access.ts`, resumo da carteira `services/client-next-step.ts`).
Modelos: `Task` (`tasks`), `Appointment` (`appointments`), `AppointmentType` (`appointment_types`),
todos com `companyId` indexado e `filialId` = filial do cliente na criação.

## Quem vê e quem age (`agenda-access.ts`)

- Grupo de permissões **Tarefas e Agenda** (`agenda`, escopos `filial → filialId` e
  `carteira → responsavelId`): `agenda.own` (usar as próprias) e `agenda.team` (ver a equipe e repassar).
- **Minha**: itens com `responsavelId = subjectId` (respeita o "visualizar como"); a autoria e a
  auditoria usam o usuário real.
- **Da equipe** (`canSeeTeamAgenda`): `agenda.team` **e** carteira sem restrição no grupo. Gerente vê as
  filiais dele; Diretoria, a empresa toda. Vendedor (carteira restrita) nunca vê a equipe: 403
  `AGENDA_TEAM_FORBIDDEN`. `vendedor[]` só restringe a equipe. Respostas trazem `podeVerEquipe`.
- **Responsável** (`resolveResponsible`): vazio = quem está logado. Outra pessoa só com a equipe
  (senão 403 `AGENDA_SELF_ONLY`), membro da empresa que atende a filial do cliente (400
  `RESPONSIBLE_OUT_OF_BRANCH`, no campo) e dentro do escopo de quem grava (403 `OUT_OF_SCOPE`).
- Item fora do que a pessoa vê → 404. Lead opcional tem de ser do mesmo cliente (400 `INVALID_LEAD`).

## Tarefas

- Campos: Título (3–120), Cliente (obrigatório, no escopo de clientes), Prazo (dia de Brasília, a
  partir de hoje: 422 `TASK_PAST_DEADLINE` no campo), Responsável e lead opcional.
- Status gravados `aberta | concluida | cancelada`; **Atrasada** é derivada (`taskStatus`: aberta com
  prazo antes de hoje em Brasília).
- Ações: **Concluir**, **Reabrir** (desfaz a conclusão, ZC-40), **Adiar** (novo prazo, diferente do atual),
  **Cancelar** (motivo obrigatório, 3–300) e **Repassar** (só equipe). Tarefa fechada não é editada, adiada,
  cancelada nem repassada (409 `TASK_NOT_OPEN`).
- **Reabrir** (`reopenTask`): só tarefa concluída (senão 409 `TASK_NOT_DONE`; cancelada não reabre). Volta
  `aberta` com o prazo que tinha (aparece **Atrasada** se já venceu), `concluidaEm` nulo, título, cliente e lead
  preservados; grava o evento "reaberta" no histórico, auditoria `ATUALIZAR` (concluida → aberta) e o evento
  `tasks-changed`. O contato da carteira gravado ao concluir não é desfeito.
- **Histórico** (`historico[]`): criada, repassada (de → para; criar para outra pessoa já registra o
  repasse), adiada (prazo anterior → novo), editada, concluída, reaberta, cancelada (motivo).
- APIs: `GET/POST /api/{slug}/tasks` (`visao`, `situacao` = pendentes | atrasadas | concluidas |
  canceladas | todas | `ate_hoje` (abertas com prazo até hoje, pelo prazo; só na API, usada pelo bloco
  "Tarefas até hoje" do Meu dia — ver `my-day.md`), `busca`, `vendedor[]`, `clientId`, paginação), `GET/PATCH .../tasks/{id}`,
  `POST .../{id}/complete|reopen|postpone|cancel` (`agenda.own`), `POST .../{id}/reassign` (`agenda.team`).
- **Ordem por grupos** (ZC-40): a lista vem por grupo de status efetivo, na ordem única `TASK_GROUP_ORDER`
  (`constants.ts`): **Atrasadas** (prazo asc) › **Pendentes** em dia (prazo asc) › **Concluídas** (`concluidaEm` desc) ›
  **Canceladas** (mais recentes primeiro). O serviço conta cada grupo sobre o filtro inteiro e pagina por trechos
  (`offset`/`limit` atravessam os grupos). A resposta traz `total` e `grupos` (`{ atrasada, aberta, concluida,
  cancelada }`), ambos agregados do filtro, não da página; `items` é só o conteúdo da página.
- **Decisão do dono (ZC-40, plano aprovado v1):** o "divisor entre cada situação" pedido na issue fica **na
  tabela**, separando as linhas por situação (Atrasadas › Pendentes › Concluídas › Canceladas), e não entre as opções
  do filtro. A Situação segue em abas (`OptionTabs`, escolha única numa lista pequena), sem divisor entre elas; por
  isso "todas" deixou de vir por prazo decrescente e a resposta ganhou `grupos`.
- Tela (`TasksView`): painel FILTROS na URL (busca, Minha / Da equipe, Vendedor só na equipe,
  Situação em abas na ordem Todas › Atrasadas › Pendentes › Concluídas › Canceladas, **abrindo em Todas**;
  `?cliente=` vindo da ficha mostra "Só as tarefas de…"). A busca é mais estreita (`search.className` do
  `ListFilters`) e a Situação nunca fica menor que as abas (desce de linha; no celular rola dentro da caixa).
  Lista `InfiniteRowList` (`TaskList`): em Todas e Pendentes, um divisor (`TaskGroupDivider`: rótulo, total do
  grupo e linha sutil) abre cada grupo presente (`taskListRows`, `utils/grouping.ts`); bolinha de conclusão que
  **alterna** concluída ↔ não concluída (só a cancelada fica desabilitada; a mesma na ficha e no Meu dia), prazo
  ("Hoje", "Venceu ontem"…), responsável (equipe), selo de status e menu "…" (Reabrir nas concluídas). As
  colunas seguem a largura do contêiner (`@container`): abaixo de `@xl` some Status e, na equipe, abaixo de `@2xl`
  some Responsável — nada se sobrepõe. Mutações otimistas com reversão e toast (`useTaskMutations`): concluir ou
  reabrir muda a linha de grupo na hora e ajusta `grupos`; as duas usam a mesma fila (`scope`) para cliques
  rápidos chegarem em ordem.

## Compromissos e Agenda

- Campos: Tipo, Cliente, Data, Início, Fim (`HH:mm` de Brasília, passo de 15 min), Observações (até
  1.000), Responsável. `inicioEm`/`fimEm` = instantes UTC. **Fim tem de ser depois do início**: o
  schema (`appointmentInputSchema`) e o serviço apontam o erro no campo **Fim** ("O fim deve ser depois
  do início.").
- Tipos (`FIXED_APPOINTMENT_TYPES`): **Reunião** e **Ligação** fixos; **Visita** fixo, só com **Visitas
  ligado** na empresa (`modules/visits.md`): desligado, o tipo vem inativo (some dos compromissos novos) e
  é recusado (422 `VISITS_DISABLED`); ligado, cada compromisso Visita tem a visita planejada ligada
  (`syncPlannedVisit`). O `AppointmentDto` traz `visita { id, status } | null` (consulta em lote em `visits` por
  `appointmentId`; `null` nos outros tipos) e o detalhe/"Compromissos de hoje" mostram a ação pelo status
  (`AppointmentVisitAction`: Check-in, Check-out ou o selo com "Ver visita"). Tipos da empresa por id. Tipo desativado é recusado em compromisso
  novo ou na troca de tipo (422 `APPOINTMENT_TYPE_INACTIVE`); os que já usam continuam com ele.
- Status `agendado | cancelado` (cancelar com motivo opcional sai da Agenda e fica no histórico:
  criado, repassado, reagendado de → para, editado, cancelado).
- APIs: `GET/POST /api/{slug}/appointments` (`visao`, `de`/`ate`, `vendedor[]`, `clientId`,
  `proximos=1`), `PATCH .../{id}`, `POST .../{id}/reschedule|cancel` (`agenda.own`),
  `POST .../{id}/reassign` (`agenda.team`).
- Tela (`AgendaView`): Dia e Semana (segunda a domingo) com "Hoje" e anterior/próximo, Minha / Da
  equipe e Vendedor, tudo na URL (`useAgendaUrlState`). Grade 6h–22h (`AgendaTimeGrid`): sobrepostos
  lado a lado (`layoutDay`), clique num horário vazio agenda ali, clique no bloco abre os detalhes
  (editar, repassar, cancelar, abrir a ficha, histórico). **Arrastar** (dnd-kit) reagenda de 15 em 15
  minutos mantendo a duração, inclusive para outro dia; resposta otimista e, se não gravar, o bloco
  volta ao lugar animado (Framer Motion) com o toast **"Não foi possível reagendar. Tente de novo."**
  (`useRescheduleAppointment`). No celular, a visão vira lista por dia (`AgendaMobileList`).
- Grade (ZC-38, issue #79):
  - **Linha guia do mouse** (`AgendaPointerGuide`): linha horizontal na altura exata do ponteiro,
    atravessando todas as colunas de dias, com o horário encaixado (`slotAt`, o mesmo que o clique
    agendaria) na coluna de horas. Escuta a `window`, então continua visível ao arrastar ou ajustar
    um compromisso; `pointer-events-none`, por baixo dos blocos; some fora da área visível das
    colunas. Só em telas com hover (`(hover: hover) and (pointer: fine)`).
  - **Agora** (`AgendaNowIndicator` + `useBrasiliaNow`): segmento na cor primária na coluna do dia
    de hoje (relógio de Brasília, lido só no cliente), na altura da hora atual, atualizado a cada
    virada de minuto; não aparece fora de 6h–22h nem em período sem hoje.
  - **Ajustar o fim pela borda inferior** (`AppointmentResizeHandle` + `useResizeGesture`): alça
    separada do arraste do card (captura do ponteiro). Durante o gesto a altura segue o ponteiro
    sem degraus; ao soltar (ou se o gesto for interrompido) o fim anda de 15 em 15 minutos **a
    partir do fim atual** (`resizedEnd`: mínimo de 1 slot depois do início, até 22h, sem encurtar
    um fim já gravado depois das 22h) e grava pelo mesmo reagendamento (mesmo dia e início), com
    resposta otimista e o mesmo aviso de falha. Sem passo inteiro, não chama a API. Clique na
    alça não abre os detalhes. Sem ajuste pelo teclado (edição pelo formulário).
- Detalhes do compromisso: **Editar** é um botão de ícone (lápis, "Editar compromisso") no topo,
  à esquerda do X; o rodapé tem "Abrir a ficha", o check-in da visita (quando houver) e
  "Cancelar compromisso".

## Ficha do cliente

Na Visão geral, com `agenda.own`: **Tarefas** (pendentes visíveis à pessoa, concluir/menu, "Nova
tarefa" com o cliente e o lead em andamento preenchidos, "Ver todas") e **Compromissos** (próximos,
"Agendar", detalhes). Gerente/Diretoria veem os da equipe.

## Minha carteira

Ver `modules/portfolio.md` ("Tarefas e Agenda"): coluna Próximo passo, filtro Alerta "Com tarefa
atrasada", ordem Prioridade começando pelos clientes com tarefa atrasada e as ações "Agendar
compromisso" e "Nova tarefa". Contam só os itens que a pessoa vê (Minha: os dela; Da equipe: os do escopo).

## Tipos de compromisso (Configurações › Carteira)

Ver `modules/settings.md`, "Aba Carteira".

## Tempo real, auditoria e logs

- Eventos `tasks-changed` e `appointments-changed` (payload: ids do item e do cliente) nos canais da
  empresa/filial do cliente e no canal do responsável (e do anterior, no repasse); `appointment-types-updated`
  nos tipos. `useTasksRealtime`, `useAgendaRealtime` e `usePortfolioRealtime` refazem as consultas.
- Auditoria: entidades `Tarefa`, `Compromisso`, `TipoCompromisso` (CRIAR, ATUALIZAR, ATRIBUIR,
  CANCELAR). Logs Pino com `companyId`.

## Permissões

`agenda.own` / `agenda.team` (grupo Tarefas e Agenda) e `settings.portfolio.view` / `.edit` (sensível,
grupo Configurações › Carteira). Bootstrap: Vendedor `agenda.own`; Supervisor e Gerente o grupo
`agenda`; Diretoria `agenda` + `configuracoes-carteira`. Migração `agenda-permission` (uma vez,
auditada): `agenda.own` para quem tem `clients.portfolio`, `agenda.team` para esses sem carteira
restrita e `settings.portfolio.*` para quem já tem alguma `settings.*.edit|manage`.

## Testes

`__tests__/features/tasks/task-service.test.ts`, `__tests__/features/agenda/*`,
`__tests__/features/clients/portfolio-service.test.ts` (Tarefas e Agenda na carteira),
`__tests__/features/portfolio/portfolio-view.test.tsx`, `__tests__/lib/db/agenda-permission-migration.test.ts`.

## Conversões do Marketing (ZC-95)

Compromisso vinculado a um lead guarda em `Appointment.marketing.fatos` o agendamento, o reagendamento, a troca de tipo ou de lead e o cancelamento, na mesma gravação. A rotina `marketing-conversoes` lê e esvazia essa lista. Cancelar, reagendar ou trocar tipo ou lead sobre uma leitura antiga responde 409 `STALE_APPOINTMENT`. Mudar só o responsável ou as observações não gera fato. Ver `marketing-conversions.md`.
