# Campanhas

Campanhas de WhatsApp B2B da empresa: criação em 5 etapas, submissão, aprovação e disparo pelo
número de WhatsApp da empresa (canal da Meta, `whatsapp.md`). O disparo tem **motor próprio**
(`src/features/campaigns/dispatch`, ver "Disparo"), fora do agendador de rotinas, sem fila.

Código: `src/features/campaigns/` (constantes, schemas, `utils/` puros, `services/`, `hooks/`,
`components/`), rotas `src/app/api/[slug]/campaigns/**` e telas `src/app/[slug]/campanhas/**`.
Toda leitura/mutação é filtrada pelo `companyId` da empresa do slug; campanha inexistente ou fora
do escopo → 404.

## Ciclo de vida (`utils/lifecycle.ts`, validado no servidor)

```
rascunho ─submeter─► aguardando_aprovacao ─aprovar─► agendada
aguardando_aprovacao ─devolver (observação ≥ 5)─► rascunho
aguardando_aprovacao ─retirar (só quem submeteu)─► rascunho
agendada ─iniciar agora─► em_disparo
agendada | em_disparo ─pausar─► pausada ─retomar─► em_disparo (ou agendada, se ainda não começou)
agendada | em_disparo | pausada ─concluir envios─► concluida ; ─abortar (digitar "ABORTAR")─► abortada
concluida (envios terminados) ── exibida como "Ativa" até a data fim do período, depois "Encerrada"
```

- `runCampaignAction` valida o ciclo de vida (status, autoaprovação com justificativa).
- **Aprovar** exige o limite de 24 h do número (`getChannelLimit`; sem número → 409
  `WHATSAPP_NOT_CONFIGURED`), o template aprovado e completo, a versão revisada (`versao`; alterada
  depois → 409 `STALE_CAMPAIGN`) e **congela o público** (`campaign_recipients`, só contatos com
  WhatsApp válido; vazio → 409 `EMPTY_AUDIENCE`). Grava `disparo.templateEnviado`, `textoEnviado`
  (variáveis comuns já trocadas) e `planoEnvio`; a campanha fica **Agendada** e o motor começa no
  início da agenda. Corrida com outra pessoa descarta o público congelado.
- **Iniciar agora, pausar, retomar, concluir e abortar** (`dispatch/actions.ts`, rotas
  `POST /api/{slug}/campaigns/{id}/{start|pause|resume|complete|abort}`, permissões
  `campaigns.dispatch` e `campaigns.abort`): mudam o status com filtro pelo status lido (corrida com o
  motor → 409 `STALE_CAMPAIGN`). Iniciar move o início para agora e replaneja as metas; pausar grava
  pausa `REQUESTED`; retomar volta a Em envio (ou Agendada, se não começou) e limpa pausa, limitação
  e cursor; concluir/abortar cancelam os pendentes (`disparo.cancelados`) e abortar descarta a
  alteração pendente. Iniciar/retomar com o período ou a oferta vencidos → 409 `CAMPAIGN_EXPIRED`.

- Editável por inteiro em **Rascunho** e **Agendada** (`EDITABLE_STATUSES`) e, para **quem submeteu**, em
  **Aguardando aprovação** (sem retirar). Em **Em envio**, **Pausada** e **Ativa**, só alguns campos,
  como uma **alteração que passa por aprovação** (seção "Edição com aprovação"). Encerrada e Abortada
  ficam em leitura. O modo vem no detalhe: `modoEdicao` (`completo` | `alteracao` | `leitura`,
  `campaignEditMode`) e o motivo da leitura em `motivoBloqueioEdicao`.
- **Editar campanha Agendada a devolve para Rascunho**: o público congelado é descartado e é preciso
  submeter e aprovar de novo. A UI pede confirmação
  explícita antes de salvar (`ReturnToDraftDialog`).
- **Status exibidos**: Rascunho, Aguardando aprovação, Agendada, **Em envio** (`em_disparo`),
  Pausada, **Ativa**, **Encerrada** (`concluida`) e Abortada. Os envios terminarem (evento `completed`/
  `completed_early` ou "Concluir envios") **não encerram mais a campanha**: o status gravado continua
  `concluida`, mas a **situação exibida** (`utils/campaign-situation.ts`, `campaignSituation`) é `ativa`
  enquanto a data fim do período não passou (dia de Brasília, inclusive) e `concluida` ("Encerrada")
  depois — ou sem período (campanha antiga). Nada é regravado: a situação sai na leitura, sem
  agendador. `ativa` existe em `CAMPAIGN_STATUSES` só para exibição e filtro (nunca é gravada). Data fim
  com envios pendentes: continua "Em envio" até os envios terminarem. Filtro da lista por status usa
  `situationFilter`; o que trata campanha encerrada (funil: "campanha encerrada" e leads) usa
  `closedCampaignFilter` (abortada ou envios concluídos com a data fim passada).
- Submeter exige **o período da campanha válido** (data início e data fim, início a partir de hoje, fim ≥
  início e o início dos envios dentro do período — 422 `INVALID_PERIOD`), a data de início dos envios, o
  template e público não vazio. **A etapa Oferta não trava**: no modo "Oferta" a oferta escolhida precisa
  continuar ativa e não encerrada (409 `OFFER_UNAVAILABLE`) e ter ao menos um produto com preço final (R$ 0,00
  = brinde, ZC-35) nas UFs da campanha (409 `OFFER_WITHOUT_PRICE`; `offerHasSellableItem` em
  `services/campaign-offer-price.ts`, a mesma conta do assistente); no modo "Produtos avulsos", ao menos um
  produto ativo com preço — R$ 0,00 = grátis vale (409 `NO_PRODUCTS`; o sem preço sai ao salvar); "Sem oferta" não exige nada. Não há limite de destinatários
  por campanha no CRM (era configuração do canal removido).
- **Autoaprovação**: quem criou (`createdBy`) **ou** submeteu a campanha também aprova, com
  `campaigns.approve`, informando uma **justificativa obrigatória** (≥ 10 caracteres; `selfApprovalSchema`,
  `POST .../approve` com `{ justificativa }`; sem ela 400 `JUSTIFICATION_REQUIRED`). Grava
  `aprovacao.acao = "autoaprovar"` com a justificativa em `observacao` e a auditoria `APROVAR` com
  `autoaprovacao: true`. Na tela, o botão "Aprovar e agendar" abre o `SelfApprovalDialog`: a pergunta "Você
  que criou essa campanha, tem certeza que deseja aprovar?" e, ao confirmar, o campo Justificativa.
  Aprovação por outra pessoa continua igual, sem modal nem justificativa. Só quem submeteu retira.
- Toda transição grava histórico em `aprovacao[]` (`submeter`, `aprovar`, `autoaprovar`, `devolver`,
  `retirar`, `alterar_em_aprovacao` e as ações `alteracao_*`), auditoria e publica
  `campaign-updated`.
- **Histórico e responsáveis** (`utils/campaign-history.ts`): o detalhe traz `historico` (criada, enviada
  para aprovação, devolvida com a observação, retirada, aprovada/autoaprovada com a justificativa — quem
  e quando), `criadaPor` (perfil pelo `authId` do `createdBy`) e `aprovacaoResumo` (última aprovação não
  seguida de nova submissão). O card mostra "Criada por {nome}", "Aprovada por {nome} em dd/mm/aaaa" e o
  selo "Autoaprovada" com a justificativa (popover com o texto inteiro) — `CampaignCardPeople`; o detalhe e
  a revisão mostram a linha do tempo `CampaignHistory`. As ações de alteração aparecem só no
  histórico: "Aprovada por…" continua sendo a aprovação da campanha. O descarte automático (campanha
  encerrada) não tem usuário (`userId: null`, exibido sem "por").

## Edição com aprovação

**Aguardando aprovação** (só quem submeteu, `submetidaPor`, com `campaigns.edit`):
- A revisão (`CampaignReview`) oferece **Editar** (`?editar=1`), que abre o assistente completo; o texto
  "Para editar a campanha, retire-a da aprovação." saiu. "Retirar da aprovação" continua, também no
  rodapé do assistente ("Salvar alterações" e "Retirar da aprovação"; sem "Submeter").
- Salvar (`PATCH`) exige as mesmas checagens de submeter (`assertSubmittable`, público não vazio e no
  limite, limite de 24 h disponível); o público é recalculado com o escopo de quem submeteu. O status
  continua `aguardando_aprovacao` e o histórico ganha `alterar_em_aprovacao` ("Campanha alterada durante a
  aprovação"). Outra pessoa → 409 `NOT_EDITABLE`.
- Aprovar manda `versao` (`updatedAt` lido na revisão); se quem submeteu salvou depois → 409
  `STALE_CAMPAIGN` ("Revise de novo antes de aprovar").

**Em envio, Pausada e Ativa** (alteração com aprovação; `services/campaign-change-service.ts`,
`utils/campaign-change.ts`):
- **Editar** (cabeçalho e ícone do card, com `campaigns.edit` + `campaigns.submit`) abre o assistente com
  `?editar=1` no modo `alteracao`. Campos liberados (`fieldLocker`): Segmento → nome, objetivo, regras,
  metas; Oferta → modo, oferta ou produtos avulsos; Agenda → **data fim**, janela diária e velocidade (só
  Em envio e Pausada; na Ativa travam), responsáveis e tempo de reserva. Travados: filiais, filtros,
  público pronto, lista, tirados à mão, template, variáveis, número, data início e início dos envios
  (`PeriodEndField` e `ScheduleWindowField` com `dateLocked`).
- **Sem rascunho**: o Confirmar mostra "Enviar alteração para aprovação" (desabilitado sem diferença ou com
  pendência). As pendências são só as dos campos liberados (`changeIssues`): a data fim vale a partir de
  hoje (Brasília) e as regras de início não valem mais; a oferta só é conferida se mudou; o aviso de término
  depois da data fim usa os envios pendentes a partir de agora. Sair sem enviar abre o aviso de alterações
  não salvas com "Enviar alteração para aprovação" / "Descartar" / "Continuar editando".
- `POST /api/{slug}/campaigns/{id}/change` (`campaignChangeSchema`, estrito: campo travado → 400) grava
  `alteracaoPendente` (`campos`, `enviadaPor`, `enviadaEm`) **sem mudar a campanha** e o histórico
  `alteracao_enviar`. Recusas: nada mudou (422 `NO_CHANGES`), data fim no passado (422 `INVALID_PERIOD`),
  janela/velocidade na Ativa (422 `FIELD_LOCKED`), oferta inválida (409, mesmas mensagens de submeter) e
  outra pendente (409 `CHANGE_PENDING`). **Uma por campanha**: com pendente, ninguém edita (`modoEdicao`
  `leitura`, "Esta campanha tem uma alteração aguardando aprovação.").
- `DELETE .../change` (só quem enviou, `campaigns.submit`) retira; `POST .../change/return` (observação ≥ 5,
  `campaigns.approve`) devolve. Os dois descartam a alteração sem mudar a campanha
  (`alteracao_retirar`/`alteracao_devolver`).
- `POST .../change/approve` (`campaigns.approve`; quem enviou aprova com `justificativa`, autoaprovação;
  `versao` = `enviadaEm` revisado, senão 409 `STALE_CHANGE`): revalida, aplica os campos (sem pausar) e
  reatribui o `responsavelId` dos destinatários **pendentes** quando os responsáveis mudam. Metas mantêm o
  realizado das personalizadas; a nova data fim define o "Encerrada"; Pausada continua pausada. O histórico grava `alteracao_aprovar`/`alteracao_autoaprovar`
  com o `diff` ("O que mudou", `changeLines`).
- **Descarte automático** (`services/campaign-change-discard.ts`, sem agendador): abortar (ação ou evento
  `aborted`) → `alteracao_descartar_abortada`; campanha **Encerrada** (data fim passada) é percebida na
  leitura da lista e do detalhe → `alteracao_descartar_encerrada`.
- **Tela**: selo "Alteração aguardando aprovação" ao lado do status (`PendingChangeBadge`, card e
  cabeçalho); rodapé do card "Alteração aguardando aprovação de {nome}" e, para quem aprova, "Revisar
  alteração" (`?alteracao=revisar`). `ChangeReview`: "O que mudou" (antes → depois, `ChangeDiff`), o
  resumo da campanha como vai ficar e Aprovar / Devolver / Retirar alteração (quem enviou). No histórico,
  a alteração aprovada abre o que mudou. Filtro Status da lista: "Alteração aguardando aprovação"
  (`alteracao_pendente`, em `situationFilter`).

## Regras, metas e período

- **Regras da campanha** (`regras`, texto livre até 2.000): etapa Segmento, junto ao nome e ao objetivo;
  aparecem no resumo (Confirmar e revisão), no detalhe (`CampaignRulesCard`) e no **Atendimento**: a
  conversa que veio de campanha (última mensagem com `campanhaId`) mostra um aviso recolhível "Regras da
  campanha" (`CampaignRulesBanner`, `GET /api/{slug}/conversations/{id}/campaign`, `conversations.view`,
  escopo e 404 da conversa) enquanto a campanha vale (não abortada e dentro do período).
- **Metas** (`metas[]`): na etapa Segmento o usuário liga as metas (tipos ativos de Configurações › Metas
  — `modules/settings.md`) e informa o valor (R$, % até 100 ou número). Ao gravar, cada meta copia nome,
  tipo do valor e métrica do tipo (tipo de outra empresa → 422 `GOAL_TYPE_NOT_FOUND`). Acompanhamento
  (`GET .../goals`, `services/campaign-goals-service.ts`, `utils/goal-progress.ts`, `CampaignGoalsCard`):
  meta × realizado com barra animada, a partir da aprovação (público congelado):
  - financeira = valor convertido (cotações aceitas, base `campaign-client-rows.ts`) até a data fim;
  - conversão = clientes convertidos ÷ clientes acionados (mensagem entregue), em %;
  - acionamento = clientes acionados ÷ clientes do público, em %;
  - tipos personalizados: realizado informado à mão (`PATCH .../goals/{goalTypeId}`, `campaigns.edit`,
    auditado, resposta otimista).
  - cada meta traz também o **ritmo esperado** para hoje e o **status** (Não iniciada, No ritmo, Abaixo do
    ritmo, Atingida, Não atingida, Aguardando o realizado — `utils/goal-status.ts`) e, nas personalizadas,
    quem informou o realizado ("Informado por {nome} em dd/mm/aaaa"). Barra com a marca do ritmo e selo de
    status compartilhados com o dashboard (`components/goals/{GoalProgress,GoalStatusBadge}`). Regras e telas
    do dashboard: `modules/dashboard.md`, "Metas das campanhas";
  - ritmo da meta de acionamento = plano de envio: ao aprovar (publicar), a campanha grava a cópia do plano
    (`disparo.planoEnvio`: total e dias com envios e janela; `services/campaign-goal-timing.ts`), regravada a
    partir de agora em "Iniciar agora". Campanha antiga sem cópia recalcula com o limite atual da Meta.
- **Período da campanha** (`periodo: { inicio, fim }`, dias `yyyy-MM-dd`): quando a campanha vale
  (atendimento, negociação, metas). Etapa Agenda, campo próprio com o `DateRangeCalendar` (dias antes de
  hoje desabilitados). A **agenda de envio** continua igual (janela, velocidade, plano, capacidade do
  canal, término previsto), mas o calendário do início dos envios só aceita dias dentro do período (mudar o
  período limpa o início que ficou fora). Término previsto depois da data fim = **aviso** (Agenda,
  Confirmar e diálogo antes de submeter), não bloqueio. Resumo, revisão e detalhe mostram "Período da
  campanha" e "Agenda de envio" separados; o card mostra o período "dd/mm/aaaa a dd/mm/aaaa".

## Oferta

`oferta.modo` (`CAMPAIGN_OFFER_MODES`): **Oferta** (uma oferta cadastrada, `offerId`), **Produtos
avulsos** (`oferta.productIds`, só produtos ativos, preço cheio; busca por nome/código e filtro por
categoria — `ProductsPicker`) ou **Sem oferta** (institucional/relacionamento). Fora do modo "Oferta" o
`offerId` é limpo (a trava de oferta usada por campanha e os dados da oferta no template só valem com
oferta). Campanha antiga sem `modo`: "oferta" com `offerId`, "nenhuma" sem. Mensagem com variáveis da
oferta numa campanha sem oferta: aviso antes de submeter (`usesOfferData`). Oferta só com produtos sem
desconto já funciona como pacote a preço cheio.

**Estoque** (só com fonte de estoque e `stock.view`; nada bloqueia): nos produtos da
oferta escolhida e nos avulsos, selo Sem estoque / Estoque baixo nas filiais do segmento e o aviso
"{produto} está sem estoque em {n} das filiais escolhidas."; em Produtos avulsos, o filtro **Com
estoque** (disponível > 0 em alguma filial do segmento). O seletor de Produtos avulsos
(`ProductsPicker` + `useProductsPickerData`) pede o catálogo e os escolhidos a `GET /products`
com as filiais do segmento (`estoqueFiliais`, `todas` quando o segmento é Todas as filiais) e `ids` dos
escolhidos; cada produto vem com `estoqueCampanha { disponivel, aviso }` e "Com estoque" (`comEstoque=sim`)
é aplicado **no servidor, sobre o catálogo inteiro** (sem o limite de 200 ids do `/stock/lookup`, que o
seletor não usa mais). Falha ao ler o estoque não derruba a lista (`estoqueCampanha.erro`): o seletor
mostra "Não foi possível carregar o estoque." com "Tentar de novo" e esconde "Com estoque". Na etapa Confirmar (também a de
uma campanha salva ou em somente leitura) e na revisão da aprovação — **uma vez só**: o painel acima das
etapas (`CampaignDetailPanels`) não a repete —, o bloco **Cobertura do estoque** (`CampaignStockCoverage`) mostra por produto o
disponível somado nas filiais da campanha, o aviso de meta de conversão, a **Demanda prevista** e a
cobertura (Cobre / Cobre parcialmente ({n}%) / Não cobre / Sem histórico para prever) pelo histórico de
compras (`modules/purchase-history.md`). Nunca bloqueia o envio. Ver `stock.md`.

## Público e régua de exclusão (`utils/audience.ts`)

Segmento = filiais (`"todas"` inclui filiais futuras, ou lista de ids) + filtros (cidades, UF,
**etapa do funil** (as colunas do quadro da empresa, pela chave; o serviço recusa chave inexistente e
`opt_out`), interesse mínimo, participou de campanha anterior, **situação de compra**,
**frequência média de compra**, **compra de produtos**, e — **período de compra**, **faturamento dos
últimos 12 meses**, **vendedor responsável/Bolsão** e **dados do cliente** — categoria e demais campos de
lista, ZC-87) + **lista importada** opcional + **tirados à mão**
(`segmento.excluidos`). Cada cliente é contado **só no primeiro motivo** de exclusão, nesta ordem: fora das
filiais → fora da lista importada → fora dos filtros → sem WhatsApp válido → opt-out → **tirados à mão**.
Contatos = contatos com WhatsApp válido dos clientes incluídos.

- **Dados do cliente** (`filtros.camposCliente: [{ chave, valores }]`, ZC-87): filtra pelos **campos personalizados
  de cliente do tipo Lista ou Lista múltipla** (ex.: Categoria, Porte), sem exportar a lista de clientes. Campos
  diferentes se somam (**E**) entre si e com os demais filtros (inclusive a Etapa do funil); dentro de um campo vale
  **qualquer** opção marcada (**OU**; em lista múltipla, basta o cliente ter uma). Até 10 campos e 100 opções por
  campo, sem campo repetido.
  - **Campos oferecidos** (`GET /api/{slug}/campaigns/client-fields`, `campaigns.edit`, `campaigns.view` ou
    `settings.audiences.edit`, `listSegmentClientFields`): os ativos de lista com **"Filtro na lista"** ligado
    (`usos.filtro`, a mesma regra da lista de clientes) e **sem permissão própria** (`permissao`, ex.: crédito),
    `{ chave, rotulo, tipo, opcoes }`.
  - **Gravar** (campanha, alteração em andamento e público pronto; `normalizeSegmentClientFields`): o campo
    precisa existir na empresa, ser de lista e não ter `permissao`; cada opção precisa existir no campo (sem
    acento/caixa vale e é gravada na grafia da definição). **Filtro novo** exige o critério do catálogo (campo ativo
    com `usos.filtro` ligado; campo legado sem a marca conta como desligado, como no catálogo); campo **arquivado ou desmarcado** só vale com as opções que já estavam gravadas num
    segmento da empresa (campanha ou público pronto, lido pelo servidor) — o rascunho antigo continua salvando e
    calculando, mas o payload não abre filtro novo pelo campo. Fora disso → 422 `SEGMENT_FIELD_INVALID` com a
    mensagem em pt-BR.
  - **Segmento recebido** (`withValidClientFields`): a prévia (`audience-preview`), a lista "Clientes do público"
    (`audience-clients`), a demanda prevista (`stock-demand`), criar e editar passam o segmento do payload pela mesma
    validação **antes** de consultar clientes (campo texto, com permissão própria ou inexistente → 422) e calculam
    com a grafia gravada — a estimativa de criar/editar usa os mesmos valores que vão para o banco. Segmentos relidos
    do banco (aprovação, públicos prontos gravados) não passam de novo: já foram validados ao gravar.
  - **Tempo real**: cliente editado (`client-updated`, publicado quando muda um campo personalizado), cadastrado com
    campo personalizado (`client-updated` no cadastro), importado (atualizações ou clientes novos com campo) ou
    sincronizado pela fonte (`clients-synced`) recalcula só as consultas do público que filtram por campos do cliente
    (prévia, lista, demanda e cartões de públicos prontos com o filtro — `audienceQueryUsesClientFields` em
    `useCampaignsRealtime`); segmento sem o filtro não recalcula.
  - **Limite na tela**: com 10 campos escolhidos, os escolhidos seguem editáveis e os demais mostram "Todas — limite de
    10 campos atingido", com o aviso "Até 10 campos do cliente por público. Tire as opções de um campo para escolher
    outro." (campanha e público pronto).
  - **Cálculo** (`evaluatePrepared` → `clientFieldMatches`): `prepareAudience` não lê `campos`; só com o filtro, **uma
    leitura por campo** traz o valor do campo dos clientes da **base do escopo** (`audienceBaseFilter`: empresa, filiais e
    carteira) que o têm preenchido (`campos.{chave} $exists`, só esse caminho no `select`; `loadClientFieldValues`; os
    campos são lidos um de cada vez e os valores brutos são descartados assim que a correspondência é calculada — só
    os conjuntos de ids ficam. Nos cartões de públicos prontos, `withClientFieldMatches` agrupa os critérios de todos
    os cartões por campo, lê cada campo uma vez e guarda em `PreparedAudience.clientFieldSets` só os ids por critério), e a correspondência é decidida sobre esses mesmos registros pela **mesma regra das
    opções da definição** (`normalizeText`: sem acento e sem caixa, nada além — "Straße" e "Strasse" seguem distintas;
    em lista múltipla, basta um item). Assim a opção que mudou só de grafia na definição (sem regravar clientes nem
    segmentos) acha os mesmos clientes na prévia, na lista e na aprovação, inclusive o cliente salvo com a grafia nova
    durante o cálculo (não há inventário de grafias lido antes). Marca `AudienceClient.camposCliente`
    e `failingFilters` acusa `camposCliente:{chave}`. Filtro gravado de campo arquivado, desmarcado ou que ganhou
    permissão **continua valendo** (o valor segue gravado no cliente). A aprovação congela o público com o filtro.
  - **Painel e resumo**: cada campo é uma linha de "Filtros aplicados" com o nome do campo, as opções ("Varejo,
    Atacado"; mais de 3 → "N opções"), quanto tira e o X (tira só aquele campo); sem o nome, "Campo do cliente". O
    resumo do grupo e do segmento diz "Categoria: Varejo, Atacado" e o `CampaignSummary` mostra uma linha por campo
    com as opções em chips. Textos em `utils/client-field-filter.ts` + `segment-filters.ts`.

- **Base do público com a carteira** (decisão D3): além do escopo `filial` de campanhas, a base
  aplica a carteira de `clients.view` (`audienceScope` → `clientScopeFilter`): perfil com carteira
  restrita (Vendedor) só vê os próprios clientes e, com "Ver o Bolsão", os sem vendedor — no público, nas
  contagens, nos públicos prontos e na lista "Clientes do público". Sem `clients.view`, só a filial. A prévia
  devolve `carteiraRestrita` e o grupo "Carteira e vendedor" some para essa pessoa.
  - **Escopo de quem submete**: submeter grava na campanha o escopo do público de quem submeteu
    (`escopoPublico { filiais, vendedores }`, `null` = sem restrição; `null` em `vendedores` = Bolsão), e a
    aprovação congela o público (`freezeRecipients`) com esse escopo, não com o de quem aprova. Assim o
    público que o Vendedor montou (só a carteira dele) não cresce quando o Gerente aprova. Campanha
    submetida antes disso (sem `escopoPublico`) usa o escopo de quem aprova.
- **Motor em duas fases** (`services/audience-service.ts`): `prepareAudience` carrega a base uma vez
  (clientes com `vendedorId`, `importancia.faturamento12m` e `ultimaCompraEm`, contatos, leads, campanhas,
  Classificador, histórico) e `evaluatePrepared` avalia um segmento sobre ela (regras de compra, "Comprou
  entre", "Comprou o produto"); `computeAudience` = as duas. Os públicos prontos usam a mesma base para todos.

- **Situação de compra** (`filtros.situacaoCompra`, várias): Ativos, Em risco (só quando alguma regra tem a
  faixa — `faixaEmRisco` na prévia), Inativos e Sem compra registrada, pela **mesma regra do cadastro de
  clientes** (`clientPurchaseStatus`, prazos da filial ou da empresa — `modules/clients.md`).
- **Frequência média de compra** (`filtros.frequencia`): período de análise 12 ou 24 meses
  (`frequenciaCompra12mDias`/`24mDias` do cliente) e as faixas até 30 · 31–60 · 61–90 · 91–180 · acima de
  180 dias · sem histórico suficiente (sem frequência) — `frequencyBand`.
- **Compra de produtos** (`filtros.compraProdutos`, até 5 regras, **todas valem — E**): cada regra
  é **Comprou** ou **Não comprou**; os produtos (até 50, vale **qualquer um**) ou o atalho **"Produtos da
  campanha"** (`{ atalho: "campanha" }`, **dinâmico**: resolvido a cada cálculo com os avulsos ativos ou os
  itens da oferta atual — `campaignProductIds`; campanha sem produtos = nenhum produto: "Comprou" exclui
  todos e "Não comprou" inclui todos); o período **3, 6, 12 ou 24 meses** (`OptionTabs`); e, só em Comprou,
  a **quantidade mínima** opcional, que **algum produto** precisa atingir **sozinho** no período. Contam só
  as compras das **filiais do segmento** (já com o escopo de filial do usuário; escopo vazio = nenhuma).
  "Não comprou" **inclui** quem não tem histórico. Regras puras em
  `purchase-history/utils/purchase-rules.ts`; o serviço (`audience-service.ts`) resolve as regras, lê o
  histórico uma vez por período (`purchaseTotals`) e põe as compras em `AudienceClient.compras`; a régua
  as conta em "Fora dos filtros". **Histórico indisponível** (fonte "Não usar" ou ainda sem dados): o editor
  fica desabilitado com o motivo (regras gravadas podem ser removidas) e o servidor **ignora** as regras
  (`regrasCompraIgnoradas`), com o aviso "Filtro de compra de produtos ignorado: …" no painel do público —
  nunca esvazia nem infla o público sem explicar. O resumo do segmento descreve cada regra
  (`purchaseRuleSummary`: "Comprou 2 produtos em 6 meses (mín. 10 de algum)", "Não comprou os produtos da
  campanha em 12 meses"). Editor: `components/wizard/purchase/` (`ProductPurchaseRules`,
  `ProductPurchaseRuleRow`, `RuleProductsField`), regras entrando e saindo com Framer Motion.
- **Lista importada** (`segmento.lista`, até 5.000): padrão da importação por planilha — modelo
  (`GET .../audience-list/template`, coluna CNPJ/CPF), upload, prévia (`POST .../audience-list/validate`,
  `campaigns.edit`) com cada linha classificada (encontrado, não encontrado, fora da sua carteira/filial,
  repetido, CNPJ/CPF inválido) e confirmação levando só os encontrados para o segmento; a lista é gravada
  (e auditada) com a campanha. Com lista, o público fica **restrito** a ela (e ainda passa nas filiais e
  filtros). O resumo mostra "Lista importada: N clientes". A lista pode vir pronta da tela de Clientes
  ("Exportar › Lista para campanha", `clients.md`), com o mesmo cabeçalho (`AUDIENCE_LIST_HEADERS`).
`POST /{slug}/campaigns/audience-preview` calcula o público em tempo real (a UI chama com debounce
de 400 ms enquanto o segmento é editado). O corpo é o segmento com `campanha` opcional
(`audiencePreviewSchema`; `CampaignProductsInput` = `{ modo, offerId, productIds }`, sempre enviado pela
UI: base dos indicados do Classificador e do atalho "Produtos da campanha") e a resposta traz `classificador`,
`historicoCompras { disponivel, configurada, motivo }` e `regrasCompraIgnoradas`. A Demanda prevista
(`POST .../stock-demand`) usa o mesmo corpo. Gravar a campanha
recalcula o público também quando muda a oferta ou os produtos e o segmento usa o atalho. Histórico
gravado (`purchase-history-updated`) ou fonte trocada refaz a prévia (`useCampaignsRealtime`).

### Filtros novos e contagens

Módulos puros: `utils/audience.ts` (`failingFilters`, `evaluateAudience`), `utils/purchase-period.ts` e
`utils/segment-filters.ts` (filtros preenchidos, grupos, resumos, remoção pelo X, aviso de combinação).

- **Período de compra** (`filtros.periodoCompra { modo, de, ate, atalho }`): abas Qualquer data · Comprou
  entre · Sem compra desde · Última compra entre. Atalhos preenchem as datas (Últimos 30/90 dias, 6/12 meses,
  Mesmo mês do ano passado — o mês corrente inteiro, um ano antes; "Há mais de 30/60/90/180/365 dias"); na
  campanha as datas ficam gravadas (o atalho é só rótulo). Validação no schema (`purchasePeriodIssues`): De ≤
  Até, Até ≤ hoje. O calendário vai até 24 meses atrás (alcance do histórico), mas uma data gravada que
  envelheceu continua válida: o rascunho salvo perto do limite não trava ao ser salvo de novo.
  - **Comprou entre**: ao menos uma compra no intervalo, pelo histórico de compras **mensal** — as datas
    contam os **meses inteiros** que tocam (decisão D1; a frase mostra o intervalo efetivo, ex.: "Conta as
    compras de out/2025 a jan/2026 (o histórico é mensal)"), nas filiais do segmento
    (`clientsWhoPurchasedBetween`). Sem histórico disponível, a aba fica desabilitada com o motivo e um
    filtro gravado é ignorado com aviso no painel (`periodoCompraIgnorado`).
  - **Última compra entre** / **Sem compra desde**: pela última compra do cliente (`Client.ultimaCompraEm`,
    dia de Brasília), funcionam sempre; quem nunca comprou fica de fora.
- **Faturamento dos últimos 12 meses** (`filtros.faturamento12m { de, ate }`): base
  `Client.importancia.faturamento12m` da Importância do cliente (decisão D2: total do cliente, sem recorte
  por filial, atualizado pelo cálculo diário). Um dos campos basta; De ≤ Até; atalhos Acima de R$ 10/50/100
  mil. Cliente sem faturamento (zero ou não calculado) nunca entra. Sem nenhum cliente com faturamento na
  empresa (`revenueStatus`), o filtro fica desabilitado com o motivo.
- **Categoria na Compra de produtos**: a regra escolhe Produtos da campanha · Produtos · **Categorias**
  (`produtos: { categorias }`, até 20, de `Product.categoria`; `GET .../campaigns/product-categories`). Vale
  qualquer produto da categoria; em Comprou, a quantidade mínima é a **soma** da categoria (`soma: true` na
  regra resolvida). Resumo: "Comprou Pneus de carga em 6 meses (mín. 10 na categoria)".
- **Carteira e vendedor** (`filtros.carteira { vendedores, incluirBolsao }`): nenhum vendedor marcado =
  todos; "Incluir clientes sem vendedor (Bolsão)" marcado por padrão; desmarcado, os sem vendedor saem.
- **Cidades**: só cidades que existem na base (`ChipInput strict`, sugestões com a quantidade de clientes);
  texto livre não vira chip.
- **Aviso de combinação sem efeito**: "Sem compra registrada" com período, faturamento ou regra Comprou →
  "Clientes sem compra registrada não entram em filtros de período, faturamento ou produto comprado…" com o
  link "Tirar “Sem compra registrada”" (`noPurchaseConflict`).
- **Contagens da prévia** (`evaluateAudience`, sem consulta extra): `porFiltro` (quantos clientes cada filtro
  preenchido tira = público sem ele − público com todos; cada regra de compra é um filtro,
  `compraProdutos:N`), `porSituacao` (público por situação), `situacaoOpcoes` (quantos cada opção da
  situação traria com os demais filtros), `porVendedor` (idem por vendedor; `null` = Bolsão). A prévia traz
  também `prazosSituacao` (ex.: "ativo até 6 meses, inativo depois de 12 meses"), `faturamento` e
  `carteiraRestrita`.
- **Tirados à mão** (`segmento.excluidos`, até 5.000): ficam gravados na campanha (auditoria com quem saiu e
  quem voltou), **continuam fora** quando ela volta para rascunho e ao aprovar (`freezeRecipients` usa o
  mesmo segmento). Cliente tirado que deixa de atender aos filtros só não aparece na lista; se voltar a
  atender, volta tirado. Motivo próprio na régua ("Tirados à mão", `exclusoes.tiradosMao`) e linha "Tirados à
  mão: N clientes" no resumo (Confirmar e revisão).
- **Clientes do público** (`POST /api/{slug}/campaigns/audience-clients`, `campaigns.edit` ou
  `campaigns.view`; corpo = o da prévia): quem está no público mais os tirados que ainda atendem aos
  filtros (`elegiveis`), com nome, cidade/UF, situação, última compra, faturamento de 12 meses e vendedor;
  ordem por faturamento (maior primeiro). Vem **inteira numa chamada** (calcular o público é o caro): a busca
  por cliente, cidade ou vendedor (`filterAudienceRows`) e a rolagem virtualizada são na tela, sem novo
  pedido; a gaveta mostra "Carregando os N clientes do público…" e "Atualizando…", e passar o mouse ou o
  foco em "Ver os N clientes" já começa a carregar.
- **Cotação não fechada** (`filtros.cotacaoNaoFechada`; regra em `unclosed-quotes.md`): grupo próprio
  na etapa Segmento (ícone de documento, entre Compra e Carteira), com o botão "Só quem recebeu cotação e não
  fechou" e os recortes (período, situação, motivo, produto e valor). Ligado sem preencher nada traz todo
  cliente com cotação não fechada, em qualquer data. Soma-se aos demais filtros (E), entra na régua
  (`porFiltro.cotacaoNaoFechada`) e o painel mostra a linha "Cotação não fechada" com o X. Sem WhatsApp válido e
  opt-out continuam fora. O serviço marca `AudienceClient.cotacaoNaoFechada` (`evaluatePrepared`); as cotações
  são lidas **uma vez** por base preparada (`PreparedAudience.unclosedQuotes`), então os públicos prontos não
  repetem a leitura. O período por atalho ("Últimos 90 dias") fica **relativo** na campanha gravada e é
  calculado a cada cálculo do público (prévia, contagem e congelamento na aprovação). Sem histórico de compras,
  a prévia traz `cotacaoCompraIgnorada` e o painel avisa. Resumo (Confirmar, aprovação e detalhe, `SummarySegment`
  e `segmentSummary`), ex.: "Cotação não fechada: perdidas por Preço acima do esperado, últimos 90 dias, acima de
  R$ 10.000,00". **A mensagem da campanha não muda** (não cita o produto cotado).
- **Públicos prontos**: ver `audience-presets.md`. `segmento.publicoPronto { id, nome }` é só o rótulo do
  selo; mexer em qualquer filtro o limpa.

### Filtros de compra: "Compra de produtos" × "Comprou o produto"

Dois filtros de compra por produto convivem no segmento (decisão do merge do Agente Classificador com o
histórico de compras):

| Filtro | Campo | Base | Vale para |
|---|---|---|---|
| **Compra de produtos** | `filtros.compraProdutos` | `purchase_history` (planilha ou API, `purchase-history.md`) | empresas com o histórico configurado |
| **Comprou o produto** (Classificador) | `filtros.produtosComprados` | `client_purchases` origem CRM | empresas sem histórico configurado (ou com o filtro já gravado) |

- **Tela — um por vez** (`utils/purchase-filter-mode.ts`, `purchaseFilterKinds`): com o histórico
  **configurado** (fonte ≠ "Não usar", mesmo ainda sem dados — `historicoCompras.configurada`) aparece só
  "Compra de produtos"; sem histórico, "Comprou o produto". Filtro **já gravado** continua visível para editar ou remover, mesmo que a empresa
  mude a fonte depois (os dois aparecem).
- **Servidor — os dois valem quando gravados (E)**: "Comprou o produto" lê as compras guardadas nos
  últimos N meses; as regras de "Compra de produtos" são ignoradas sem histórico disponível
  (`regrasCompraIgnoradas`). Nenhuma migração de dados: campanhas antigas continuam iguais.

**Destinatários congelados na aprovação**: ao aprovar, o público é recalculado e gravado em
`CampaignRecipient` (um por contato) com o responsável; alterações posteriores na base não mudam a
campanha agendada.

## Plano de envio (`utils/schedule-plan.ts`)

Janela diária (padrão 08:30–17:30) **recortada ao horário comercial** 08:00–18:00, sem fins de
semana, velocidade 2–20 mensagens/min (padrão 8). Cada dia é limitado pela capacidade da janela ou
pelo **limite de 24 h do número de envio na Meta** — o plano indica qual prevalece por dia e no
geral e calcula a previsão de término. Motor puro (`buildSchedulePlan`, `limiteDiario` obrigatório;
`null` = sem limite, só a janela limita): a UI calcula no cliente (`useSchedulePreview` via
`usePlanWithChannelLimit`), inclusive para campanhas não salvas; `POST .../schedule-preview`, a
lista e o detalhe usam o mesmo motor com o limite lido no servidor.

### Limite de 24 h do número (`services/channel-limit-service.ts`)

- `getChannelLimit(ctx, numberId)`: lê o limite do **número de envio da campanha** (ZC-37; sem número informado, o
  único ativo) na Meta a cada consulta
  (`whatsapp_business_manager_messaging_limit` do número → `messaging_limit_tier` legado → limite da
  WABA) e guarda a leitura no cadastro do número; se a Meta não responder vale a última leitura. Sem
  número → 409 `WHATSAPP_NOT_CONFIGURED`; sem nenhuma leitura → 502 `CHANNEL_LIMIT_UNAVAILABLE`.
  **Sem valor de reserva**: o processo trava — plano substituído por erro com "Tentar novamente" (Agenda e resumo),
  pendência no assistente (leva à Agenda; "Submeter" desabilitado) e **submeter** volta 409 sem mudar
  o status. Salvar rascunho segue funcionando. Na lista/detalhe, sem o limite o término previsto fica
  vazio e `plano: null` (a leitura não quebra).
- `GET /api/{slug}/campaigns/channel-limit[?numero=]` (`campaigns.view`): `{ registrationId, numero, tier,
  limite, fonte }` (`registrationId` = id do cadastro do número). `schedule-preview` aceita `?numero=` (sem ele, o da
  campanha gravada). Lista e detalhe leem um limite por número. No cliente, `useChannelLimit(numberId)` só consulta
  com número escolhido e é refeito por `whatsapp-number-updated`.
- `utils/messaging-tier.ts` (`readMessagingLimit`, `messagingTierLimit`, `messagingLimitLabel`): `TIER_<n>`/`TIER_<n>K` → número; `TIER_UNLIMITED` →
  `null`. "Canal aceita" no plano mostra o limite com "destinatários por 24 h" (ou "Sem limite").

## Alocação e custo

- Alocação: **por filial** (padrão; resposta vai ao vendedor do cliente), **manual** (rodízio
  entre os vendedores escolhidos — ao menos um) ou **Agente Atendente** (ZC-90). O responsável congelado no
  destinatário vira o dono do lead criado pelo envio e recebe a conversa, em qualquer situação de compra.
- **Agente Atendente** (`alocacao.modo = "agente"`, ZC-90): as respostas são atendidas primeiro pelo agente, que passa
  ao vendedor pela regra da carteira (vendedor elegível ou Bolsão; não há vendedor escolhido na campanha). Os
  destinatários congelam **sem responsável** (`freezeRecipients`; a alteração aprovada também zera os pendentes), o
  lead nasce sem responsável e a conversa fica com o agente esperando o cliente (`conversations.md`, "Bolsão";
  `sales-agent.md`, "Quando o agente atende"). Sem reserva: "Tempo de reserva da conversa" fica oculto, não é validado
  nem aparece no resumo (o schema aceita qualquer valor nesse modo — ausente, nulo ou fracionário — e o servidor mantém o
  tempo guardado). Na passagem do agente (ou quando a resposta cai na regra da carteira), o lead da campanha vai a quem
  recebeu a conversa. **Disponibilidade**: só com o agente ligado e a IA
  disponível (`salesAgentAvailableFor`). Escolher o modo (criar, editar, enviar ou aprovar a alteração que passa a
  ele), submeter e aprovar recusam sem o agente: 422 `SALES_AGENT_UNAVAILABLE` ("O Agente Atendente não está
  disponível nesta empresa: ligue o agente (com o serviço de IA disponível) ou escolha outra forma de alocação.").
  Campanha já nesse modo continua editando outros campos; em disparo, o agente indisponível cai na regra da
  carteira. A tela lê `GET /api/{slug}/campaigns/allocation-options` (`campaigns.view`,
  `{ agente: { disponivel, motivo } }`; ferramenta `campanhas_alocacao_opcoes`), refeita quando a configuração do
  agente muda (`sales-agent-settings-updated`): sem o agente a opção não aparece; na campanha já gravada nesse modo
  ela fica desabilitada com o aviso do motivo. Enquanto carrega, um skeleton ocupa o lugar do seletor. No "O que
  mudou", a linha mostra "Agente Atendente" e a reserva "Não se aplica (Agente Atendente)"; campanhas antigas sem o
  modo seguem "Por filial".
- **Tempo de reserva da conversa** (`alocacao.reservaHoras`): inteiro de 1 a 72, padrão 24 ("Informe
  entre 1 e 72 horas."); campanhas gravadas antes do campo usam 24 (`campaignReservationHours`). É o tempo que a
  vendedora tem, a partir da primeira resposta do cliente, para responder antes de a conversa ir ao Bolsão
  (`conversations.md`, "Reserva da conversa da campanha"). Fica fixo a partir da aprovação, como o resto.
- **Sem custo estimado**: a Meta não fornece tabela de preços e o CRM não guarda valor digitado
  (o campo "Custo estimado por mensagem" da empresa foi removido; migração
  `remove-company-message-cost`). O custo **real** vem da Meta: seção "Custo real" abaixo.

## Custo real (Meta, ZC-37 — cópia da origem com a Graph API)

- **Cobrança por destinatário**: o webhook de status grava `CampaignRecipient.cobranca = { categoria, cobravel }`
  com o primeiro `pricing` recebido. Entram no rateio os destinatários `entregue`/`lida` com `cobravel`; os
  anteriores à mudança (sem `cobranca`) contam na categoria do template da campanha (aproximação: mensagens gratuitas
  podem divergir da Meta).
- **Relatório**: `pricing_analytics` da WABA do número de envio (`whatsapp/meta/pricing-analytics.ts`), diário, do
  dia do primeiro envio ao fim do dia da conclusão (ou de hoje), dia em Brasília.
- **Rateio** (`utils/cost-share.ts`, igual à origem): por categoria, `entregues da campanha ÷ volume do número`
  (máx. 100%) × custo do número.
- `getCampaignCost` (`services/campaign-cost-service.ts`) → `CampaignCostDto` (`disponivel`, `motivo`, `custo`,
  `moeda`, `porCategoria`, `parcial` — em andamento ou concluída há menos de 24 h —, `compartilhado` — o mesmo
  Phone ID em outra empresa —, `periodo`, `avisos`). Sem cache. Motivos: "O custo aparece depois dos primeiros
  envios.", "O número de envio da campanha foi removido: a Meta não pode ser consultada.", número sem número de
  exibição lido, e o limite de 12 meses da Meta. Falha da Graph → 502 `COST_REPORT_UNAVAILABLE` "Não foi possível
  obter o custo real na Meta.".
- `GET /api/{slug}/campaigns/{id}/cost` (`dashboard.campaigns.costs` + escopo de leitura da campanha; fora dele ou slug
  sem acesso → 404). Ferramenta MCP `campanhas_custo_real`.
- Tela: `CampaignCostCard` (cópia literal da origem: "Custo real (Meta)", "Atualizar", `AnimatedNumber`, linhas
  "{categoria} · {entregues} de {volume} cobradas no número", "Parcial: a Meta consolida os valores em algumas
  horas.", erro com "Tentar novamente") ao lado da mensagem no painel do disparo, só com `dashboard.campaigns.costs`.
  Dashboard: `dashboard.md`.
- Sem dados suficientes de cobrança, o custo fica indisponível, não zero. A desativação do número interrompe novas reservas, mas preserva o resultado dos envios já em curso. Antes de falhar uma reserva vencida, o motor consulta a tentativa persistida: se houver aceite, registra o destinatário como enviado com o identificador original, sem reenviar à Meta. Se o status da Meta chegar antes desse vínculo, o webhook recupera o destinatário pela tentativa aceita (empresa, Phone ID e identificador da Meta) e aplica a entrega e a cobrança normalmente. Nos dois casos, o envio recuperado também registra a mensagem na conversa do número da campanha e o lead de origem `campanha` (`completeAcceptedRecipient`), uma única vez. No caminho do webhook, o mesmo evento é aplicado à mensagem recém-registrada: ela acompanha o destinatário (entregue, lida ou falha, com o erro e o evento `falha_envio` na conversa).
- Pendência: o valor real só se confirma numa WABA de verdade (não havia conta de teste nesta entrega). Conferir também o número indisponível no seletor bloqueado em 360, 390 e ≥1024 px.

## Disparo (motor do CRM — `features/campaigns/dispatch`)

Substitui o orquestrador externo. **Relógio**: `setInterval` de 5 s no `instrumentation.ts`
(Docker, `dispatch/clock.ts`, sem sobreposição) e Vercel Cron `* * * * *` em
`GET /api/routines/campaign-dispatch-tick` (Bearer do cron, orçamento de 50 s). Mesmo motor
(`runCampaignDispatchTick`) nos dois modos; não é rotina de Administração › Integrações › Crons.

Cada ciclo pega até 20 campanhas Agendadas/Em envio com início vencido e, por campanha, com **lease**
no Mongo (`disparo.lease`, 2 min; solto só pelo dono):

1. **Número de envio da campanha** (ZC-37) removido → pendentes falham `WHATSAPP_NOT_CONFIGURED` ("O número de
   envio da campanha foi removido."); desativado → `WHATSAPP_NUMBER_INACTIVE` ("O número de envio da campanha foi
   desativado."); a campanha conclui com `disparo.motivoConclusao`. Remover ou desativar o número faz o mesmo na hora
   (`failPendingCampaignsOfNumber`, `dispatch/number-removed.ts`), só nas campanhas daquele número. O motor usa a
   cota, o tier e a qualidade do número da campanha e a conversa do contato **nesse número**.
2. Agendada → **Em envio** (`iniciadoEm`). Sem pendentes → **Concluída**. Na primeira entrada em disparo, a campanha
   consome do plano da empresa 1 de "Campanhas por mês" e o público inteiro de "Destinatários de campanhas por mês"
   (`dispatch/plan-quota.ts`, ZC-12, `modules/company-plan.md`); sem saldo → **pausa automática `PLAN_LIMIT`** ("Limite
   do plano atingido…", decisão do dono) e nada é enviado. Aprovar confere o saldo (público que não cabe → 409
   `PLAN_LIMIT_REACHED` e o público congelado é descartado); "Disparar agora" consome; "Retomar" de uma campanha que
   ainda não disparou só confere; retomar a que já disparou não conta de novo.
3. Fora da **janela** (dias úteis, janela recortada a 08:00–18:00, Brasília — `nextSendSlot`) espera.
4. Template deixou de estar aprovado → pausa `TEMPLATE_DISABLED`.
5. **Cota de 24 h** da WABA: limite do tier (`limiteTier` do número) menos os destinatários distintos
   de template enviados nas últimas 24 h na WABA (`whatsapp_send_attempts`); esgotada → limitação
   `MESSAGING_LIMIT_REACHED`. Qualidade amarela/vermelha → aviso `QUALITY_YELLOW`.
6. **Ritmo**: intervalo `60 s / porMinuto` com cursor que só avança (`disparo.cursorEnvio`); recupera
   no máximo 1 minuto de atraso.
7. `envio` do destinatário é sempre um objeto (`dispatch/send-state.ts`; destinatários antigos com
   `envio: null` são preenchidos pela migração `campaign-recipient-send-state` e no início de cada ciclo —
   o Mongo recusa `$set` em `envio.*` dentro de `null`). Cada destinatário é **reservado** por 5 min (`envio.reservadoAte`) e enviado por `sendOutbound` com a
   chave `campaign:{campanha}:{destinatário}:{envio.seq}` — queda no meio reusa a chave e a
   idempotência impede envio duplo. Enviado → `enviado` com `providerMessageId`, mensagem de template
   na conversa do contato (regra da carteira e reserva da campanha; no modo "Agente Atendente", a conversa fica com o
   agente esperando o cliente, sem responsável nem reserva — agente indisponível no envio cai na regra da carteira sem
   candidato) e lead em Prospecção (sem responsável no modo "Agente Atendente") (`dispatch/recipient-sent.ts`).
8. **Recusa** (`dispatch/failure-policy.ts`): conta restrita, pagamento, credencial (190) ou template
   pausado/desativado/inexistente (132015/132016/132001) → **pausa automática** com o motivo e o texto
   da Meta, sem gastar tentativa (`envio.seq` avança); vazão do número (130429, 80007, 131048…) ou Meta
   fora sem nenhum envio bom no ciclo → **limitação**, para no ciclo sem gastar tentativa; falha
   repetível do destinatário → nova tentativa com espera exponencial (1, 2, 4… até 30 min) até 5
   tentativas; o resto (inclusive o resultado incerto `SEND_OUTCOME_UNKNOWN`) → `falha` com o motivo.
9. **Limite de gasto com WhatsApp (ZC-45)**: envio recusado pela guarda de `sendOutbound` com `WHATSAPP_SPEND_LIMIT`
   (limite da empresa ou do número em "Pausar campanhas", "Bloquear templates" ou "Bloquear todos os envios") → pausa
   automática `LIMITE_GASTO`; `PLAN_LIMIT_REACHED` (limite de gasto do plano) → pausa `PLAN_LIMIT_GASTO`. Retomada
   manual. "Aprovar", "Disparar agora" e "Retomar" conferem antes (`assertSpendAllows`) e respondem 409 (no plano,
   `PLAN_LIMIT_REACHED` com o diálogo do plano). O registro de custo de cada envio leva `origem: "campanha"` e a
   categoria do template da campanha (`whatsapp.md`, "Custos do WhatsApp"); `CampaignRecipient.cobranca` passa a guardar
   também o `tipo` da Meta.

Entrega/leitura/falha depois do envio chegam pelo webhook (`whatsapp.md`, "Status"). Progresso
(`progressByCampaign`) é contado nos destinatários (total, pendentes, enviando, enviados, entregues,
lidas, respostas, falhas, falhas após o envio, cancelados, excluídos). `toDispatchDto`: `publicada`,
`estado` (scheduled/running/paused/completed/aborted), `progresso`, `pausa` (texto + automática),
`limitacao`, `aviso`, datas, `cancelados`, `motivoConclusao`, `leads`.

Telas: painel "Disparo pelo WhatsApp" no detalhe (`CampaignDispatchPanel`: datas, ritmo, avisos,
métricas, mensagem, "Atualizar", "Ver clientes", "Ver envios"), resumo no card
(`CampaignDispatchSummary`), controles `DispatchActions` (resposta otimista com reversão; abortar
exige digitar "ABORTAR") e a página **Envios** `/[slug]/campanhas/{id}/envios` (`CampaignSendsView` +
`GET /api/{slug}/campaigns/{id}/recipients?cursor=&estados=`, `campaigns.view`, 100 por página,
estados pending/sending/sent/failed/cancelled/excluded, primeira resposta do contato).

### Opt-out durante o disparo (`services/dispatch-opt-out.ts`)

`removeClientFromActiveCampaigns`: o cliente em opt-out sai das campanhas em andamento (Agendada, Em
envio, Pausada) em que ainda está pendente — o destinatário vira `excluido` (`motivoExclusao:
"opt_out"`). Falha só é registrada no log: nunca derruba o opt-out.

## UI

- `/[slug]/campanhas` (`components/list/`): grade de cards (`gap-4`, 1/2/3 colunas) com skeleton no
  formato do card (`CampaignCardSkeleton`). **Card** (`CampaignCard`, hover no padrão dos cards do
  Smart Desk): o card inteiro é um link para o detalhe (as ações ficam por cima e não o acionam);
  hover sobe 2 px com sombra, borda e faixa lateral na cor primária da empresa, título na cor
  primária; sem nada disso com movimento reduzido. Conteúdo:
  - cabeçalho: código (mono), selo de status (`CampaignStatusPill`: ponto colorido, pulsando em
    disparo, troca animada, modo escuro), nome (2 linhas) e objetivo;
  - metadados em linhas com ícone, sem caixas (`CampaignCardMeta`): oferta (aviso se não ativa),
    público (animado) e período início → término (pelo plano de envio);
  - rodapé (`CampaignCardFooter`): contexto à esquerda ("Alteração aguardando aprovação de…",
    "Aguardando aprovação de outra pessoa" ou "Criada em…"); à direita ações em **ícone com dica**
    (`IconAction` de `src/components/crm/icon-action.tsx`: Editar/Ver campanha, Retirar da aprovação)
    e **uma só ação com texto**, a principal do status (Submeter, Revisar, Revisar alteração, Iniciar
    agora, Retomar — `DispatchActions` em modo card; abortar fica em "Mais ações"); com disparo, o
    contexto mostra "Atualizado há…" e o card traz o resumo do disparo (`CampaignDispatchSummary`).
- Lista de campanhas no padrão das
  listas: `CadastroHeader` ("Nova campanha" à direita) + `CampaignFilters` sobre `ListFilters`
  (Busca por nome sem diferenciar acento e por trecho do código a partir de 2 caracteres — "04",
  "0004" e "cmp-0004" encontram CMP-0004 —, Status em `CadastroMultiSelect`, Período de criação, contador e "Limpar
  filtros"), tudo na URL. Tempo real via `useCampaignsRealtime`.
- **Preço da oferta por UF na campanha** (`CampaignOfferPrices`,
  `useCampaignPriceUfs`, `utils/offer-price-ufs.ts`): a venda ainda não existe, então o preço é
  estimado pela filial de quem recebe — valem as UFs das filiais que estão **no segmento e na
  oferta** (`campaignPriceUfs`; "todas" de um lado = as filiais do outro; empresa sem filiais =
  Todas as UFs). Sem filial em comum → aviso âmbar "A oferta não vale para nenhuma filial do
  segmento" e os preços das UFs da oferta. Cada produto mostra a faixa (ou preço único) com o selo
  "Preço muda em dd/MM" e o detalhe em chips por UF ("Demais UFs" agrupadas), pelas mesmas funções da
  tela da oferta (`offers.md`, "Preço por UF"), na vigência da oferta. Na etapa Oferta, cada card
  mostra a faixa dos produtos e a oferta escolhida ganha o detalhe abaixo; no Confirmar, a linha
  "Produtos" usa o mesmo bloco. É só exibição: a mensagem do WhatsApp não leva preço.
- `/[slug]/campanhas/nova` (`?oferta={id}` pré-seleciona a oferta, vindo da tela de ofertas) e
  `/[slug]/campanhas/{id}` (`CampaignEditor`): assistente `components/wizard/` com Segmento
  (filiais por UF, filtros, público + régua ao lado), Oferta (ativas selecionáveis, pausadas
  travadas; preço por UF — abaixo), WhatsApp (template aprovado do número de envio e variáveis, abaixo), Agenda
  (início e janela, velocidade, plano dia a dia, responsáveis — abaixo) e Confirmar (resumo).
  react-hook-form + `campaignInputSchema`; sair de uma etapa valida os campos dela sem impedir o
  avanço; "Salvar rascunho" em qualquer
  etapa; troca de etapas com `AnimatePresence mode="wait"`. Sem edição possível → leitura com o
  motivo.
  - **Alterações não salvas** (nova campanha e edição de Rascunho/Agendada,
    `useCampaignLeaveGuard`): com o formulário diferente do salvo, sair da tela (seta de voltar, menu
    lateral, troca de empresa, voltar do navegador) abre o `UnsavedChangesDialog` com **Salvar
    rascunho e sair** (salva como Rascunho mesmo com etapas pendentes e segue para onde a pessoa
    pediu, sem abrir a campanha criada), **Descartar** e **Continuar editando**; fechar/recarregar a
    aba usa o aviso do navegador. Trocar de etapa não avisa. Sem nome válido quando o aviso abre, ele
    mostra o campo **Nome da campanha** (`CampaignLeaveNameField`, o mesmo campo `nome` do
    assistente) e só salva com ao menos 3 caracteres ("Informe ao menos 3 caracteres"). Erro em
    outro campo (período invertido, rateio manual sem vendedor, meta sem valor) fecha o aviso e leva à
    etapa com o erro. Campanha Agendada: antes de salvar abre o `ReturnToDraftDialog` de sempre;
    cancelar mantém a pessoa no assistente. Leitura (sem permissão/sem edição) não avisa.
  - Layout de página (não modal): `CampaignPageHeader` (voltar para `/{slug}/campanhas`, título
    "Nova campanha" ou `CMP-0001 · Nome` + status, subtítulo por status, ações de disparo à direita) → avisos
    → `WizardStepper` compartilhado (`src/components/wizard/`) → card da etapa ("Etapa N de 5",
    título e descrição de `WIZARD_STEPS`) com o `AudiencePanel` fixo ao lado (`lg:sticky`), em
    grade `gap-6` → rodapé `FormFooter` abaixo da grade, largura total, botões à direita
    ("Etapa anterior" · "Salvar rascunho" · "Próximo"/"Submeter para aprovação"). Sem barra flutuante.
  - Grade de todas as etapas: card da etapa 63% · `AudienceAside` 37% (`lg:sticky`; `AudiencePanel` +
    `AudienceClientsSheet`). O painel mostra: o selo junto ao título (público pronto aplicado,
    "Personalizado" ou "Toda a base"); contatos e clientes (números animados); o botão **"Ver os N
    clientes"**; o bloco **"Por situação"** (barra dividida e legenda Ativos/Em risco/Inativos/Sem compra);
    o bloco **"Filtros aplicados"** (uma linha por filtro com o valor, quanto tira — "−1.722" — e o X que
    limpa o filtro e recalcula; sem filtros: "Nenhum filtro: entra toda a base das filiais escolhidas.");
    e a **"Régua de exclusão"** recolhida (`audienceFunnel`: base → − fora das filiais → − fora dos filtros →
    − sem WhatsApp → − opt-out → − tirados à mão (só quando houver) → = público, barras animadas); erro com
    "Tentar novamente". Em somente leitura o painel usa o público gravado (sem contagens por filtro e sem X).
  - **Clientes do público** (gaveta lateral, `audience/AudienceClientsSheet`): "N clientes · M contatos com
    WhatsApp. Desmarque quem não deve receber.", busca, colunas marcação · Cliente (nome, cidade/UF) ·
    Situação · Última compra · Fat. 12 meses · Vendedor (ou "Sem vendedor"), rolagem infinita virtualizada
    acima de 50 linhas. Desmarcar risca a linha (tira do público; marca de novo devolve); rodapé "N tirados à
    mão" com "Desfazer". Quem só vê campanhas lê a lista sem marcar.
  - Etapa Segmento (`SegmentStep`), em seções: **Identificação** (Nome; Objetivo abaixo, com
    contador n/500) · **Metas** · **"Comece por um público pronto"** (`segment/ReadyAudiences`, só
    com algum público ativo e disponível: cartões com ícone, nome, descrição e "N clientes"; clicar aplica os
    filtros e marca o cartão; clicar de novo, ou "Começar do zero" no aviso "Público pronto “X” aplicado.
    Ajuste os filtros abaixo se precisar.", limpa os filtros; não mexe em Filiais nem em Clientes
    específicos) · **Filtros** (`SegmentFilters`: grupos com ícone que abrem e fecham —
    `segment/FilterGroup`, resumo do aplicado ou do padrão e contador quando fechado): **Compra** (aberto:
    Situação de compra com a contagem de cada opção e a ajuda dos prazos, Período de compra, Frequência,
    Faturamento 12 meses, Compra de produtos) · **Carteira e vendedor** (`segment/SellerFilter`: vendedores em chips com a quantidade; some com a
    carteira restrita) · **Localização** (Filiais — `BranchSelector`: "Todas as filiais" | "Escolher filiais"
    —, UF, Cidades só da base) · **Funil e interesse** (Etapa do funil, Interesse mínimo, Participou da
    campanha) · **Dados do cliente** (ZC-87, `segment/ClientFieldFilters`, ícone de etiquetas: uma multisseleção por
    campo de lista com "Filtro na lista", pelo `CustomFieldFilterInput` da lista de clientes, ocupando a linha; padrão
    "Qualquer categoria e dado do cliente"; some sem campo elegível, a não ser que o segmento já traga o filtro — campo
    que saiu da lista aparece como "Campo do cliente: … · campo fora da lista de filtros" com "Remover"; em leitura, só o
    texto; `custom-fields-updated` refaz a lista — a assinatura fica no `SegmentFilters`, então o primeiro campo elegível
    faz o grupo aparecer com a tela aberta; o resumo do grupo fechado usa os nomes dos campos já carregados, também no
    público pronto) · **Agente Classificador** (só ligado); abaixo, "Os grupos se somam (E). Dentro de um filtro, as
    opções marcadas valem qualquer uma (OU)." e "Limpar filtros". Nenhum filtro mudou de comportamento por
    mudar de lugar. · **Clientes específicos** (lista importada, como antes).
  - Etapa Agenda (`ScheduleStep`), em seções `StepSection` (as mesmas da etapa Segmento):
    **Início e janela diária** (`schedule/ScheduleWindowField`: um campo só com o resumo "Ter,
    06/10/2026 · 08:30 – 17:30" que expande no próprio formulário — altura animada, seta que gira —
    com o `Calendar` (dias úteis a partir de hoje) e duas colunas `TimeSlotList` Início/Fim de 30 em
    30 min no horário comercial 08:00–18:00; fim ≤ início indisponível e, se o início passar do
    fim, o fim avança 30 min; fecha em "Concluir", Esc ou no resumo; erros abaixo do campo) ·
    **Velocidade** (`Slider` 2–20 com marcas 2/5/10/15/20, valor animado "8/min" no título e "1
    mensagem a cada 7,5 s") · **Plano de envio** (`SchedulePlanView`: previsão de término em
    destaque + total e dias úteis, selo "Limitado pela janela/pelo canal", 3 indicadores com
    `AnimatedNumber` — janela comporta/dia, canal aceita/24 h (o que prevalece destacado) e
    intervalo —, um dia por linha com barra proporcional ao maior dia (âmbar quando limitado pelo
    canal), envios / acumulado e horário, linhas e barras animadas, 10 dias + "Mostrar mais N
    dias"; estados sem data ("Escolher data" abre o campo), público vazio e janela sem capacidade)
    · **Responsáveis pelas respostas** (`AllocationField`: `OptionTabs` `md` como em Filiais, texto
    de apoio; no modo manual, `MultiAutocomplete` com `hideSelected` — ao focar mostra os
    vendedores, digitar filtra (fuse.js), Enter/clique adiciona e o escolhido vira chip abaixo e sai
    da lista; filiais do vendedor como descrição (`sellerOptions`), contador, "Remover todos" e
    estado vazio; voltar a "Por filial" limpa os vendedores) e, logo abaixo, **"Tempo de reserva da conversa
    (horas)"** (`ReservationField`; texto de apoio "Tempo que a vendedora tem para responder o
    cliente antes de a conversa ir para o Bolsão."; pendência "Informe o tempo de reserva da conversa entre 1 e
    72 horas (etapa Agenda)"). O resumo (`SummaryAllocation`, no Confirmar e na aprovação) mostra "Tempo de
    reserva da conversa" ("24 horas") junto dos responsáveis; o detalhe é o próprio assistente em leitura.
  - Etapa Confirmar (`ConfirmStep`): pendências "Antes de submeter" (cada uma `{ message, step,
    field }`, clicável, leva à etapa com o campo centralizado e focado) ou "Tudo pronto para
    submeter", com troca animada; abaixo o `CampaignSummary`. **Uma linha por item que falta**, com
    a etapa: "Informe o nome da campanha (etapa Segmento)", "Escolha o template (etapa WhatsApp)",
    "Escolha outro template: o atual não está mais aprovado (etapa WhatsApp)", "Defina a origem de
    todas as variáveis do template (etapa WhatsApp)", "Revise … (etapa X)" para os demais campos do
    schema; depois as linhas próprias de oferta ativa, período, início dos envios, público vazio e
    limite de 24 h. Não existe linha genérica "Complete as etapas…". Avisos ("Atenção") não mudaram.
  - **Subtítulo por status** (`utils/campaign-subtitle.ts`, `campaignSubtitle`; usado no assistente
    e na revisão de aprovação; disponível para o cabeçalho "Por campanha" do Dashboard): nova →
    "Monte a campanha em 5 etapas…"; Rascunho → "Revise as etapas, salve o rascunho e submeta para
    aprovação."; Aguardando aprovação → "Enviada para aprovação em dd/mm/aaaa." (último "submeter"
    do histórico); Agendada → "Disparo agendado para dd/mm/aaaa." (`agendaInicio`); Em envio/Ativa →
    "Disparo iniciado em dd/mm/aaaa." (`disparo.iniciadoEm`); Pausada → "Disparo pausado desde
    dd/mm/aaaa." (`disparo.pausa.desde`, pausas antigas usam `disparo.atualizadoEm`); Encerrada →
    "Campanha encerrada em dd/mm/aaaa." (a mais tardia entre `periodo.fim` e o dia de
    `disparo.concluidoEm`); Abortada → "Campanha abortada em dd/mm/aaaa." (`disparo.concluidoEm`).
    Dias em Brasília; sem a data, o texto sai sem ela (ex.: "Disparo pausado.").
  - `CampaignSummary` (Confirmar e revisão da aprovação; `wizard/summary/`): topo com nome e
    objetivo + indicadores animados (contatos, clientes, término previsto; sem custo estimado) e seções
    `StepSection` em cascata (stagger 40 ms): **Segmento** (filiais em chips "Nome · UF", interesse
    mínimo com as chamas, etapas, UFs e cidades em chips, campanhas anteriores, **Compra de produtos**
    — uma linha por regra (`purchaseRuleSummary`, ex.: "Comprou 2 produtos em 6 meses (mín. 10 de
    algum)") com os nomes dos produtos em chips (`useSegmentProductNames`, em lotes de 200 ids; com o
    atalho, o texto diz "os produtos da campanha", sem chips), opt-out sempre
    excluído) · **Oferta** (nome, selo da situação, vigência, produtos com o preço por UF — abaixo) · **Mensagem** (template,
    idioma, categoria, variável → origem, arquivo do cabeçalho e a prévia
    `CampaignTemplatePreview`, com os dados de `useTemplatePreviewData` — os mesmos da etapa
    WhatsApp) · **Agenda** (resumo da janela, velocidade e `SchedulePlanView compact`) ·
    **Responsáveis** (modo e vendedores em chips). Falta de oferta/template/data vira aviso âmbar;
    dados carregando, skeleton na própria seção. "Editar" em cada seção (`onEdit`) só no
    assistente editável — nunca em somente leitura nem na revisão.
  - `GET /api/{slug}/campaigns/city-suggestions?q=&ufs=` (`city-suggestion-service`): cidades
    dos clientes da empresa no escopo `filial` de campanhas (`scopedFiliais`), busca sem
    acento/caixa (`normalizeText`), UFs do segmento primeiro, depois mais clientes; até 10.
    `q` com 2–60 caracteres (Zod, 400); permissão `campaigns.edit` (mesma da prévia de público).
  - Navegação livre como no wizard "Gerar contrato" do Smart Desk: todas as etapas clicáveis
    desde o início; "Próximo" sempre avança, mesmo com pendências. Pendências calculadas o tempo
    todo dos valores (`utils/wizard-issues.ts`, `campaignIssues`: `campaignInputSchema.safeParse`
    mapeado pelas etapas + oferta/produtos, template, período e data de início dos envios) — uma
    fonte só para o stepper, a marcação nas etapas e "Antes de submeter".
  - Ao **sair** de uma etapa (Próximo, Etapa anterior ou stepper) os campos dela são validados
    (`form.trigger`) e as pendências ficam **marcadas em vermelho** com a mensagem (Nome; oferta ou
    produtos; template/variáveis; período; data de início), visíveis ao voltar; preencher tira a
    marca na hora. Segmento também usa a mesma fonte (Nome, Objetivo, Regras e Metas), então uma
    campanha salva reaberta já mostra as marcas em todas as etapas.
  - **Somente leitura** (campanha que não pode mais ser editada — em envio, pausada, encerrada,
    abortada — ou pessoa sem `campaigns.edit`): nada é validado, nenhum campo fica em vermelho e o
    stepper mostra todas as etapas como Concluídas (✓, Confirmar neutra), sem "N pendências". Avisos
    informativos (ex.: template indisponível, âmbar) continuam.
  - **Stepper** (`WizardStepper` com `status`, `stepStatuses`): cada etapa num estado só —
    Concluída (aberta e sem pendência: ✓ verde), Com pendência (a pessoa já saiu dela e falta algo:
    alerta âmbar, tooltip "N pendências", sem ✓) ou Não visitada (número, neutra). A atual, na
    primeira visita, fica com o número até sair dela (ou ✓ se já completa). Confirmar é sempre
    neutra. Público vazio só aparece em Confirmar. Campanha salva abre com todas as etapas como
    visitadas (Concluída ou Com pendência).
  - Ao trocar de etapa a página **volta ao topo da etapa** (`useStepScroll`: rola até o stepper
    quando ele já saiu da tela; suave, ou instantâneo com movimento reduzido).
  - "Submeter" exige nenhuma pendência (linhas de "Antes de submeter"); "Salvar rascunho"/"Submeter"
    inválidos marcam todas as etapas e levam à primeira com erro.
- Aguardando aprovação → `components/review/CampaignReview`: aprovar, devolver (diálogo com
  observação, `returnSchema`) ou retirar. Mesmo cabeçalho com voltar, card de resumo e `FormFooter`
  abaixo ("quem submeteu não aprova" como texto ao lado dos botões). Subtítulo "Enviada para
  aprovação em dd/mm/aaaa."; quem submeteu tem **Editar** no cabeçalho e "Retirar da aprovação" no
  rodapé.

## Etapa WhatsApp (template da campanha)

- **Número de envio** (ZC-37): seletor "Número de envio" no topo (`WhatsAppNumberPicker`: abas até 4 números, lista
  acima; um só = texto), com o primeiro ativo já escolhido em rascunho novo. `Campaign.whatsappNumberId` faz parte do
  input, é conferido (ativo e da empresa) ao salvar, submeter e aprovar e **fica fixo a partir da aprovação** (a
  alteração #293 não troca o número). Desativado → 409 `WHATSAPP_NUMBER_INACTIVE` "O número de envio da campanha está
  desativado."; sem número → pendência "Escolha o número de envio.". Trocar para um número de outra WABA limpa o
  template, com aviso. Resumo e detalhe mostram o número (`CampaignNumberLabel`).
- **Só Meta API (ZC-47)**: o seletor lista só os números da Meta (`useWhatsAppNumberOptions({ canal: "meta" })`,
  `?canal=meta`). Empresa só com instâncias de WhatsApp Web vê o aviso "Campanhas só podem ser enviadas por um número
  da Meta API." com o atalho para `/whatsapp/meta`. No servidor, `assertCampaignNumber` recusa id de instância com 422
  `CAMPAIGN_REQUIRES_META_NUMBER` (tela, API, MCP ou payload manipulado); o motor de disparo também só carrega números
  da Meta.
- **Templates**: `listApprovedTemplates`/`listCampaignTemplates` devolvem os aprovados de
  Marketing/Utilidade da WABA do número de envio (`?numero=`; `whatsapp.md`, "Templates"). Sem número: lista
  vazia com `syncError: "O WhatsApp não está configurado para esta empresa."` e `numero: "—"` — a
  etapa mostra o aviso e nenhuma campanha passa em "Template" ao submeter (`TEMPLATE_UNAVAILABLE`). A
  etapa não cria, edita nem exclui templates (isso é em Configurações › WhatsApp).
- **Lista**: `TemplateList` de Configurações em modo `select` com `onlySelected` (linha inteira
  clicável, `aria-pressed`, sem editar/excluir/"Novo template") e `showSync={false}` (sem
  "Sincronizado com a Meta…", sem "Sincronizar" e sem o aviso de falha da Meta), com filtros locais (busca e categoria; sem status).
  Escolhido um template, os outros e os filtros saem com animação (sem texto de dica); clicar
  nele de novo desfaz a escolha
  (template `null`, **mapeamento descartado**) e a lista volta. Template escolhido que deixou de
  estar aprovado: lista completa + aviso. Dados de `GET /api/{slug}/campaigns/whatsapp-templates[?refresh=true]`
  (`campaign-template-service`, permissão `campaigns.view` — quem vê ou aprova a campanha vê a prévia da mensagem no resumo;
  escolher e salvar o template seguem exigindo `campaigns.edit`):
  quando o canal existir, só **APROVADOS**, Marketing/Utilidade e com variáveis numeradas; devolve
  também `numero` (nome). Cache sob o prefixo dos templates (`whatsAppTemplateKeys`).
- **Formato salvo** (`campaignTemplateSchema`): `{ templateId, nome, idioma, categoria,
  variaveis: { "header.n" | "body.n" | "button.i": Origem }, midiaCabecalho: { storageKey,
  fileName, mimeType } | null }`. Campanha antiga no formato anterior (sem `templateId`) lê como
  sem template. Rascunho aceita mapeamento incompleto.
- **Mapa compartilhado**: `TemplateVariablesForm`, `VariableSourceField`,
  `SourcePicker`, `HeaderMediaField` e `TemplateMappingPreview` ficam em
  `features/whatsapp/template-mapping/` (com a extração de variáveis em `utils/variables.ts`) e
  são usados pela campanha (`CAMPAIGN_CATALOG`, upload `useUploadCampaignHeaderMedia`) e pela Nova
  conversa do Atendimento (`CONVERSATION_CATALOG`). O catálogo de origens e o upload são props;
  `campaigns/utils/template-variables.ts` mantém o específico da campanha (Zod, resolução do
  disparo) e reexporta o genérico. A lista sai de `listApprovedTemplates` (mesma função nas duas
  rotas).
- **Cada variável** (`VariableSourceField`): badge com o número (`{{n}}`; posição do botão em
  Botões) e o exemplo do template ao lado; nome completo ("Mensagem {{1}}") só para leitor de tela
  e nas pendências. Agrupadas em Cabeçalho, Mensagem e Botões, com título só quando há mais de um
  grupo. Origem pelo `SourcePicker` do mapa compartilhado (`CAMPAIGN_CATALOG`): botão com a origem atual (ícone + "Contato · Primeiro nome
  do contato" ou "Escolher origem") que expande inline os cards de origem em 2 colunas (Cliente,
  Contato, Responsável, Campanha, Oferta, Empresa, Texto livre) com busca no topo (foco ao abrir,
  sem acento/caixa via `normalizeText`): no 1º nível filtra as origens e lista também os campos
  encontrados ("cidade" → "Cliente · Cidade", escolhe direto); no 2º filtra os campos da origem;
  a busca zera ao trocar de nível; vazio mostra "Nenhuma origem/opção encontrada" + "Limpar
  busca"; Enter escolhe quando sobra um item; Esc limpa a busca e, vazia, fecha. Escolher uma
  origem desliza para só os campos dela
  (com "Voltar para origens"), sempre — mesmo origem de um campo só, que ganhará mais opções;
  escolher o campo fecha. Texto livre fecha direto e mostra o campo de texto. Reabrir começa na
  origem atual; Esc fecha e devolve o foco; um seletor aberto por vez (`TemplateVariablesForm`).
- **Origens** (`VARIABLE_FIELDS`): Cliente (razão social, nome fantasia, cidade, UF), Contato (nome,
  primeiro nome), Responsável (vendedor, filial), Campanha (nome), Oferta (nome e fim da
  vigência dd/MM/yyyy, vazio em vigência indeterminada), Empresa (nome) e Texto livre. Origens por cliente
  exigem "Se o dado estiver vazio, usar" (a Meta recusa variável vazia). Variáveis: `{{n}}` do
  corpo e do cabeçalho de texto, sufixo do botão de URL dinâmica e código do "copiar código".
- **Resolução** (puro): `commonParameters` (campanha, oferta, empresa, texto → variáveis comuns) e
  `recipientParameters` (cliente, contato, responsável → por destinatário), no formato
  `parameters`/`headerParameters`/`buttonParameters` do `add_campaign_recipients`.
- **Cabeçalho de mídia**: a campanha envia o próprio arquivo (`HeaderMediaField`, react-dropzone):
  `POST /api/{slug}/campaigns/header-media/upload-url` (regras de mídia do WhatsApp pelo formato) →
  PUT direto ao S3 em `companies/{companyId}/campaigns/header-media/{uuid}-{arquivo}`;
  `GET /api/{slug}/campaigns/header-media?key=` redireciona para a URL assinada (só chaves da
  empresa).
- **Prévia** (`CampaignTemplatePreview`, `WhatsAppPreview` de Configurações): "Origens" mostra
  `[Razão social]`; "Com um cliente do público" usa `amostra` da prévia de público
  (`audienceSample`: primeiro cliente incluído, dentro do escopo).
- **Pendências** (`templatePending` em `utils/wizard-issues.ts`): "Template" (nenhum — "Escolha o
  template"), "Template indisponível" (fora da lista: não aprovado no número ou não visível para a
  empresa — aviso âmbar na etapa) e "Variáveis do template" (`templateMappingIssues`). Com uma
  dessas pendências, erros do schema em `template.*` marcam o campo mas não geram outra linha em
  "Antes de submeter" (fica só a mais específica). **Enviar para aprovação e aprovar**
  (`assertCampaignTemplate`, sobre a mesma lista): sem template → 409 `NO_TEMPLATE`; fora da lista
  → 409 `TEMPLATE_UNAVAILABLE` "O template "{nome}" não está disponível para esta empresa.
  Escolha outro na etapa WhatsApp." (log `warn` com `companyId`; hoje sempre, com a lista vazia); mapeamento incompleto ou arquivo
  de outra empresa → 422 `TEMPLATE_INCOMPLETE`. Rascunho/Devolvida com template fora da lista (ex.: exemplo da Meta,
  não aprovado ou de outro número) é barrada ao enviar; Aguardando aprovação é barrada ao aprovar (continua aguardando; o aprovador
  devolve). Agendada, Em disparo e Pausada não conferem o template de novo: seguem com o
  escolhido.

## Clientes da campanha (`/[slug]/campanhas/{id}/clientes`)

`GET /api/{slug}/campaigns/{id}/clients` (`campaigns.clients`; campanha fora do escopo → 404),
serviço `services/campaign-clients-service.ts` sobre as linhas por cliente de
`services/campaign-client-rows.ts` (mesma base e regras do relatório "Por campanha" — ver
`dashboard.md`). Lista só os clientes do escopo de **clientes** (`clients.view`: filial e carteira
do cadastro); `regional`, `filial`, `vendedor` seguem as regras do relatório (opções encadeadas,
valor fora do escopo descartado, sem filtro de vendedor para quem tem carteira).

Tela `components/clients/CampaignClientsView` (padrão das listas): cabeçalho com voltar para a
campanha; `ListFilters` com busca (fuse.js, tolera erro de digitação; documento com ou sem
máscara — `utils/campaign-clients-filter.ts`), Situação em `OptionTabs` com contadores (Todos,
Contatados, Não contatados, Convertidos) e, na segunda linha, Regional/Filial/Vendedor; tudo na URL
(`busca`, `situacao`, `regional`, `filiais`, `vendedores`). Tabela virtualizada acima de 50 linhas:
cliente + documento, filial, vendedor, contato (Entregue/Respondeu ou o motivo), etapa, valor
convertido e uma coluna por indicador de volume ativo; a seta abre a ficha (`ClientSheet`). Abre por
"Ver clientes da campanha" no relatório (que leva os
filtros). Tempo real pelo mesmo hook do relatório.

## Agente Classificador no segmento, no público e na aprovação

Com o Agente Classificador ligado, o segmento ganha os filtros Classe, Recompra e Indicados pelo
Classificador (`segmento.filtros.classificador`).

**Prévia do público**
- Recebe a oferta ou os produtos (`campanha`) e devolve `classificador`: indicados por motivo e por
  classe e a amostra (`IndicatedPanel`).
- Desligado, o servidor ignora esses filtros.

**Aprovação:** congela a classe, a nota, o motivo e a filial de cada destinatário
(`CampaignRecipient.classificador`).

**Clientes da campanha:** mostram a classe e o motivo, com os filtros Classe e Motivo.

**"Comprou o produto nos últimos N meses"** (`filtros.produtosComprados`)
- Funciona pelo histórico guardado (itens das cotações aceitas na conversão).

Regras completas: `classificador.md`.

## Permissões

`campaigns.view` (lista/detalhe, escopo `filial`), `campaigns.clients`
(tela de clientes da campanha e os atalhos para ela), `campaigns.edit`
(criar/editar, prévia de público), `campaigns.submit` (submeter/retirar), `campaigns.approve`
(aprovar/devolver; autoaprovar também), `campaigns.dispatch` (iniciar, pausar, retomar e concluir
disparo) e `campaigns.abort` (abortar disparo). Alteração de campanha em
andamento, sem folha nova: enviar = `campaigns.edit` + `campaigns.submit`, retirar =
`campaigns.submit` (só quem enviou), aprovar e devolver = `campaigns.approve`. Metas: ler o acompanhamento com
`campaigns.view`, informar o realizado das personalizadas com `campaigns.edit`; os tipos de meta são lidos
com `settings.goals.view`, `campaigns.edit` ou `campaigns.view` e alterados com `settings.goals.edit`. Lista
importada: `campaigns.edit`. Custo real: `dashboard.campaigns.costs` ("Custo
real e retorno das campanhas", custo real fora desta entrega). A lista de templates da etapa WhatsApp usa
`campaigns.view`/`campaigns.edit`. `campaigns.templates.create`
foi removida (migração `remove-campaign-template-permission`). Com filial restrita, o
usuário vê as campanhas que criou ou cujo segmento inclui suas filiais (ou "todas").
