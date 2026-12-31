# Módulo: Configurações da empresa

Página `/[slug]/configuracoes` (menu **Configurações**, último item da empresa) com um container de
abas copiado das abas de Fretes do Smart Desk (`FreightList`), usando a cor primária da empresa.
Cada aba aparece por permissão: **WhatsApp** (primeira, quando visível), **Fontes de dados**,
**Ficha do cliente**, **Produtos**, **Dashboards**, **Metas**, **Públicos prontos**, **Alertas**,
**Carteira**, **Vendas**, **Agente Atendente** e **Agente Classificador**. Troca de aba com
`AnimatePresence mode="wait"` + `tabMotionProps`.

**Cada aba — e cada sub-aba — é um segmento do caminho** (ZC-27, ver
[abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md)): `/[slug]/configuracoes/<aba>` e
`/[slug]/configuracoes/<aba>/<secao>`. As abas vivem em `tabs.ts` (`SETTINGS_TABS`,
`WHATSAPP_SETTINGS_TABS`, `CLIENT_PROFILE_TABS`, `PRODUCT_SETTINGS_TABS`,
`SALES_AGENT_SETTINGS_TABS`, `CLASSIFICADOR_SETTINGS_TABS`, `SETTINGS_SUB_TABS`, `settingsPath`), lidas
pela tela e pelo catálogo de guias. O caminho-base, a aba desconhecida, a aba sem permissão e o
endereço antigo `?secao=<aba>` redirecionam para a primeira aba visível (ou a aba pedida). Trocar de
aba muda a URL e o histórico sem remontar a tela; as sub-abas também têm endereço e o guia da aba
vale de reserva para elas. Cada aba tem um guia próprio no catálogo.

## Aba WhatsApp (`components/whatsapp/WhatsAppSettingsTab.tsx`)

Regras do canal em `modules/whatsapp.md`. **R1 (dono, 25/11/2026, ZC-47)**: duas abas de canal no topo do card
(`WhatsAppChannelTabs`, destaque deslizante animado): **Meta API** e **WhatsApp Web**. Sub-abas no caminho
(`/[slug]/configuracoes/whatsapp/<meta|templates|custos|web>`): `meta` = **Números da empresa**; **Templates** (só com
número ativo) e **Custos** continuam em `/templates` e `/custos`, dentro da aba Meta API (que fica destacada); `web` =
WhatsApp Web. `/whatsapp`, `/whatsapp/numeros`, o antigo `/numero` e `/templates` sem número ativo caem em `/meta`.
O conteúdo da Meta foi movido sem mudança de comportamento para `meta/MetaApiPanel`. Subtítulo do card: "N números
ativos" ou "Nenhum número cadastrado".

- **WhatsApp Web** (`web/WhatsAppWebTab`, ZC-47): explicação, contador do plano (`InstanceUsage`: "N de M instâncias"
  com barra nas cores dos limiares; sem limite, "N instâncias ativas") e "Nova instância" (`settings.whatsapp.edit`,
  desabilitado com o servidor indisponível). Estados: esqueleto, erro com "Tentar novamente", vazio ("Nenhuma instância
  de WhatsApp Web") e faixa "O WhatsApp Web não está disponível no momento. Fale com o suporte.". Cada instância
  (`InstanceCard`): rótulo, número e perfil, estado (Conectada / Aguardando leitura / Desconectada, animado), conflito,
  aviso de webhook não configurado, "Conectar"/"Ver QR code", interruptor **Ativo** (`settings.whatsapp.select`,
  otimista; desativar pede confirmação) e menu (Detalhes e opções, Conectar/Reconectar, Renomear, Reiniciar,
  Sincronizar histórico, Desconectar, Excluir — críticas com `ConfirmInstanceActionDialog`). `?instancia={id}` (atalho
  "Reconectar" do Atendimento) abre o assistente na instância desconectada, ou os detalhes.
- **Assistente de criação** (`web/wizard/CreateInstanceWizard`, `WizardStepper` + `AnimatePresence mode="wait"`):
  Rótulo (mesmo schema da rota, 1 a 60) → Forma de conexão (QR code ou código de pareamento) → Conectar (QR com
  "Renova em N s · QR x de y" e "Gerar novo QR" no limite; ou telefone com DDI e DDD validado enquanto digita e o código
  em fonte grande monoespaçada) → Conectada (perfil, recebimento de mensagens e "Concluir"). A etapa mostrada deriva do
  estado ao vivo (tempo real + consulta a cada 8 s). Reconectar começa em "Forma de conexão".
- **Detalhes e opções** (`web/InstanceDetailsDialog`): perfil, recebimento de mensagens com "Tentar novamente",
  confirmação de leitura e "digitando…" (mesmos modos da Meta), "Criar leads com as mensagens recebidas" (R5),
  "Quando alguém responder pelo celular" (R4, `OptionTabs` + minutos para "Pausar por um tempo") e "Sincronizar
  histórico" com o progresso ("N conversas e M mensagens importadas").

- **Números da empresa** (`number/CompanyNumbersTab`, cópia da origem sem número padrão): explicação "Cadastre os
  números da empresa na Meta. Todos os números ativos recebem mensagens; o número de cada envio é escolhido na
  conversa, na campanha ou na configuração do envio." e "Cadastrar número" (`settings.whatsapp.edit`). Lista animada:
  título, número em mono e "WABA … · Phone ID …", selo de situação com motivo, interruptor **Ativo**
  (`settings.whatsapp.select`, resposta otimista com reversão e toast "Número ativado."/"Número desativado."/"Não foi
  possível alterar o número."; desativar pede "Desativar o número?"), "Ver detalhes", "Alterar" e "Remover".
- **Ver detalhes** (`number/NumberDetailsDialog`): abas Informações (`NumberDetailsCard` com rótulo, número de
  exibição, nome verificado, situação, qualidade, limite, origem, Cloud API, "Configurado/Não configurado" dos segredos,
  "Atualizar dados", e a `ReadReceiptSection` do número) e Templates do número (filtros só no modal; desabilitada em
  número desativado, com "Número desativado: os templates só aparecem para números ativos.").
- `NumberFormDialog` (mesmo schema da API, `whatsAppNumberSchema`): "Rótulo (opcional)" (ex.: Comercial); no cadastro
  os segredos são obrigatórios; na alteração "vazio mantém o atual" e WABA/Phone ID ficam somente leitura (outro número =
  cadastro novo); 422 marca o campo apontado pelo servidor. `RemoveNumberDialog` cita o número e avisa que os envios
  pendentes das campanhas dele falham como "número removido".
- **Confirmação de leitura** (`number/ReadReceiptSection`, por número): `OptionTabs` com Não enviar / Ao receber /
  Ao abrir a conversa e switch "digitando", gravados na hora (resposta otimista com reversão e toast).
- **Templates** (`templates/TemplatesTab`): seletor "Número" (`?numero=`, padrão o primeiro ativo, omitido) e a lista da
  WABA desse número com filtros, "Sincronizar com a Meta", "Novo template", editar/excluir só os da empresa
  (`DeleteTemplateDialog`, exclusão otimista com reversão). Formulário em página:
  `/[slug]/configuracoes/whatsapp/templates/novo` e `/{templateId}`, com `?numero=` (e `?voltar=numeros` quando aberto
  do "Ver detalhes") (`template-form/**`, prévia no estilo do WhatsApp, categorias Marketing, Utilidade e Autenticação).
  `error.tsx` no segmento `configuracoes/whatsapp`.
- Tempo real: `whatsapp-number-updated` e `whatsapp-templates-updated` (canal `-all` e canais de
  filial da empresa) invalidam as consultas.
- Permissões: `settings.whatsapp.view` (aba), `settings.whatsapp.edit` (cadastrar, alterar, remover e confirmação de
  leitura), `settings.whatsapp.select` (interruptor Ativo), `settings.whatsapp.templates` (templates).
- Pendência de conferência visual (não houve navegador nesta entrega): lista de números e modal "Ver detalhes" em 360,
  390 e ≥1024 px; seletor de número com 2–4 números (abas) e mais de 4 (lista).
- **Custos** (ZC-45, `whatsapp/costs/WhatsAppCostsTab`, caminho `/whatsapp/custos`, servido pela página dinâmica
  `[aba]/[secao]`): visível com **ao menos um número cadastrado** (ativo ou não) e `settings.whatsapp.costs.view`;
  sem isso o caminho cai em "Números da empresa". Molde das abas Consumo (`UsagePanel`): "Período" (`useUsageRange`,
  padrão "Último mês", inválido mostra "Período inválido"), "Número" (`CostNumberFilter`, `SearchPicker` com todos os
  números, inativos com selo; vazio = "Todos os números"; `?custoNumero=` na URL, padrão omitido) e "Atualizar".
  `CostTotals`: "Custo estimado" (valor, cobráveis, gratuitas e, quando houver, "N a confirmar") e "Custo real na Meta" (`RealCostBlock`: valor ou motivo,
  data da consulta, avisos, "Tentar novamente" com erro próprio) **sempre lado a lado** (2 colunas também no celular),
  e "Totais parciais: N mensagens sem preço definido". Abaixo, `CostReconciliationNote` (ZC-62, alvo
  `whatsapp.custos.conciliacao`, só com o custo real disponível): "R$ X do custo na Meta vem de N mensagens que o
  Zaturno não contabilizou: enviadas antes do registro (dd/mm/aaaa), por fora do Zaturno (celular, outro sistema) ou sem
  confirmação de entrega.", "A Meta não cobrou N mensagens que o Zaturno estimou como cobráveis (por exemplo, número de
  teste da Meta)." e a tabela "Custo real na Meta por categoria". Tabelas "Consumo por origem" (5 linhas + Total; coluna
  "A confirmar" só quando houver) e "Consumo por categoria" (linha "A confirmar pela Meta"); vazio "Nenhuma mensagem cobrável no período" com "Último mês". `CostLimitsCard`: "Ciclo atual" (mês do
  plano), barras animadas (`SpendLimitBar`: consumido / limite, percentual para baixo, Atenção/Crítico/Limite atingido,
  excedido, "Limite do plano · da empresa · do número — vale o menor", "Ao atingir") e "Definir limite mensal"/"Alterar
  limite" (`settings.whatsapp.costs.edit`) → `SpendLimitDialog` (escopo Empresa e, com número escolhido no filtro,
  Número; valor em R$, vazio = sem limite; "Ao atingir o limite" em `OptionTabs` com as 4 opções; aviso "Este valor já
  foi ultrapassado neste mês."). Tempo real: `whatsapp-costs-changed`. Regras em `whatsapp.md`, "Custos do WhatsApp".
- Com um número escolhido, o card de limites mantém o total da empresa como contexto e mostra só o número escolhido,
  com o gasto dele mesmo sem limite próprio. Nesse caso, a barra usa o total da empresa, pois os tetos são compartilhados.
  Atualizações dos dados não apagam o rascunho do diálogo. Se o limite já estiver atingido e a ação restringir envios,
  o diálogo informa quais envios serão afetados. Em "Pausar campanhas", novos disparos são recusados e campanhas em
  andamento só são pausadas na próxima tentativa de envio.
- Pendência de conferência visual da aba Custos (ZC-45, sem navegador nesta entrega): blocos estimado/real lado a lado
  em 360 e 390 px (valores longos quebram linha), barras dos limites, diálogo com as 4 opções em `OptionTabs` (quebra em
  linhas no celular), incluindo o aviso de bloqueio e a barra do número sem limite próprio, e a faixa de custo no topo
  junto da faixa do plano, nos temas claro e escuro, em 360, 390 e ≥1024 px.

### Envio de propostas e cotações pelo WhatsApp (aba Vendas, ZC-37)

`DocumentSendingSettingsCard` + `GET/PUT /api/{slug}/settings/document-sending` (`settings.sales.view` /
`settings.sales.preferences.edit`, auditoria `ConfiguracaoVendas`): "Número de envio" (`SendingNumberField`, com o aviso
do servidor quando o número está desativado ou foi removido) e "Cliente que já tem conversa": "Conversa mais recente do
cliente" (`conversa_recente`, padrão: a conversa mais recente do contato num número ativo) ou "Sempre o número de
envio" (`numero_configurado`). Ferramentas `configuracoes_envio_documentos` e `_salvar`.

## Onde fica

| Parte | Caminho |
|---|---|
| Página | `src/app/[slug]/configuracoes/page.tsx` (base), `.../configuracoes/[aba]/page.tsx`, `.../configuracoes/[aba]/[secao]/page.tsx` → `src/features/settings/components/SettingsView.tsx` |
| Abas e sub-abas | `src/features/settings/tabs.ts` (ids, rótulos, permissões e `settingsPath`) |
| Aba WhatsApp | `components/whatsapp/{WhatsAppSettingsTab,number-tabs,field-errors}`, `components/whatsapp/number/*`, `components/whatsapp/templates/TemplatesTab.tsx`, `components/whatsapp/template-form/**`, `hooks/useWhatsAppSettings.ts`, `hooks/useWhatsAppTemplates.ts`, páginas `src/app/[slug]/configuracoes/whatsapp/templates/**` |
| Componentes de template do WhatsApp (reaproveitados) | `components/whatsapp/templates/{TemplateList,TemplateFilters,TemplateRow,TemplateStatusBadge}.tsx` (lista em modo seleção da campanha e da Nova conversa), `components/whatsapp/template-form/preview/*` (prévia no estilo do WhatsApp), `schemas/whatsapp-template.schema.ts` (`MEDIA_RULES`, `TemplateFormInput`), `utils/template-*.ts`, `utils/text-formatting.ts`, `types.ts` (`WhatsAppTemplateDto`, `WhatsAppTemplateListDto`), `hooks/useWhatsAppTemplates.ts` (chaves do cache) |
| Formatação do WhatsApp | `src/features/whatsapp/utils/whatsapp-markdown.ts` (parser puro, reaproveitável no atendimento) |

## Aba Dashboards

O que os relatórios contam, definido pela própria empresa — nada de negócio fica fixo no código
(cada empresa tem as suas categorias de produto). Coleção `dashboard_settings` (uma por empresa,
`companyId` único; modelo `DashboardSettings`), feature `src/features/dashboard-settings/`
(`schemas.ts` = mesmo schema na API e nos formulários, `services/dashboard-settings-service.ts`),
tela `src/features/settings/components/dashboards/*`, hook `hooks/useDashboardSettings.ts`.

- **Indicadores de volume** (até 6): nome no dashboard (único, sem acento/caixa), unidade,
  categorias de produto que entram (escolhidas entre as usadas nos produtos da empresa,
  `MultiAutocomplete`; categoria já configurada continua listada) e ativo (`FormToggleCard`). Cada
  indicador ativo vira card no relatório "Por campanha", coluna na tela de clientes da campanha e
  ordenação no ranking (ver `dashboard.md`). Excluir pede confirmação.
- **Mensagem não entregue**: prazo em horas (1–168, padrão 24) para "Enviado, aguardando entrega"
  virar "Enviado, não entregue".
- **Agente Atendente** (`agenteVendedor`, só aparece quando a empresa usa o agente — `agenteEmUso`):
  regra de **carteira** da aba "Agente Atendente" do dashboard para quem tem a carteira restrita
  (`lead`, padrão: responsável do lead; `destino`: quem recebeu a passagem; `filial`: só a filial).
  `OptionTabs` com a explicação da opção escolhida; ausente no `PUT` = mantém o gravado. O funil do
  agente não é configurável: `funil` gravado em documento antigo é ignorado e sai no
  próximo salvamento. Ver `dashboard.md`.
- As cores dos gráficos não são configuráveis: são sempre geradas da cor da marca da empresa.
- Sem documento valem os padrões (nenhum indicador, 24 h, carteira pelo lead).
- `GET /api/{slug}/settings/dashboards` (`settings.dashboards.view`) traz a configuração e
  `categoriasDisponiveis`; `PUT` (`settings.dashboards.edit`, sensível) grava a configuração
  inteira (indicador sem `id` é novo; id existente é mantido). Resposta otimista com reversão e
  toast; auditoria `ConfiguracaoDashboards` (antes/depois); evento `dashboard-settings-updated`
  (payload vazio) nos canais da empresa e das filiais, que refaz a aba e os relatórios abertos.

## Aba Metas

Tipos de meta das campanhas da empresa: coleção `goal_types` (modelo `GoalType`, `companyId` indexado,
nome único por empresa sem acento/caixa em `chave`), feature `src/features/goal-types/` (`constants.ts`,
`schemas.ts` = mesmo schema no formulário e na API, `services/goal-type-service.ts`,
`hooks/useGoalTypes.ts`), tela `src/features/settings/components/goals/*`.

- Os três **padrão** — Meta financeira (R$), Meta de conversão (%), Meta de acionamento (%) — são criados
  na primeira leitura (idempotente, pela `metrica`; fora de migração). Têm o realizado calculado na
  campanha (`modules/campaigns.md`, "Regras, metas e período"); podem ser renomeados e desativados, mas o
  tipo do valor não muda.
- **Novo tipo**: nome + tipo do valor (`OptionTabs` Percentual | Moeda | Número); realizado informado à
  mão na campanha. Editar e desativar (o interruptor na lista); desativado não aparece em campanhas novas
  e continua nas que já usam.
- `GET /api/{slug}/settings/goal-types` (`settings.goals.view`, `campaigns.edit` ou `campaigns.view` — o
  assistente lê os tipos), `POST` e `PATCH .../{id}` (`settings.goals.edit`, sensível). Nome repetido →
  409 `GOAL_TYPE_DUPLICATE`; id de outra empresa → 404. Resposta otimista com reversão e toast; auditoria
  `TipoMeta` (antes/depois); evento `goal-types-updated` (canais da empresa e das filiais) refaz a lista.

## Aba Públicos prontos

Públicos prontos das campanhas (`audience_presets`, feature `src/features/audience-presets/`): lista na
ordem da etapa Segmento (arrastar reordena), ativar/desativar, criar e editar (nome, descrição, ícone e os
filtros do segmento, sem filiais nem lista; período por atalho fica relativo). Cinco padrão criados na
primeira leitura. Aba visível com `settings.audiences.edit` ("Configurar públicos prontos"); o menu
Configurações também aparece com ela. Regras, APIs e testes: `modules/audience-presets.md`.

## Aba Alertas

Quais alertas da central a empresa usa e o prazo de cada um (`alert_settings`, feature `src/features/alerts/`):
blocos Vendas, Campo e Carteira e financeiro, liga/desliga e Prazo com limites; tipos "Em desenvolvimento"
travados; salvar audita e reavalia os alertas na hora. Aba visível com `settings.alerts.view` (somente
leitura sem `settings.alerts.edit`); `?secao=alertas` abre direto (links "Configurar" do sino e "Configurar
alertas" da tela). Regras, APIs e testes: `modules/alerts.md`.

## Aba Carteira

Item **Devolução ao Bolsão** (`ReturnSettingsCard`, primeiro da aba): ligada (padrão), dias sem
contato (padrão 90) e "Avisar quantos dias antes" (padrão 15, menor que os dias sem contato). `GET/PUT
/api/{slug}/settings/portfolio-return` (`settings.portfolio.view` / `settings.portfolio.return`, sensível;
sem ela o card fica somente leitura). Auditoria `ConfiguracaoCarteira`. Regra e rotina em
`modules/portfolios.md`.

Item **Prazo para vender cliente do Bolsão** (`SaleTrialSettingsCard`, logo abaixo da Devolução):
ligado (padrão), "Dias para vender" (padrão 15) e "Avisar quantos dias antes" (padrão 3, menor que os dias para
vender; inteiros de 1 a 365). `GET/PUT /api/{slug}/settings/portfolio-sale-trial` com as **mesmas permissões da
Devolução** (`settings.portfolio.view` / `settings.portfolio.return`; sem ela, somente leitura). Mudar o prazo vale
para quem entrar em teste depois. Auditoria `ConfiguracaoCarteira` (`testeBolsao` antes/depois). Regra em
`modules/portfolios.md`.

Item **Importância** (`ImportanceSettingsCard`, `src/features/client-importance/`): **Corte de Alta**
e **Corte de Média** (% acumulado do faturamento de 12 meses da empresa; padrão 80% e 95%; inteiros entre 1 e
100 e Média maior que Alta — `importanceSettingsSchema`, o mesmo na API e no formulário), o interruptor
**Tarefa atrasada no topo da Prioridade** da Minha carteira (padrão: ligado) e a distribuição atual dos
clientes por nível (números animados). Gravado em `portfolio_settings.importancia` (ausente = padrão). `GET/PUT
/api/{slug}/settings/portfolio-importance` (`settings.portfolio.view` / `settings.portfolio.importance`,
sensível; sem ela o card fica somente leitura). Mudar um corte **recalcula a Importância na hora** (falha no
cálculo fica no log e a rotina diária corrige). Resposta otimista com reversão e toast; auditoria
`ConfiguracaoCarteira` (antes/depois de `importancia`). Regra do cálculo em `modules/clients.md`,
"Importância do cliente".

Item **Resumo matinal** (`MorningSummarySettingsCard`, `src/features/my-day/`): ligado, **Horário** (de
15 em 15 minutos), **Dias** (botões de seg a dom, ao menos um) e o **Template** usado fora da janela de 24 h
(mapa de templates da campanha/Nova conversa com o catálogo `MORNING_SUMMARY_CATALOG`; só templates sem mídia
no cabeçalho; prévia com um exemplo). Padrão: ligado, 07:00, de segunda a sexta, sem template. Gravado em
`portfolio_settings.resumoMatinal` (com a cópia do formato do template). `GET/PUT
/api/{slug}/settings/morning-summary` (`settings.portfolio.view` / `settings.portfolio.morning_summary`,
sensível; sem ela o card fica somente leitura) e `GET .../morning-summary/templates` (aprovados do número em
uso). Template fora do número 409 `TEMPLATE_UNAVAILABLE`; com mídia 422 `TEMPLATE_MEDIA_HEADER`; variável sem
origem 422 `TEMPLATE_INCOMPLETE`. Resposta otimista com reversão; auditoria `ConfiguracaoCarteira`
(antes/depois de `resumoMatinal`, template pelo nome). Regras em `modules/my-day.md`.

Item **Tipos de compromisso** (`PortfolioSettingsTab`, `src/features/agenda/components/settings/`):
lista animada com os fixos primeiro — Reunião, Ligação e Visita, com cadeado "Fixo" e não editáveis;
Visita com o selo "Em desenvolvimento" (depende de Visitas e check-in) — e os da empresa
(nome, cor da paleta `ColorTokenSelect`, ativo). Desativado não aparece em compromissos novos; os
antigos continuam com ele. `GET /api/{slug}/settings/appointment-types` (`settings.portfolio.view` ou
`agenda.own`), `POST` e `PATCH .../{id}` (`settings.portfolio.edit`, sensível). Nome único por empresa
sem acento/caixa (409 `APPOINTMENT_TYPE_DUPLICATE`), nome de tipo fixo 409 `APPOINTMENT_TYPE_RESERVED`,
fixo 422 `APPOINTMENT_TYPE_FIXED`. Resposta otimista com reversão; auditoria `TipoCompromisso`; evento
`appointment-types-updated`. Regras da Agenda em `modules/agenda.md`.

## Aba Fontes de dados

De onde vêm clientes, produtos, ofertas, estoque e histórico de compras da empresa (cadastro, planilha
ou API de entrada), com totais, último envio/importação e troca da fonte.
Permissões `settings.datasources.view` e `settings.datasources.manage` (sensível). Detalhe em
`modules/data-sources.md`, "Aba Fontes de dados".

## Aba Ficha do cliente

Campos personalizados do cliente da empresa: criar, editar, arquivar/restaurar e ordenar
(`settings.clientprofile.view` / `.manage`, sensível). A seção de painéis da fonte entra na fase 5
do plano. Detalhe em `modules/custom-fields.md`.

## Aba Produtos

`ProductSettingsTab` (`src/features/products/components/settings/`), com `settings.products.view` /
`.manage` (sensível), em duas sub-abas:

- **Condições de pagamento** (`PaymentConditionsSection`): as colunas de preço do produto.
  A base (`a_vista`, cadeado e selo "Base") fica fixa no topo e não arquiva; as demais são criadas
  (nome + parcelas + "o preço informado é" parcela/total, com exemplo ao vivo), renomeadas,
  arquivadas/restauradas e ordenadas arrastando (dnd-kit, resposta otimista). Regras em
  `modules/offers.md`, "Condições de pagamento".
- **Atributos do produto** (antes "Campos do produto"): campos personalizados com entidade `produtos`
  (mesma seção `CompanyFieldsSection` e mesmo formulário da Ficha do cliente; sem "quem preenche",
  destaque nem "onde usar"), com a marca **Interno** (selo com cadeado na lista): atributo interno
  (ex.: custo) nunca vai ao Agente Atendente nem a outro serviço de IA. O preenchimento no cadastro do
  produto aparece como "em desenvolvimento" até a fase 3 do plano de preços. A seção é o componente
  `ProductAttributesSection` (`features/products/components/settings/`), reaproveitado na aba
  Conhecimento do Agente Atendente. Detalhe em `modules/custom-fields.md`.

## Aba Agente Atendente

`sales_agent.configure` com acesso a todas as filiais. Interruptor (pré-requisitos ao ligar,
confirmação ao desligar com conversas em andamento) e as abas Geral, Qualificação, Conhecimento,
Assuntos e passagem, Oportunidades, Memórias (da empresa) e Simulador — trocar de aba com alterações
pede "Descartar as alterações?" (Descartar | Continuar editando). Na aba Conhecimento dá para criar, editar e arquivar os atributos do
produto (com `settings.products.manage`), criar famílias e escrever ou excluir fichas. Regras em
`modules/sales-agent.md`.

## Aba Agente Classificador

Aba "Agente Classificador" (`classificador.configure`), com o interruptor e as abas Sinais e pesos,
Classes, Recompra e Indicação, mais a prévia antes de salvar. Ver `classificador.md`.

## Aba Agente Garimpeiro

Aba "Agente Garimpeiro" (`garimpeiro.view`; editar com `garimpeiro.configure` e todas as filiais), com o interruptor e
as pendências para ligar no topo e as sub-abas Empresa alvo ideal, Desqualificação, Memória e Execuções
(`/{empresa}/configuracoes/garimpeiro/<aba>`). Com o agente desligado nas Integrações de IA, a aba some para quem não
tem `integrations.ai.view`. Ver `garimpeiro.md`.

## APIs (todas via `withCompanyRoute`: 401 → 404 genérica → 403)

As rotas de cada aba estão no módulo da aba (ver os links de cada seção).

## Permissões

Cada aba tem as suas folhas no grupo "Configurações da empresa" (ver o módulo da aba). O item de
menu usa `requires` com a permissão de visualização de cada aba (qualquer uma; protege a rota). "Vendas (modelos de proposta)": `settings.sales.view`/`.edit` (ver
`modules/proposals.md`); a aba mantém o nome **Vendas** e reúne os modelos (categoria, imagem e
texto — validade e pagamento são informados em cada proposta) e as **categorias** dos modelos
(gerenciadas só com escopo global). No topo da aba, o card **"Exibir e contabilizar cotações e
propostas canceladas no histórico do cliente"** (`ClientHistorySettingsCard`; coleção
`sales_settings`, uma por empresa; padrão **ligado**): ver com `settings.sales.view`, alterar com
`settings.sales.preferences.edit` (folha de empresa, sensível, sem escopo de filial; sem ela o card
fica somente leitura e o `PUT` responde 403). `GET`/`PUT /api/{slug}/settings/sales-preferences`;
gravar é auditado (`ConfiguracaoVendas`, antes/depois), tem resposta otimista com reversão e toast e
publica `sales-settings-updated` (payload vazio) no canal da empresa e nos de filial. Cada usuário
pode sobrescrever o padrão só para si pelo switch "Mostrar canceladas" da página do cliente;
escolher o mesmo valor do padrão volta a seguir a empresa (ver `proposals.md`).

## Testes

`__tests__/features/settings/{settings-view-section,template-list-select,whatsapp-template-schema}.test.ts(x)`,
`__tests__/features/settings/whatsapp/*` (aba WhatsApp: card do número, estado vazio, cadastro, troca,
campo marcado no 422, confirmação de leitura, templates e mapeamento do formulário),
`__tests__/features/whatsapp/whatsapp-markdown.test.ts`.

## Aba Carteira › Visitas

Card `VisitSettingsCard` entre o Resumo matinal e os tipos de compromisso: Visitas ligado (padrão desligado),
raio do check-in, ciclo por importância, motivos de "Sem venda", formulário da visita, template do lembrete
(componente compartilhado `NotificationTemplateSection`, extraído do Resumo matinal) e "Relato pelos canais"
Em desenvolvimento. Alteração com `settings.portfolio.visits`; auditoria `ConfiguracaoCarteira`. Ver
`visits.md`.

## Aba Marketing (ZC-93)

`/{empresa}/configuracoes/marketing` (`marketing.view`, `marketing.configure` ou `marketing.manage_sends`): interruptor, finalidades, textos de autorização com versões, prazos globais só para leitura e limites da atribuição. Ver `marketing.md`. Sub-abas no caminho (ZC-95): **Geral** (`/geral`, o conteúdo acima) e **Conversões** (`/conversoes`, ver `marketing-conversions.md`), **Sites e formulários** (`/sites`) e **Gerador de links** (`/links`, ver `marketing-sites.md`), **Meta Ads** (`/meta-ads`, ZC-99, ver `marketing-meta-web.md`), **Meta Ads — WhatsApp** (`/meta-whatsapp`, ZC-100, ver `marketing-meta-whatsapp.md`) e **Google Ads** (`/google-ads`, ZC-98, ver `marketing-google-ads.md`), além de **Formulários da Meta** (`/formularios-meta`, ZC-96). Quem só gere os envios vê apenas Google Ads; sem sub-aba, abre a primeira permitida.
