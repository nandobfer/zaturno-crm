# Módulo: Meu dia e resumo matinal

Tela **Meu dia** (`/[slug]/meu-dia`, primeiro item do menu **Vendas**, que por decisão do produto tem 9 itens com Visitas)
e o **resumo matinal** no WhatsApp. Código em `src/features/my-day/`. Tudo é sobre a **própria carteira**:
`auth.subjectId` (respeita o "visualizar como"), com as coberturas de hoje.

Não confundir com a aba **Minhas filas** do Dashboard (antes chamada "Meu dia"; ver `dashboard.md`).

## Tela (`MyDayView`)

- Cabeçalho "Meu dia" com a data por extenso; o cartão **Resumo matinal no WhatsApp** (preferências);
  embaixo os blocos, que entram em sequência (Framer Motion, `listContainer`).
- Blocos (casca `MyDayBlock`: título com o total animado `AnimatedNumber`, esqueleto, erro com "Tentar
  novamente" e vazio **"Nada para hoje."**, com a troca de estado animada):
  - **Compromissos de hoje** (`TodayAppointmentsBlock`, exige `agenda.own`): `useAppointments` visão Minha,
    `de = ate = hoje`, em ordem de horário (`inicioEm`). O compromisso em andamento fica em destaque com o
    selo "Agora" (relógio atualizado a cada minuto). Clique abre `AppointmentDetailsDialog`.
  - **Tarefas até hoje** (`DueTasksBlock`, exige `agenda.own`): `useTasks` com `situacao=ate_hoje` (abertas
    com prazo até hoje, pelo prazo). Concluir (botão redondo, otimista) e **Adiar** (`TaskPostponeDialog`)
    pelas mesmas ações da tela Tarefas (`useTaskActions`); o menu "…" também. A lista mostra só abertas com
    prazo ≤ hoje, então concluída, cancelada ou adiada para depois de hoje **sai com animação**. Acima de uma
    página, "E mais {n} tarefas na tela Tarefas".
  - **Quem atender hoje** (`WhoToServeBlock`, exige `clients.portfolio`): `GET /api/{slug}/my-day/who-to-serve`.
    Linha com nome, cidade/UF · filial, selos de motivo (`ReasonBadges`, no estilo dos selos da carteira) e a
    importância; clique abre a ficha; menu "…" (`ClientActionsMenu`) com Abrir a ficha, Agendar compromisso e
    Nova tarefa (estes dois com `agenda.own`, cliente e lead preenchidos). Mostra 20 e "Ver todos na Minha
    carteira".
  - **Sugestões da IA**: não existe ainda; nada aparece.
- Bloco sem permissão não é renderizado; sem nenhum dos dois grupos, um vazio geral.
- Tempo real (`useMyDayRealtime`): eventos de tarefas, compromissos e carteira/leads. "Quem atender hoje" fica
  sob a chave da Minha carteira (`["clients", slug, "portfolio", "who-to-serve"]`), então tudo que refaz a
  carteira refaz o bloco.
- Check-in e "Visita vencida há {n} dias" ficam para Visitas e check-in.

## Quem atender hoje (`who-to-serve-service.ts`, `utils/who-to-serve-reasons.ts`)

Candidatos: `myPortfolioFilter` (o mesmo da Minha carteira "Minha") com ao menos um motivo:

| Motivo | Regra |
|---|---|
| Tarefa atrasada | tarefa aberta da pessoa com prazo antes de hoje (`clientsWithOverdueTasks`, visão Minha) |
| Em risco | situação de compra Em risco pela regra da filial ou da empresa; ignorado sem a faixa |
| Volta ao Bolsão em {n} dias | dentro da janela de aviso da Devolução ao Bolsão (`returnBadgeDays`) |
| Momento de recompra | pelo ritmo do cliente, sem depender do Classificador (`isRepurchaseMoment`): a última compra está no prazo da frequência média (`frequenciaCompra12mDias`, ou a de 24 meses sem ela) ± a tolerância padrão da recompra (20%), sem compra desde então. Com o Classificador ligado, `clients.classificador.recompra = "momento"` também vale |
| Indicado pelo Classificador | só com o Classificador ligado: destinatário com `classificador.motivo` numa campanha em andamento (`em_disparo`, `pausada`, `ativa`), sem falha/cancelamento/exclusão |

Ordem (`compareWhoToServe`): mais motivos; o motivo mais forte (tarefa atrasada → Em risco → Bolsão →
Recompra → Indicado); importância (Alta → Sem compra); compra mais antiga (sem compra no fim); nome.

Leitura em trechos, um por motivo: tarefa atrasada e indicados são listas fechadas de ids (lidas inteiras);
Em risco, Bolsão e recompra vêm já ordenados por importância e compra mais antiga (índice da carteira), até
500 por trecho. A união é ordenada em memória; se algum trecho chegou ao limite, o total vem da contagem do
filtro. Sem `clients.portfolio` → 403 `MY_DAY_PORTFOLIO_FORBIDDEN`.

## Preferências do vendedor (`MorningSummaryPreferencesCard`)

Cartão recolhível com a situação numa frase ("Você recebe o resumo às 07:00, de segunda a sexta, no WhatsApp
…", "Cadastre o seu celular…", "Você desligou…", "desligado na empresa"). Aberto: **Celular (WhatsApp)** só
para leitura (o número de `users.telefone` ou "Cadastre o seu celular para receber o resumo matinal") com o
link **"Alterar no perfil"** para `/perfil` — o celular é editado só no "Meu perfil" (ver
`users-access.md`) — e **Receber o resumo matinal** (`user_preferences.resumoMatinal.receber`, por empresa;
`null` = recebe). `GET/PUT /api/{slug}/my-day/preferences` (`my_day.view`, schema `myDayPreferencesSchema`,
só `receberResumo`; um `celular` enviado é ignorado), sempre de **quem está logado**: no "visualizar como" o
cartão fica somente leitura (sem o link) e o PUT é 403 `VIEW_AS_READ_ONLY`. Resposta otimista com
reversão; auditoria `Usuario` (preferência).

## Configuração

Configurações › Carteira › **Resumo matinal** — ver `settings.md`. Padrão: ligado, 07:00, segunda a sexta,
sem template. **Número de envio** (ZC-37, `resumoMatinal.whatsappNumberId`): obrigatório com o resumo ligado ("Escolha o
número de envio"), conferido como ativo da empresa ao salvar; os templates são os da WABA dele (`?numero=`) e trocar o
número limpa o template. O número gravado desativado ou removido aparece como aviso na tela (`avisoNumero`, ex.: "O
número de envio configurado está desativado."). A migração grava o número único de antes.

## Rotina `resumo-matinal` (`morning-summary-job.ts`)

A cada 5 min no agendador interno (Docker e Vercel, mesmo motor). Por empresa ativa com o resumo ligado e
`isSummaryDue` (dia marcado e agora entre o horário e +2 h, em Brasília):

1. membros da empresa (`listCompanyMembers`) cujo contexto (`buildSubjectAuthContext` +
   `buildCompanyContext`) tem `my_day.view`;
2. reserva em `morning_summary_sends` (índice único `{companyId, userId, dia}` e troca atômica): instâncias
   sobrepostas nunca enviam em dobro. `enviado` e `ignorado` encerram o dia; `falhou` com `retentavel`
   (canal indisponível, resposta vazia, erro inesperado) e `processando` abandonado há mais de 10 min são
   retomados nas próximas execuções dentro da janela, até 5 tentativas (`tentativas`), com a mesma
   `idempotencyKey`;
3. não envia (fica `ignorado` com o motivo): `preferencia_desligada`, `sem_celular`, `nada_para_hoje` (sem
   compromissos, tarefas e clientes), `sem_template` (janela fechada e nenhum template);
4. conteúdo: `buildMyDayContent` (os mesmos serviços dos blocos, cada um com a permissão dele);
5. formato: conversa da empresa com o celular do vendedor **no número de envio** com `janelaExpiraEm` no futuro → **texto**
   completo (`morningSummaryText`: até 5 itens por bloco, "e mais {n}", link do Meu dia com
   `NEXT_PUBLIC_APP_URL`); senão o **template** com as variáveis (`morningSummaryTemplateParameters`;
   variável vazia vira "-");
6. `sendOutbound` com `companyId` e o `whatsappNumberId` configurado e
   `idempotencyKey` `resumo-matinal:{companyId}:{userId}:{dia}`; resultado `enviado`/`falhou` gravado e
   logado com `companyId`. A mensagem não vira conversa no CRM; uma resposta do vendedor chega como contato
   do Atendimento.

Orçamento de 45 s por execução; o resto continua na próxima. Empresa com o número de envio ausente, desativado ou
removido fica sem resumo e o motivo sai no relatório da rotina ("Sem envio: {empresa}: {motivo}") e no log.

## Permissões

`my_day.view` (ver o Meu dia e receber o resumo) e `settings.portfolio.morning_summary` (alterar o resumo).
Detalhe na matriz de `permissions.md`.

## Testes

- `__tests__/features/my-day/my-day-rules.test.ts`: motivos, ordem, horário, texto, variáveis, schemas.
- `__tests__/features/my-day/who-to-serve-service.test.ts`: Em risco (critério 3), Bolsão, tarefa atrasada,
  Classificador, 403/404.
- `__tests__/features/my-day/morning-summary-job.test.ts`: template/texto, desligado no perfil (critério 4),
  sem celular, nada para hoje, sem template, horário, uma vez por dia, falha.
- `__tests__/features/my-day/my-day-settings.test.ts`: padrão, gravação auditada, template recusado,
  preferências, 403/404.
- `__tests__/features/my-day/my-day-ui.test.tsx`: ordem dos compromissos (critério 1), Concluir tira a
  tarefa (critério 2), motivo na lista, "Nada para hoje." (critério 5), blocos por permissão.
- `__tests__/features/tasks/task-service.test.ts` (`ate_hoje`) e `__tests__/lib/db/my-day-permission-migration.test.ts`.

## Visitas no Meu dia

- Com Visitas ligado e `visits.checkin`, a visita em andamento aparece em destaque no topo
  (`VisitInProgressCard`: cliente, horário do check-in, tempo correndo e **Check-out**); check-in guardado no
  aparelho aparece com "Aguardando envio".
- "Compromissos de hoje": compromisso do tipo Visita ganha o botão **Check-in** (vira Check-out com a visita
  aberta nesse cliente).
- "Quem atender hoje": motivo `visita_vencida` ("Visita vencida há {n} dias" ou "Nunca visitado"), logo depois
  de Tarefa atrasada na ordem, só com Visitas ligado; o menu "…" ganha "Fazer check-in". Ver `visits.md`.
