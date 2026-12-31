# Plano da empresa e limites de uso (ZC-12)

Cada empresa tem um plano da integração **Planos** (`modules/integrations.md`) e o uso das features dela é limitado por
esse plano, dentro do ciclo da assinatura. Código: `src/features/company-plan` (regras, serviços, hooks e telas),
`src/features/plans` (planos, features e conversão), `src/lib/db/models/CompanyPlanUsage.ts` e o campo `plano` de
`src/lib/db/models/Company.ts`.

## Decisões do dono (ZC-12, issue #22, planejamento)

| # | Dúvida | Decisão |
|---|---|---|
| D1 | Campanha agendada sem saldo no horário de disparo | **Pausa automática** `PLAN_LIMIT` ("Limite do plano atingido…"); nada é enviado; retomar é manual. Também confere ao aprovar e em Disparar/Retomar |
| D2 | Cotações do Agente Vendedor | **Contam e bloqueiam**: a passagem segue sem cotação; o envio de cotação pelo agente falha e passa ao vendedor |
| D3 | Filiais inativas | **Só as ativas contam**: inativar libera a vaga; reativar passa pelo limite. Não há exclusão de cliente/filial no sistema |
| D4 | Quem recebe as folhas do Meu plano | **Admin** (coringa) e **Diretoria** (bootstrap + migração `company-plan-permissions`) |
| D5 | Benefício antigo sem feature na migração | **Sai do plano** e o texto fica no log e na auditoria da migração |
| D6 | Convite em lote e importação de filiais acima do saldo | **Bloqueio inteiro** (como a importação de clientes) |
| D7 | Recursos do Meu plano | **As 8 features numéricas sempre aparecem**; não declarada ou "Ilimitado" mostra só o uso |

### Selo do plano no hub (ZC-12 reaberta)

| # | Dúvida | Decisão |
|---|---|---|
| D8 | Quem vê o selo | Quem tem `companies.view` (todos os cartões) ou, no início, `company_plan.view` **naquela** empresa (perfil por empresa da ZC-17) — plano aprovado |
| D9 | O que o selo mostra | "Plano {nome}"; descontinuado em amarelo, com "descontinuado, vale até dd/mm/aaaa" na dica — plano aprovado |
| D10 | Onde fica | **Canto superior esquerdo da capa** (pedido do dono na aprovação; o cargo segue no direito) |
| D11 | Superfícies | Só o cartão grande do hub (início e administração); sem selo em "Vistos recentemente", na prévia da aba Tema e no seletor de CRM — plano aprovado |
| — | Filtro | **Filtro "Plano"** na lista de empresas da administração (pedido do dono na aprovação) |

## Features e contagem

Catálogo fixo em `src/features/plans/features.ts` (`PLAN_FEATURES`). Benefício = rótulo livre (LP e telas) + feature +
valor (`null` = "Ilimitado"). Valor **0** = recurso indisponível; feature **não declarada** = sem limite.

| Feature (id) | Tipo | Contagem |
|---|---|---|
| Usuários incluídos (`usuarios`, mínimo 1) | total | usuários com vínculo à empresa (`atribuicao.extra.empresas.companyId`), ativos e inativos. Quem alcança todas as empresas pelo cargo sem vínculo não conta |
| Clientes cadastrados (`clientes`) | total | clientes da empresa (não há exclusão) |
| Filiais (`filiais`) | total | filiais **ativas** (D3) |
| Instâncias de WhatsApp Web (`instancias_whatsapp_web`, ZC-47, aceita "Ilimitado", mínimo 0) | total | instâncias da empresa com `ativo: true` e `removidaEm: null` (desativar ou excluir libera a vaga). Criar e reativar passam por `withTotalPlanSlot` (`company-plan/services/plan-slot.ts`, trava `whatsapp_web_instance_plan_locks`; `withNumberPlanSlot` da Meta é o mesmo helper). Não aplicada a nenhum plano existente: sem a feature, não limita. O contador da aba WhatsApp Web usa `getTotalFeatureUsage` |
| Cotações por mês (`cotacoes_mes`) | mensal | ao criar (inclusive pelo agente); cancelar não devolve |
| Campanhas por mês (`campanhas_mes`) | mensal | na primeira entrada em disparo (`disparo.iniciadoEm`), uma vez por campanha; abortada depois do disparo conta; rascunho/devolvida não |
| Destinatários por mês (`destinatarios_mes`) | mensal | público congelado da campanha, no disparo |
| Agente Vendedor: conversas por mês (`agente_conversas_mes`) | mensal | ao abrir atendimento novo (`openSession`); retomada nas 24 h não conta |
| Agente Vendedor: conversas por dia (`agente_conversas_dia`) | janela de 24 h | mesma regra; vale o limite que bater primeiro |
| Agente Garimpeiro: empresas por dia / semana / mês (`garimpeiro_empresas_{dia,semana,mes}`, ZC-50, mínimo 0, aceita "Ilimitado") | janela de 24 h / semanal / mensal | reservadas juntas (tudo ou nada) antes de cadastrar o cliente garimpado; devolvidas se o cadastro falhar |
| Agente Garimpeiro: execuções por dia / semana / mês (`garimpeiro_execucoes_{dia,semana,mes}`, ZC-50, mínimo 0, aceita "Ilimitado") | janela de 24 h / semanal / mensal | no início do turno, as três juntas; execução recusada no preflight não conta |
| Vaga adicional de usuário (`vaga_adicional`) | preço R$/mês | só exibido (sem "Ilimitado") |
| Gasto mensal com WhatsApp (R$) (`gasto_whatsapp_mes`, ZC-45) | gasto (R$, 2 decimais, aceita "Ilimitado") | custo **estimado** do WhatsApp no ciclo do plano (`spendCycleUsage`, `features/whatsapp/costs/spend-status.ts`), fora de `company_plan_usage`. Atingido, bloqueia **todos** os envios (exceto reações) com `PLAN_LIMIT_REACHED`, mesmo com a empresa em "Só avisar" (`whatsapp.md`, "Custos do WhatsApp") |

- **Gasto** (ZC-45): aparece no Meu plano com "R$ usado / R$ limite" e barra pelos limiares do plano, e no card Plano da
  administração ("Gasto com WhatsApp no ciclo: R$ x de R$ y"). **Fica fora da faixa vermelha genérica** (`redUsages`):
  a faixa de custo é a `WhatsAppCostBanner`, ao lado da `PlanUsageBanner`, com a mesma aparência, ligada pelo alerta de
  custo ("Mostrar a faixa vermelha no topo") para quem vê o alerta na Equipe com `settings.whatsapp.costs.view`. Textos:
  "O gasto com WhatsApp chegou a {p}% do limite mensal" / "O limite mensal de gasto com WhatsApp foi atingido" e "Ver
  custos". Fechada (localStorage por slug), volta no dia seguinte ou quando sobe de faixa.
- **Semanal** (ZC-50): janela de 7 dias contada desde a entrada no plano, no relógio de Brasília (`weeklyWindow`), como
  as demais; a "Janela atual" do Meu plano vale para os tipos diário e semanal. Qualquer limite do Agente Garimpeiro
  igual a 0 deixa o recurso indisponível (`garimpeiroPlanAvailability`).
- **Total**: contado ao vivo (`countTotalFeature`). Dois cadastros simultâneos podem passar o limite em 1 (risco aceito).
- **Por período**: reserva atômica em `company_plan_usage` (um documento por empresa, feature e início da janela,
  índice único), `$inc` condicionado ao saldo; várias features juntas são tudo-ou-nada (devolve o que já reservou).
  Feature sem limite também conta (para o Meu plano). `releaseQuota` devolve quando a operação não acontece.

## Plano da empresa e ciclo

`companies.plano = { escolhidoId, cobranca, vigenteId, desde, descontinuado }` (gravado só por `company-plan-service` e
`plans-change`):

- `escolhidoId: null` = **segue o padrão vigente** (sempre "mensal"). Empresa sem o campo (anterior à regra) segue o padrão
  a partir da primeira leitura; a migração já grava todas as empresas no dia em que a regra entra no ar. Empresa nova
  segue o padrão desde a criação (`initialCompanyPlan` em `createCompany`).
- **Ciclo** (`utils/cycle.ts`, relógio de Brasília, UTC−3 fixo): janelas mensais contadas da entrada (`desde`), nunca
  encadeadas — entrada no dia 31 vira no último dia dos meses curtos; janela diária de 24 h a partir do horário de
  entrada; vigência de 1 mês (mensal) ou 1 ano (anual). **Trocar de plano reinicia o ciclo e zera o consumo** (novo `desde`).
- **Padrão mudou** (`applyPlansChange`, depois de gravar os planos): todas as empresas que seguem o padrão passam ao novo,
  com `desde = agora`, auditoria `PlanoEmpresa` e evento.
- **Plano escolhido desativado ou excluído**: a empresa guarda o retrato do plano e o fim da vigência
  (`descontinuado.ate`); até lá continua nele e o Meu plano mostra "Este plano foi descontinuado e vale até dd/mm/aaaa.
  Escolha outro plano."; depois volta ao padrão com ciclo novo começando em `ate`. Reativado antes, o aviso some.
- `resolveCompanyPlan` (puro) aplica as mesmas regras na leitura; `getCompanyPlanContext` grava a correção com update
  condicionado ao que leu (auditoria como `system`), então nada depende só da etapa pós-gravação.
- **Troca manual** (Administração › Empresas › detalhe, aba Dados gerais, card **Plano**): "Plano padrão" ou um plano
  ativo + Cobrança Mensal/Anual; confirmação ("O ciclo da empresa recomeça agora…"); `PATCH /api/companies/{id}/plan`
  (`companies.plan`, sensível, separada de `companies.edit`); 400 `INVALID_PLAN` (inativo/inexistente) e
  `PLAN_UNCHANGED`; auditoria `PlanoEmpresa`/`ATUALIZAR`. `GET` exige `companies.view`.

## Aplicação dos limites (bloqueio sempre em 100%)

Erro único `PlanLimitError` → **409 `PLAN_LIMIT_REACHED`**, `details: { feature, plano, limite, necessario, saldo, lote, vagas? }`.
`vagas` (ZC-23) só em `usuarios`: `true` quando o plano em vigor tem preço de vaga, não está descontinuado e o pagamento
está disponível — o aviso mostra "Contratar vagas".

**Limite efetivo** (ponto único `effectiveLimit`, ZC-23): `usuarios` = incluídos no plano em vigor + vagas adicionais
ativas (`activeExtraSeats`: blocos pagos dentro do acesso, inclusive em retentativa ou cancelados até o fim do período).
Vale para o bloqueio, o indicador do Meu plano e `getTotalFeatureUsage`. Ilimitado continua ilimitado. Detalhes em
`payments.md`.
Texto: "Seu plano {Plano} permite {limite} {recurso}. Para continuar, melhore o seu plano." — em lote acrescenta "Esta
operação precisa de {n}, e restam {saldo}.". Vale igual dentro da empresa e na administração da plataforma.

| Onde | Regra |
|---|---|
| `createUser`, `updateUser` (empresa nova no vínculo) | `assertUsersFit` por empresa |
| `/[slug]/usuarios`: `createCompanyUser` e `linkExistingUser` (ZC-23, R1) | `assertUsersFit` da empresa + `notifyTotalChanged("usuarios")` |
| Convite em lote (`reviewBatch`, `createBatch`, `retryBatch`) | lote inteiro (D6) |
| `registerAccountWithCompany`, `completeCompanySetup` | **nunca** bloqueiam (primeiro usuário) |
| `createBranch` (ativa), `updateBranch` (reativar) | `assertCanAdd("filiais")` |
| Importação de filiais (prévia e gravação) | novas ativas, lote inteiro (D6) |
| `createClient` (inclui o cliente novo do Atendimento, `linkContact`) | `assertCanAdd("clientes")` |
| Importação de clientes (prévia e gravação) | novos por documento, lote inteiro; nada é gravado |
| API de entrada de clientes (`applyExternalClients`) | clientes novos acima do saldo recusam o **lote inteiro**, inclusive as atualizações; `markSyncFailure` + log `warn`; a rota responde 409 (documentado no OpenAPI) |
| `createQuote` | consome `cotacoes_mes` antes de gerar o código; falha ao gravar devolve |
| Campanha: aprovar | confere campanhas + público (descarta o público congelado se não couber) |
| Campanha: Disparar agora / tick (`agendada → em_disparo`) | consome (`dispatch/plan-quota.ts`); no tick sem saldo pausa `PLAN_LIMIT` (D1) |
| Campanha: Retomar sem ter disparado | só confere |
| Agente Vendedor (`handleInboundForAgent`, antes de `openSession`) | sem saldo: não abre, solta a conversa devolvida (`limite_plano`) e devolve `"fora"` (segue no Atendimento). Mensagem de robô ignorada (ZC-69) é decidida antes da reserva e não consome saldo |

Empresa acima do limite não perde nada: só fica impedido criar novos.

## Telas

- **Aviso de bloqueio** (`PlanLimitDialog`): o axios do projeto dispara `PLAN_LIMIT_EVENT` em todo 409
  `PLAN_LIMIT_REACHED`; o diálogo "Limite do plano atingido" mostra o texto do servidor e **"Melhorar plano"**
  (`/{slug}/meu-plano/planos`, só com `company_plan.manage` e com empresa aberta) e, com `details.vagas` (ZC-23),
  **"Contratar vagas"** (`/{slug}/meu-plano#usuarios`). Montado no `CompanyShell` e no `GlobalShell` (administração, sem
  botão).
- **Faixa no topo** (`PlanUsageBanner`, dentro do topo medido do `AppShell`): com `company_plan.view`, quando algum
  recurso está no vermelho (≥ segundo limiar): "Você já usou {x}% de {recurso} do seu plano." ou "Você atingiu o limite
  de {recurso} do seu plano." + "Ver meu plano". Fechar guarda no `localStorage` (por slug) o dia e os recursos; volta no
  dia seguinte ou quando outro recurso entra no vermelho.
- **Meu plano** (`/[slug]/meu-plano`, menu Empresa › Meu plano, `company_plan.view`): card do plano (nome, para quem
  serve, preço da cobrança, Mensal/Anual, "Ciclo atual: dd/mm a dd/mm", aviso de descontinuado, **"Alterar plano"** com
  `company_plan.manage`); lista das 8 features com "usado / limite" e barra animada (Framer Motion) verde/amarela/vermelha
  pelos limiares, "Ilimitado" só com o uso, limite 0 "Indisponível no seu plano", janela de 24 h atual nas conversas por
  dia; bloco **Usuários** (ZC-23): "N usuários de M incluídos + K vagas adicionais", compra de vagas (preço por vaga,
  quantidade, total animado, "Contratar vagas") e os blocos contratados; com assinatura, ciclo atual e próxima cobrança
  vêm dela, avisos da cobrança, "Cancelar assinatura"/"Manter assinatura", "Gerenciar pagamento", retorno do checkout
  e o card "Dados de cobrança" (ver `payments.md`). Skeleton, erro com tentar novamente e vazio (sem planos cadastrados).
- **Planos** (`/[slug]/meu-plano/planos`): o mesmo `LandingPlanCard` da LP com os planos ativos, mais o atual mesmo
  descontinuado (selo "Plano atual"; com vagas compradas, o link "Gerenciar vagas"). Com o pagamento disponível e
  `company_plan.manage` (ou D24), os planos pagos têm o botão de assinar (texto da integração Planos), que leva ao
  checkout ou à troca; `?assinar={plano}&ciclo={ciclo}` (vindo de `/assinar`) abre o fluxo sozinho. Grátis ou sem
  pagamento: sem controle. O selo do destaque é o texto publicado da LP.
- **Card Plano da administração** (ZC-23): "Cobrança: {plano assinado} ({ciclo})"; toda troca manual grava a
  sobreposição (`companies.planoSobreposto`, D17) e não chama o gateway; com sobreposição, o aviso e "Seguir
  assinatura" (`POST /api/companies/{id}/plan/follow-subscription`). O escritor único do plano é `writeCompanyPlan`.

- **Selo do plano no hub** (`CompanyPlanBadge`, `Lozenge` informação/aviso): no canto superior esquerdo da capa do
  `CompanyBrandCard`, "Plano {nome}" do plano que vale agora (`companyPlanBadge`, só leitura: resolve sem gravar a
  correção, que é gravada ao entrar no CRM). Descontinuado: amarelo e "Plano {nome} — descontinuado, vale até
  dd/mm/aaaa" na dica (`title`) e em texto `sr-only` no selo; o link "Entrar" do cartão (rótulo próprio) aponta para
  esse texto com `aria-describedby`. Os planos são lidos uma vez por listagem (`loadPlansForBadges`, nunca
  lança): fora do ar, os cartões ficam sem selo. No início (`MeCompany.plano`, `listUserCompanies`), só com
  `companies.view` ou `company_plan.view` nos perfis válidos da empresa (`buildCompanyContext`); na administração
  (`CompanyListItemDto.plano`, `GET /api/companies`), só com `companies.view` (quem lê só pelo cadastro em lote
  recebe `plano: null`).
- **Filtro "Plano"** na lista de empresas (`/administracao/empresas`, `CompanyFilters`, URL `?plano=id1,id2`): as
  opções são os planos em vigor nas empresas listadas, sem repetir, em ordem alfabética (`planFilterOptions`);
  marcado, mostra só as empresas nesses planos.

## APIs e tempo real

- `GET /api/{slug}/plan` (visão do Meu plano) e `GET /api/{slug}/plan/plans` (planos do app): `company_plan.view`;
  autenticação → empresa (404 genérica) → permissão (403).
- `GET /api/{slug}/company/branches/usage` (indicador da aba Filiais em Cadastros › Empresa, ZC-17): `{ item, limiares }`
  por `getTotalFeatureUsage` — mesma contagem e mesmo limite de `assertCanAdd`; leitura com `company.data.view`,
  `company.branches.edit` ou `company.branches.import`. Chave `companyPlanKeys.branchUsage(slug)`, invalidada junto com o
  Meu plano (salvar/importar filial e tempo real).
- Eventos `plan-usage-updated` (`{ companyId, feature }`), `company-plan-changed` (`{ companyId }`) e, da cobrança (ZC-23),
  `company-billing-changed` (`{ companyId }`) no canal da empresa e no de cada filial (`plan-events.ts`); `company_plan.view` entra em `COMPANY_RESOURCE_VIEW_KEYS`. As chaves de
  Cadastros da empresa (`company.data.*`, `company.branches.*`) **não** entram: o canal `-all` leva eventos de outros
  módulos. O indicador de filiais é atualizado pelas gravações da própria tela e, em tempo real, só para quem também tem
  uma chave de recurso.
  `useCompanyPlanRealtime` invalida as consultas. No hub, `useCompanyIdentityRealtime` também recarrega os cartões (e o
  selo) com `company-plan-changed`. Renomear um plano na integração não avisa as empresas: o nome novo aparece no
  próximo carregamento do hub.

## Testes

`__tests__/features/company-plan/*` (ciclo, resolução, limites, mudanças dos planos, serviço, telas, faixa e aviso),
`__tests__/app/api/company-plan-routes.test.ts`, `__tests__/lib/api-plan-limit.test.ts`,
`__tests__/lib/db/plans-features-and-default-migration.test.ts`, `__tests__/lib/db/company-plan-permissions-migration.test.ts`
e os casos de regressão em cada ponto de bloqueio. `__tests__/helpers/plan-limits.ts` deixa os limites neutros nos testes
que não tratam deles.

## Marketing (ZC-93)

O benefício `marketing` é de disponibilidade, sem consumo: `0` indisponível, `1` disponível e ausente mantém os planos existentes sem bloqueio. Fica fora de cotas e alertas de uso.
