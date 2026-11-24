# Visitas e check-in

Registro de visitas presenciais: check-in com localização ou foto, check-out com resultado e formulário da
empresa, visita planejada pela Agenda, ciclo de visita por importância, lembrete da visita esquecida e envio
guardado no aparelho sem internet. **Opcional por empresa** (Configurações › Carteira › Visitas, desligado de
fábrica). Código em `src/features/visits`; modelo `src/lib/db/models/Visit.ts`.

## Ligar e desligar

- `portfolio_settings.visitas` (`visit-settings-service.ts`); sem nada gravado valem os padrões
  (`VISIT_DEFAULTS`): desligado, raio 300 m, check-in em visita não realizada desligado (`checkinAtrasado`), ciclo Alta 15 / Média 30 / Baixa 60 / Sem compra 90 dias, motivos
  de "Sem venda" Preço, Sem estoque, Comprou de outro, Sem necessidade agora e Outro (pede texto), formulário
  vazio, sem template do lembrete.
- **Desligado:** sem check-in (422 `VISITS_DISABLED`), sem compromisso do tipo Visita (o tipo fixo fica
  inativo e o servidor recusa com 422 `VISITS_DISABLED`), sem ciclo/"Visita vencida" (carteira e Meu dia), sem o
  menu Visitas e sem lembrete. **Nada é apagado:** a tela Visitas (pela URL) e o Histórico de visitas da ficha
  continuam mostrando o que foi registrado; a rotina ainda fecha visitas abertas.
- Card `VisitSettingsCard` (aba Carteira): interruptor, raio (50–5.000 m), "Check-in em visita não
  realizada" (`checkinAtrasado`: ligado aceita o check-in atrasado; desligado, o vendedor reagenda o compromisso), ciclo por importância (1–365
  dias), motivos (`VisitReasonsField`: "Outro" fixo no fim), formulário (`VisitFormBuilder`: campos texto, texto
  longo, número, escolha, múltipla escolha, sim/não e fotos; obrigatório; ordem arrastando com `Reorder` do
  Framer Motion), template do lembrete (`NotificationTemplateSection`, o mesmo do Resumo matinal) e "Relato da
  visita pelos canais" marcado **Em desenvolvimento**. `GET/PUT /api/{slug}/settings/visits`
  (`settings.portfolio.view` / `settings.portfolio.visits`), `GET .../settings/visits/templates`. Auditoria
  `ConfiguracaoCarteira` (antes/depois de `visitas`); eventos `visits-settings-updated` e
  `portfolios-changed` quando o ligado ou o ciclo mudam.

## Modelo `Visit` (`visits`)

Um documento por visita, inclusive a planejada. Campos: `companyId`, `filialId` (do cliente), `clientId`,
`vendedorId` (quem visita), `appointmentId`, `aliasId` (id do aparelho quando o check-in realizou uma visita
planejada), `origem` (`agenda | na_hora`), `status`, `data` (dia de Brasília), `planejadaInicio/Fim`,
`checkin { em, recebidoEm, offline, localizacao {latitude, longitude, precisao}, fotos[], distanciaMetros,
raioMetros, foraDoRaio, justificativa, definiuLocalizacaoCliente }`, `checkout { em, recebidoEm, offline,
resultado, motivo {id, nome, texto}, proposalId, respostas[{campoId, nome, tipo, valor}], fotos[], duracaoMin,
aposFechamento }`, `lembreteEm`, `fechadaAutomaticamenteEm`. As respostas guardam a cópia do campo: mudar o
formulário não altera visitas antigas. **Índice único parcial** `{companyId, vendedorId}` com
`status = em_andamento`: uma visita aberta por vez.

| Status | Quando |
|---|---|
| `planejada` | Compromisso Visita na Agenda, sem check-in |
| `em_andamento` | Com check-in, sem check-out |
| `realizada` | Com check-in e check-out |
| `nao_realizada` | Planejada sem check-in até o fim do dia (rotina) |
| `sem_checkout` | Em andamento fechada à meia-noite (rotina); sem resultado, fora da cobertura |
| `cancelada` | Compromisso cancelado ou trocado de tipo (não aparece nas listas) |

`Client` ganhou `localizacao { latitude, longitude, origem: checkin | manual, atualizadoEm, porId }` e
`ultimaVisitaEm` (último check-out; `null` = nunca visitado), com índice `{companyId, vendedorId,
ultimaVisitaEm}`.

## Check-in (`visit-checkin-service.ts › checkIn`)

`POST /api/{slug}/visits/checkin` (`visits.checkin`). O **id é gerado no aparelho** (`newObjectId`): reenvio
da fila devolve a mesma visita, sem duplicar. Regras, nesta ordem:
1. Visitas ligado; cliente no escopo (`findScopedClient`); "visualizar como" recusa (403 `VIEW_AS_READ_ONLY`).
2. Horário do aparelho: até 5 min no futuro (422 `VISIT_CLOCK_AHEAD`) e não antes do dia anterior (422
   `VISIT_TOO_OLD`); registro feito sem internet (`offline: true`) aceita até 30 dias (`OFFLINE_MAX_DAYS`), também
   no check-out.
3. **Localização ou foto** obrigatória (schema; "Permita a localização ou anexe uma foto do local"). Fotos só
   do prefixo da própria visita (`companies/{id}/visits/{visitId}/`; 422 `VISIT_PHOTO_INVALID`).
4. **Raio:** cliente com localização e check-in com localização → distância (haversine,
   `src/lib/geo/distance.ts`). Fora do raio sem justificativa → 422 `VISIT_JUSTIFICATION_REQUIRED` no campo
   `justificativa`, mensagem "Você está a {distância} do cliente. Informe o motivo." (`details.distanciaMetros`).
   Registro feito sem internet não é recusado: grava `foraDoRaio` com `justificativaPendente: true` (o detalhe
   mostra "Não informada: fora do raio, registrado sem internet"). Só foto não compara.
5. Outra visita aberta → 409 `VISIT_IN_PROGRESS` "Você tem uma visita em andamento em {cliente}. Faça o
   check-out antes."
6. Visita do compromisso informado (`appointmentId`, qualquer status exceto cancelada): `planejada` vira
   `em_andamento` (guarda o `aliasId`); `nao_realizada` também quando o check-in foi feito no próprio dia planejado (enviado depois da meia-noite pela
   fila sem internet) ou com `checkinAtrasado` ligado — senão 409
   `VISIT_MISSED` "Esta visita não foi feita no dia. Reagende o compromisso para fazer o check-in."; `realizada`,
   `sem_checkout` ou `em_andamento` → 409 `VISIT_ALREADY_CLOSED` "Esta visita já foi registrada." (nunca cria outra
   visita para o compromisso). Sem compromisso, reaproveita a visita planejada de hoje do mesmo cliente (e a não
   realizada, com a opção ligada); senão nasce na hora (`origem: na_hora`).
7. Cliente sem localização + check-in com localização → vira a localização do cliente (`origem: checkin`,
   só se continuar `null`), auditada em `Cliente`.

Auditoria `Visita/CHECKIN` (localização, fotos, distância, justificativa, offline); evento `visits-changed`.

## Check-out (`checkOut`)

`POST /api/{slug}/visits/{id}/checkout` (`visits.checkin`; `id` = id gravado ou o do aparelho). Resultado
obrigatório: **Proposta** (liga a proposta escolhida, criada entre o check-in e agora, ou a mais recente da
visita; `GET .../visits/{id}/proposals`), **Venda**, **Sem venda** (motivo da lista; "Outro" exige texto) e
**Cliente ausente**. Formulário conferido por `visitAnswersSchema` (obrigatórios por tipo; erro no campo
`respostas.{campoId}`, 422 `VISIT_FORM_INVALID`). Calcula a `duracaoMin`, grava `realizada`,
`Client.ultimaVisitaEm` (`$max`) e chama `touchClientContact` (conta como contato da Devolução ao Bolsão).
Auditoria `Visita/CHECKOUT`. Reenvio com o mesmo horário devolve a visita; outro check-out → 409
`VISIT_ALREADY_CLOSED`. Visita `sem_checkout` aceita o check-out feito (sem internet) ainda no dia do
check-in: vira `realizada` com `aposFechamento: true`.

**Próximo passo sugerido** (`utils/next-step.ts`), devolvido em `proximoPasso`: Sem venda → visita em
`hoje + ciclo do cliente` (09:00–10:00); Proposta → tarefa "Retorno da proposta {nº}" com prazo na validade
(sem proposta, em 7 dias); Cliente ausente → visita no próximo dia útil; Venda → nada. Na tela
(`CheckOutDialog`, segunda etapa animada): **Confirmar** cria pelo endpoint da Agenda/Tarefas, **Ajustar**
abre o `AppointmentFormDialog`/`TaskFormDialog` preenchidos, **Descartar** fecha. Sem `agenda.own`, só
Descartar.

## Visita planejada (`visit-agenda-sync.ts`)

`appointment-service` chama `syncPlannedVisit` ao criar e em toda alteração (editar, reagendar, repassar,
cancelar): compromisso Visita agendado cria/atualiza a visita `planejada` (reagendada para hoje ou depois volta
a `planejada`); cancelado ou com outro tipo → `cancelada`. Visita com check-in não muda. Falha vai para o log e
nunca derruba a Agenda.

## Ciclo de visita (`utils/visit-cycle.ts`)

Prazo pelo nível de importância (sem cálculo = Sem compra). Passou do prazo → "Visita vencida há {n} dias";
sem `ultimaVisitaEm` → **"Nunca visitado"** (também vencido). `overdueVisitFilter` (um trecho por nível) é usado
pelo alerta `visita_vencida` da Minha carteira e pelo motivo `visita_vencida` do "Quem atender hoje" (logo
depois de Tarefa atrasada na ordem). Só com Visitas ligado.

## Rotina `visitas` (`visit-job.ts`)

Agendador interno a cada 5 min (Docker e Vercel, `VISITS_JOB_ID`):
1. **Lembrete** da visita aberta há 4 horas, uma vez (`lembreteEm` marcado antes do envio): aviso no CRM
   sempre (`visit-reminder` no canal pessoal → toast "Sua visita em {cliente} ainda está aberta. Faça o
   check-out." com "Abrir o Meu dia") e WhatsApp do vendedor (`User.telefone`) — texto com a janela de 24 h
   aberta **no número de envio** (`hasOpenWindow`), senão o template configurado; idempotência `visita-lembrete:{visitId}`.
   O WhatsApp sai pelo **número de envio do lembrete** (ZC-37, `visitas.whatsappNumberId`, obrigatório com Visitas
   ligado; templates da WABA dele; trocar o número limpa o template). Número ausente, desativado ou removido: só o
   aviso no CRM, e o motivo sai no relatório da rotina ("Sem número de envio: …") e no aviso da tela de configuração.
2. **Fechamento** (dia anterior, Brasília, por empresa — filtrado pelo `companyId`, índice `{companyId, status, data}`): `em_andamento` → `sem_checkout`; `planejada` → `nao_realizada`;
   auditoria `Visita/ENCERRAR` pelo sistema.

## Sem internet (`offline/`)

Fila no IndexedDB (`idb-keyval`, `visit-outbox.ts`; sem IndexedDB fica em memória): check-in e check-out com
as fotos (Blob, reduzidas no aparelho a 1600 px JPEG 0,8 — `utils/image-compress.ts`) e o horário real. Todo
check-in/check-out passa pela fila (`useCheckIn`/`useCheckOut`): com internet sai na hora; falha de rede ou 5xx
mantém o item ("Aguardando envio", `PendingSyncBadge`) e o marca `offline: true`; sessão expirada (401) e
403 também mantêm; só recusa de regra de negócio (400, 404, 409, 422) tira o item e avisa. Reenvio em ordem
(`useVisitOutboxSync` no `CompanyShell`): ao abrir, no evento `online` e a cada 30 s com pendências; o
check-out espera o check-in da mesma visita. O raio é verificado no aparelho com a localização do cliente que a
tela já conhece (carteira, "Quem atender hoje" e ficha mandam `localizacao`; no compromisso da Agenda e em
"Compromissos de hoje" o `CheckInButton` já busca `GET .../clients/{id}/location` ao aparecer e o cache vale
sem internet). Sem service worker: funciona quando a tela já
estava aberta (decisão da tarefa).

## Telas

- **Visitas** (`/[slug]/visitas`, menu Vendas depois de Agenda, `visits.view` + Visitas ligado):
  `VisitsView` com a visita em andamento, filtros na URL (`useVisitFilters`: Minha / Da equipe com
  `visits.team`, vendedor só na equipe, período, resultado, status), lista `VisitList` (cliente, data,
  duração, resultado, status, distância) em `InfiniteRowList` e `VisitDetailsDialog` (check-in com mapa,
  distância, justificativa e fotos assinadas; check-out com motivo, proposta, formulário e fotos).
  `GET /api/{slug}/visits`, `GET .../visits/{id}`, `GET .../visits/current`, `GET .../visits/config`,
  `POST .../visits/upload-url`.
- **Compromisso Visita** (detalhe da Agenda e "Compromissos de hoje"): `AppointmentVisitAction`, pelo
  `AppointmentDto.visita { id, status }` — planejada (ou sem visita): Check-in; em andamento: Check-out;
  realizada ou sem check-out: selo do status + "Ver visita" (`VisitDetailsDialog`, com `visits.view`); não
  realizada: selo + "Ver visita" (reagendar) ou, com `checkinAtrasado`, selo + Check-in; check-out (ou check-in)
  guardado no aparelho: "Aguardando envio". A troca é animada (`AnimatePresence mode="wait"`).
- **Check-in** (`CheckInButton` / `useVisitLauncher`, vira "Check-out" quando a visita aberta é do cliente): "Fazer check-in" nos menus da Minha
  carteira e do "Quem atender hoje"; botão no cabeçalho da ficha (`ClientCheckInButton`). `CheckInDialog`:
  "Obtendo a localização…", localização obtida (precisão), negada/indisponível (foto obrigatória, "Tentar de
  novo"), justificativa quando fora do raio.
- **Meu dia:** `VisitInProgressCard` no topo (cliente, horário do check-in, tempo correndo, Check-out).
- **Ficha:** `ClientVisitsSection` (com `visits.view`): localização (mapa; "Corrigir"/"Informar" com
  `clients.edit` → `ClientLocationDialog`, `PUT /api/{slug}/clients/{id}/location`, auditada em `Cliente`),
  selo do ciclo e o histórico com o detalhe. `GET .../clients/{id}/location` traz ligado, localização e ciclo.
- Tempo real: `visits-changed` (canais da empresa/filial e pessoal de quem visita) e `visits-settings-updated`
  → `useVisitsRealtime` refaz visitas, carteira e Agenda.

## Permissões

Grupo `visitas` (escopos `filial → filialId`, `carteira → vendedorId`): `visits.view` (próprias visitas),
`visits.checkin` (check-in/check-out), `visits.team` (visitas da equipe; exige a carteira sem restrição, como
`agenda.team`). `settings.portfolio.visits` (sensível) altera a configuração. Corrigir a localização usa
`clients.edit`. Cargos de fábrica: Vendedor `view`+`checkin`; Supervisor/Gerente o grupo; Diretoria `view` +
`team`. Migração `visits-permission` (uma vez): `view`+`checkin` para quem tem `agenda.own` (Diretoria só
`view`), `team` para quem tem `agenda.team`, `settings.portfolio.visits` para quem tem
`settings.portfolio.edit`.

## Fora desta entrega

- **Relato pelos canais** (voz/WhatsApp/Telegram fechando a visita ou virando anotação): ainda não existe;
  `checkOut` já é reaproveitável pelo relato. Aparece "Em desenvolvimento" na configuração.
- **Cobertura no painel do gerente**: os dados (status `realizada`, `sem_checkout` fora) estão prontos.
- "Compromisso concluído" contando como contato: o compromisso ainda não tem o estado realizado.
