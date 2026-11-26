# Fontes de dados por empresa

Decisões que orientam o módulo: empresa nova pluga por um conector (API de entrada ou planilha), nunca
por código específico dela; **uma fonte dona por entidade** (sem prioridade por campo entre fontes); o
formato do CRM é um contrato versionado — mudança que quebra compatibilidade ganha uma versão nova da API
de entrada (`v2`).

O CRM é white label: cada empresa escolhe de onde vêm os seus **clientes, produtos, ofertas,
estoque e histórico de compras** (estoque: detalhes em `stock.md`; histórico de compras:
detalhes em `purchase-history.md`).
**Regionais e filiais não são fonte** (decisão de 16/10/2026): são do cadastro do CRM, em
Administração › Empresas (`branches.edit`, ou por planilha com `branches.import`) — a API de entrada
não recebe regionais nem filiais. O CRM conhece só o **formato do CRM**; cada fonte é um
**adaptador** que traduz para ele, e um **motor** único grava com as regras de negócio.

Conectores atuais (`CONNECTOR_IDS`): **API de entrada** (`api`, push) e **Planilha** (`planilha`).
Não há conector que busque dados (pull) num sistema externo, então não existe "Sincronizar agora"
nem liberação de conector por empresa.

## Conceitos

| Conceito | Onde | O que é |
|---|---|---|
| Fonte de dados | `data_sources` (`DataSource`) | Por empresa: `conector` (`api` · `planilha`), `nome`, `entidades` que alimenta, `parametros`, `ativo`, `sincronizacao.{entidade} { sincronizadoEm, falha }` |
| Formato do CRM | `src/features/data-sources/schemas.ts` | Zod v1 por entidade: `externalClientSchema`, `externalProductSchema`, `externalOfferSchema`, `externalStockSchema`, `externalPurchaseSchema` |
| Motor | `src/features/data-sources/engine/`, `src/features/stock/engine/` e `src/features/purchase-history/engine/` | Grava o formato do CRM (`applyExternalClients`, `applyExternalProducts`, `applyExternalOffers`, `applyExternalStock`, `applyExternalPurchases`) |
| Adaptador | API de entrada (`src/features/data-sources/inbound/`) e importações por planilha | Recebe na fonte e entrega ao motor no formato do CRM |
| Vínculo | `clients.externo { fonteId, codigo, sincronizadoEm }` | Liga o cliente do CRM ao da fonte |
| Capacidade | `CONNECTORS[conector].capacidades` (`constants.ts`) | O que o conector lê na hora para a ficha do cliente; hoje nenhum conector tem painéis |

## Regras

- **Estoque**: sem fonte = a empresa **não usa estoque** (opção "Não usar estoque"; nada de
  estoque aparece). Opções: Planilha (`ensureSource(..., "planilha")`) e API de entrada. A importação
  por planilha só é aceita com a fonte = Planilha e a API só com a fonte = API (409). O token da API
  ganha **Estoque** em "Pode enviar" e `POST /api/entrada/v1/{slug}/estoque`.
- **Histórico de compras** (`historicoCompras`): sem fonte = "Não usar histórico de compras"
  (filtro "Compra de produtos" e Demanda prevista indisponíveis, com o motivo). Opções: Planilha (botão
  "Importar planilha" na própria linha, `purchase_history.import`) e API de entrada
  (`POST /api/entrada/v1/{slug}/historico-compras`).
- **Clientes, produtos e ofertas**: "Cadastro e planilha" (sem fonte) ou API de entrada.
- **Uma fonte dona por entidade** na empresa: `getEntitySource(companyId, entidade)` devolve a fonte
  ativa dona ou `null` (cadastro manual/planilha). `ensureSource(companyId, conector, entidades)`
  cria a fonte do conector (uma por conector na empresa, índice único) só com as entidades que ainda
  não têm dona, e audita (`FonteDeDados`/`CRIAR`).
- **Motor de clientes** (`applyExternalClients`): cliente pelo documento na empresa (adota o do
  cadastro/planilha); filial pelo código da filial no CRM (empresa sem filiais: cliente sem filial;
  com filiais e sem filial no item: "informe a filial"); **campo omitido mantém o valor atual** e
  `null` limpa (a API pode mandar só o que mudou); campos da fonte sobrescritos e travados na tela
  ("Cliente do {fonte}: …", 409 `ERP_MANAGED` com o nome da fonte); **vendedor nunca vem da fonte**
  (o dono é definido só no CRM; `vendedorEmail` é aceito e ignorado — `deprecated` na
  OpenAPI; cliente novo da fonte nasce no Bolsão, "Nunca teve dono"); contato da fonte
  (`origem: "fonte"` + `fonteId` da fonte que o criou; o só-fixo é adotado pela fonte nova) com
  celular e/ou fixo; `ultimaCompraEm` só muda quando a fonte informa; `faturamento12m` (API de
  entrada, opcional, R$ ≥ 0) grava o faturamento de 12 meses do cliente em
  `totalCompra12m`, base da Importância do cliente (omitido mantém; `null` limpa e o CRM volta a
  somar as vendas convertidas). Item inválido conta em `ignorados` (`dados inválidos`, `documento
  inválido`, `filial inexistente no CRM`, `informe a filial`) e os primeiros 200 vão em
  `detalhes { indice, codigo, motivo }` (`engine/result.ts`).
- **Fim de cada motor**: `markSyncSuccess`,
  auditoria `SincronizacaoFonte`/`IMPORTAR` (com fonte e conector), log com `companyId`, Pusher
  `clients-synced` e o recálculo da Importância depois da resposta (`scheduleImportanceRecalc`).
- **Campos personalizados da fonte**: cada conector declara as colunas que lê para os
  campos do cliente (`colunasCampos`); o campo "preenchido pela fonte" se liga a uma delas. Hoje
  nenhum conector declara colunas: a API de entrada manda os campos "da fonte" pela chave, em
  `campos` (validados por `sourceFieldValues`, `engine/custom-fields.ts`). Ver `modules/custom-fields.md`.
- **Situação da sincronização**: `getSyncState(fonteId, entidade)` — base do aviso "último
  envio/importação em" e de "a sincronização de dd/mm falhou" (`markSyncFailure`).
- **Painéis da ficha** (compras, crédito, frota): mecanismo genérico mantido inerte. Cada
  conector com painéis teria um **provedor** (`PanelProvider`, `src/features/data-sources/panels/provider.ts`;
  hoje `PANEL_PROVIDERS = {}`) que devolve o contrato dos painéis (`panels/types.ts`). O serviço
  (`panels/service.ts`) escolhe o provedor pela **fonte dona dos clientes**: sem fonte, fonte sem o
  painel, painel **desligado pela empresa** (`parametros.paineis`, `getEntitySource` devolve `paineis`;
  ver `modules/custom-fields.md`, "Telas") ou conector sem provedor → resposta vazia (`vinculado: false`).
  Rotas `GET /api/{slug}/clients/{id}/paineis/{compras,resumo,credito,frota}` e a situação da fonte
  `GET /api/{slug}/clients/source-status` (`getSourceStatus`: a do provedor + `fonte`, `conector`,
  `legenda` "{fonte} · {defasagem}" e `paineis`). Os cartões (`ClientSourcePanels` e o
  `SourceStatusNotice`) só aparecem com um provedor ativo. Conector novo com painéis = um provedor,
  sem tela nova.
- **Lista de clientes**: a resposta traz `fonteClientes { nome, sincronizadoEm } | null`; filtro e
  coluna de compras aparecem com `sincronizadoEm`, com o rótulo "Compras ({nome})".

## Aba "Fontes de dados" (Configurações da empresa)

`/[slug]/configuracoes`, aba "Fontes de dados" (`DataSourcesTab`, `src/features/settings/components/data-sources/`),
ao lado de WhatsApp; a página abre na primeira aba que a pessoa pode ver.

- **Ver** (`settings.datasources.view`, `GET /api/{slug}/settings/data-sources`,
  `getDataSourceSettings`): por entidade, a fonte dona (ou "Cadastro e planilha"), o total no CRM e
  quantos vieram da fonte, o último envio (API) ou importação (planilha) e a falha mais recente (em
  amarelo).
- **Trocar a fonte** (`settings.datasources.manage`, sensível; `PUT .../data-sources/{entidade}`
  `{ fonte: "manual" | "api" | "planilha" }`, `setEntitySource`): diálogo com as opções e a
  consequência antes de confirmar. Clientes, produtos e ofertas = "Cadastro e planilha" ou "API de
  entrada"; estoque e histórico de compras = "Não usar", Planilha ou API de entrada. Opção que a
  entidade não aceita → 422 `SOURCE_UNAVAILABLE`. A troca tira a entidade da fonte antiga e dá à nova
  (`ensureSource` se preciso), audita (`FonteDeDados`/`ATUALIZAR`, antes/depois), loga e publica
  `data-sources-updated` no canal da empresa.
- **Fonte trocada**: os registros que vieram da fonte anterior ficam no CRM e passam a ser
  editáveis — só a fonte dona atual trava campos (o DTO do cliente só traz `externo` quando a fonte
  dele é a dona dos clientes).
- **Tempo real**: a aba refaz com `data-sources-updated` e `clients-synced` (`useDataSourcesRealtime`).
  Trocar a fonte dos clientes também desatualiza a ficha e a lista (`["clients", slug]`) e a aba "Ficha do
  cliente" (painéis e "Dados do {fonte}" vêm da fonte dona): na hora para quem trocou (`useChangeEntitySource`)
  e por `data-sources-updated` nas outras abas e para as outras pessoas (`useClientsRealtime`, `useCustomFieldsRealtime`).
  Mudanças feitas na **Administração** (tokens do sistema) não
  recebem o evento (lá não se assina o canal da empresa): a própria mutação desatualiza `["settings"]` e
  `["clients"]` de todas as empresas (`invalidateCompanySourceCaches`), e a empresa refaz ao abrir as telas — sem F5.
- Entidade desconhecida na URL → 404.

- **Motor de produtos** (`engine/products.ts`): produto pelo `sku` (maiúsculas) na empresa;
  `upsertProducts` é a gravação **também da planilha de produtos**; padrão `unidade: "un"` e
  `ativo: true`; ignorados: dados inválidos (SKU com espaço, sem `preco` nem `precos`…) e SKU
  repetido no lote. Nada é apagado (desativar = `ativo: false`); a imagem não vem da fonte.
  **Preços:** `preco` (legado) = `a_vista` de "Todas as UFs" a partir de hoje
  (`withBasePrice`); `precos[]` = `{ uf: "*" | sigla, vigenteDesde?: "AAAA-MM-DD", valores: { chave: valor } }`
  gravadas depois do `preco` (`withPriceRow`): dia omitido ou passado = hoje (Brasília), futuro
  fica agendado; linha igual ao preço que já vale na UF naquele dia não muda nada (reenviar a
  tabela não cria histórico); mesma UF e dia substitui. `a_vista` obrigatória em cada linha; nas
  demais condições, `null`/omitida = sem preço. **Regra de preço (`priceValuesRule`/
  `activeBasePriceIssue` de `products/price-rules.ts`):** `preco` 0 e `a_vista` 0 = **produto grátis**
  (ZC-35, ativo ou inativo). Produto ativo (o padrão) com 0 nas demais condições é ignorado com
  "Informe um preço maior que R$ 0,00 ou deixe vazio (UF, condição)"; produto ativo que fica sem o à
  vista de "Todas as UFs" valendo hoje depois da gravação (`resolvePrice` → `null`) é ignorado com
  "Informe o preço do produto ativo (R$ 0,00 = grátis)"; produto inativo: o 0 nas demais vira sem
  preço. Ignorado com o motivo: condição inexistente ou arquivada, a mesma
  UF duas vezes no mesmo dia, produto **novo** sem "Todas as UFs" valendo hoje. **Campos:**
  `campos` pela chave, contra os campos **ativos de produto** (mesmo validador dos clientes; opção de
  lista precisa existir); só os que mudaram são gravados; omitido não mexe, `null` limpa; chave
  desconhecida ou valor inválido ignora o produto com o motivo. A importação de preços por planilha
  continua sendo a da tela (`modules/offers.md`); a API não mostra o alerta de oferta da prévia.
- **Motor de ofertas** (`engine/offers.ts`): oferta pelo `codigo` na empresa; produtos pelo SKU com
  o desconto de cada um; `prepareOffers` + `upsertOffers` são a gravação **também da planilha de
  ofertas** (`modules/offers.md`). Os itens passam a ser os enviados e o item do mesmo produto mantém
  o `_id` (cotações seguem válidas); filiais = `"todas"` ou os códigos das filiais no CRM; ignorados: dados inválidos (inclui sem itens), vigência invertida, filial
  inexistente/inativa, código repetido no lote, produto inexistente, produto inativo (salvo se já
  estava na oferta) ou repetido, desconto incoerente com o preço (desconto maior que o preço; preço
  final R$ 0,00 vale como brinde, ZC-35), sobreposição com outra oferta
  ativa (do banco ou do lote) e oferta divulgada por campanha em andamento. Nada é apagado
  (desativar = `ativa: false`). Publica `products-updated`/`offers-updated`.

- **Planilhas são complemento, não fonte**: a importação de clientes não passa pelo motor (não marca
  `externo` nem trava campos) e **respeita a fonte dona** — em cliente da fonte dona, só vendedor e
  contatos (`modules/clients.md`, "Importação"). As planilhas de produtos e de ofertas gravam pelos
  motores (produtos e ofertas não travam campos: continuam editáveis no CRM).

## API de entrada (push)

Rotas públicas por token (fora da sessão: `"/api/entrada/(.*)"` em `PUBLIC_ROUTE_PATTERNS`),
documentadas na OpenAPI (`src/features/public-api/openapi/spec.ts`, corpos gerados dos schemas Zod
com `z.toJSONSchema`; Swagger em `/api/docs`). `entrada` é slug reservado.

| Rota | O que faz |
|---|---|
| `POST /api/entrada/v1/{slug}/clientes` | Lote de clientes e contatos (`externalClientSchema`) |
| `POST /api/entrada/v1/{slug}/produtos` | Lote de produtos (`externalProductSchema`) |
| `POST /api/entrada/v1/{slug}/ofertas` | Lote de ofertas com produtos (SKU) e descontos (`externalOfferSchema`) |
| `POST /api/entrada/v1/{slug}/estoque` | Saldos por produto e filial (`externalStockSchema`, `stock.md`) |
| `POST /api/entrada/v1/{slug}/historico-compras` | Compras mensais por cliente, produto e filial (`externalPurchaseSchema`); reenviar substitui o mês do cliente naquela filial (`purchase-history.md`). `ultimaCompra` opcional (`AAAA-MM-DD`): dia da compra mais recente do cliente naquele produto e mês, dentro de `mes` e não futuro (senão ignorado com "data da última compra fora do mês ou futura") |
| `GET  /api/entrada/v1/{slug}/status` | O que o token pode enviar e se a API é a fonte de cada entidade |

- **Ordem** (`inbound-route.ts`): token (`Authorization: Bearer crm_…`; ausente/inválido/revogado →
  401 `INVALID_TOKEN`) → empresa ativa do slug entre as do token (senão a **mesma 404 genérica**,
  nunca revela se a empresa existe) → o token pode enviar a entidade (403 `TOKEN_SCOPE`) → a fonte
  dona da entidade é a API de entrada (409 `SOURCE_NOT_API`, com a orientação de trocar em
  Configurações › Fontes de dados) → corpo `{ itens: [...] }` com 1 a 1.000 itens (400
  `INVALID_BATCH`) → motor. Cliente aceita `campos` (campos personalizados da fonte, pela chave;
  `GET .../status` lista as chaves — `modules/custom-fields.md`). Produto aceita `precos` e `campos`
  ("Motor de produtos" acima); `GET .../status` também lista `condicoes` (chaves ativas de
  `precos[].valores`, com rótulo, parcelas e se o valor é da parcela) e `camposProdutos`. Resposta: `{ recebidos, criados, atualizados, ignorados, detalhes }`
  (em clientes, `atualizados` conta só os que mudaram).
  Reenviar o mesmo lote não duplica; a API nunca exclui. Log sem o corpo (contagens, `companyId`,
  prefixo e id do token, se é do sistema); a auditoria do lote (`SincronizacaoFonte`) leva o prefixo
  do token; evento `data-sources-updated` na empresa.
- **Tokens** (`company_api_tokens`, `CompanyApiToken`; `services/api-tokens.ts`): `crm_` + 32 bytes
  aleatórios em base64url; no banco só o **hash SHA-256** e o prefixo visível (`crm_` + 8); o valor
  aparece uma vez, ao gerar. Entidades permitidas por token; "último uso" atualizado no máximo a cada
  5 min; revogar não volta. Auditoria `TokenApiEntrada` (`CRIAR`/`EXCLUIR`). O índice começa por
  `hash` (exceção registrada no teste de convenção: o token é procurado antes de saber a empresa).
- **Tokens do sistema** (`services/system-api-tokens.ts`; Administração › Integrações › API do
  CRM, card "Tokens do sistema"; permissão sensível `integrations.crm_api.tokens`): um sistema
  central (ex.: ERP do grupo) envia para **várias empresas escolhidas uma a uma** com um token só —
  nunca "todas": empresa nova não entra sozinha. No mesmo `company_api_tokens`, com `companyId:
  null` e `companyIds` (índice começa por `companyIds`, exceção no teste de convenção); valor
  `crm_sys_…` (prefixo visível `crm_sys_` + 8). A URL diz a empresa (`{slug}` entre as do token) e
  as regras de cada empresa valem igual (403 `TOKEN_SCOPE`, 409 `SOURCE_NOT_API`). Rotas
  `GET/POST /api/integrations/crm_api/tokens` (o GET devolve também as empresas ativas para
  escolher, sem exigir `companies.view`), `PATCH .../{tokenId}` (empresas e entidades; o valor não
  muda) e `DELETE .../{tokenId}` (revoga, com confirmação). Empresa inexistente na lista → 422
  `COMPANY_NOT_FOUND`. Auditoria `TokenApiEntrada` sem empresa (`CRIAR`/`ATUALIZAR`/`EXCLUIR`, com
  as empresas) e `data-sources-updated` em cada empresa afetada (entrou, saiu ou revogado).
- **Na aba** "Fontes de dados": cartão "API de entrada" com os tokens (nome, prefixo, o que pode
  enviar, último uso, criado em), "Gerar token" (nome + entidades; o token aparece uma vez, com
  copiar) e "Revogar" (confirmação; resposta otimista). Rotas `GET/POST
  /api/{slug}/settings/data-sources/tokens` (`view`/`manage`) e `DELETE .../tokens/{tokenId}`
  (`manage`). Os tokens do sistema que alcançam a empresa aparecem na mesma lista, **só para
  leitura** (selo "Token do sistema", sem "Revogar"; DTO `sistema: true`; a revogação pela empresa
  só acha os tokens dela). A opção "API de entrada" fica disponível para todas as entidades; a linha da
  entidade mostra "Último envio em …".

### Limite de clientes do plano na API de entrada (ZC-12)

Lote de clientes cujos clientes novos passariam do limite "Clientes cadastrados" do plano da empresa é **recusado
inteiro**, inclusive as atualizações (nada é gravado): 409 `PLAN_LIMIT_REACHED` com `details` (limite, necessário,
saldo), `markSyncFailure` (aparece na aba Fontes de dados) e log `warn`. O bloqueio dura até o consumo ou o plano mudar
(cada lote é conferido de novo). Documentado no OpenAPI. Regras em `modules/company-plan.md`.

## Histórico de compras guardado (`client_purchases`)

Base do Agente Classificador e do filtro "Comprou o produto": os itens das cotações aceitas na conversão
do lead. Guarda só os últimos 24 meses. Ver `classificador.md`.

## Índices (na subida)

`src/lib/db/migrations/branch-erp-index.ts` cria explicitamente os índices de filiais, clientes da
fonte (`client_externo_codigo`, última compra) e `data_sources` (o autoIndex do Mongoose não roda para
modelos compilados antes da conexão). As migrações de dados legados das fontes (`erp` → `externo`,
regionais e filiais fora das fontes) foram removidas: o ambiente nasce no formato atual.

## Testes

`__tests__/features/data-sources/{data-source-service,data-source-settings,inbound-api,engines,offers-engine,source-custom-fields,panels-service}.test.ts`,
`__tests__/features/settings/{data-sources-tab,data-sources-hooks,api-tokens-card}.test.tsx`, OpenAPI em
`__tests__/features/public-api/public-api-openapi.test.ts`.
