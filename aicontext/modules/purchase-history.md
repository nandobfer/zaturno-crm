# Histórico de compras por produto (`src/features/purchase-history`)

O CRM grava as compras por **cliente × item ×
filial × mês** vindas de planilha ou da API de entrada. Com elas funcionam a **Demanda
prevista** da Cobertura do estoque da campanha e o filtro de público **"Compra de produtos"**.

## Fonte (Configurações › Fontes de dados)

- Entidade `historicoCompras` em `DATA_ENTITIES`/`INBOUND_ENTITIES`, rótulo "Histórico de compras".
  Opções: **Não usar histórico de compras** (padrão = sem fonte), **Planilha** e **API de entrada**.
  Trocar a fonte é auditado (`FonteDeDados`) e publica `data-sources-updated`; o histórico da fonte
  anterior fica guardado, mas **deixa de valer**.
- A linha mostra os "totais mensais no CRM" que valem (fonte dona), o último envio/importação e a ação
  **Importar planilha** (Planilha, `purchase_history.import`).

**Produto resolvido NA LEITURA** (decisão de 26/10/2026): o registro guarda a chave bruta do item
(`chaves.sku`). Por isso um produto cadastrado depois passa a contar assim que o SKU casar. Item que
não casa com nenhum produto fica gravado e não conta. SKU é único na empresa, então uma chave casa no
máximo um produto. Planilha e API mandam a quantidade já na unidade do produto (sem conversão).

## Gravação (`purchase_history`, `PurchaseHistory`)

`companyId`, `fonteId`, `origem` (`planilha` | `api`), `clientId`, `filialId`, `itemRef` (SKU),
`chaves { sku }`, `mes` (`AAAA-MM`, Brasília), `quantidade` (decimal), `ultimaCompraEm` (opcional: o dia da
compra mais recente no mês, à meia-noite UTC — `PurchaseWrite.ultimaCompraEm`; `null` quando a fonte não informa),
`gravadoEm`.
Índice único `{companyId, fonteId, clientId, filialId, itemRef, mes}` e de leitura por filial/mês e
pelo SKU. **Vale só a fonte dona atual**.

### Planilha (Fontes de dados › Histórico de compras › Importar planilha)

`/api/{slug}/purchase-history/import{,/validate,/template}` (`purchase_history.import`; fonte ≠ Planilha →
409 `SOURCE_NOT_SPREADSHEET`). Modelo `modelo-historico-compras.xlsx`: Documento do cliente, Código do
produto, Código da filial, Mês (mm/aaaa; a data que o Excel cria de "09/2026" também vale), **Data da última
compra** (opcional, dd/mm/aaaa, ex.: 23/09/2026; dentro do mês da linha e não futura) e Quantidade (> 0, decimal).
Prévia (com a coluna "Última compra"): **nova**, **atualização** (quantidade e/ou data anteriores riscadas: mudar só
a data também é atualização; "Mesma quantidade já gravada" só quando quantidade e data são iguais) ou **erro com o
motivo** (cliente, produto ou filial inexistentes, documento inválido, mês inválido ou futuro, quantidade
inválida, "Data da última compra inválida: use dd/mm/aaaa", "Data da última compra fora do mês mm/aaaa", "Data da
última compra no futuro", linha repetida). **A planilha substitui o mês inteiro de cada filial que aparece nela** (o que
não veio é apagado). Auditoria `ImportacaoHistoricoCompras` (com `mesesSubstituidos` e `removidas`).

### API de entrada

`POST /api/entrada/v1/{slug}/historico-compras` (`externalPurchaseSchema`; OpenAPI em `/api/docs`), token
com **Histórico de compras** em "Pode enviar" e fonte = API (409 `SOURCE_NOT_API`). Item: `cliente`
(CPF/CNPJ), `produto` (SKU), `filial` (código no CRM), `mes` (`AAAA-MM`), `quantidade` e `ultimaCompra` (opcional,
`AAAA-MM-DD`: dentro de `mes` e não futura no dia de Brasília; senão o item é ignorado com
`PURCHASE_REASONS.date` = "data da última compra fora do mês ou futura"). **Reenviar
substitui o mês do CLIENTE naquela filial** (decisão de 26/10/2026: o lote tem até 1.000 itens, então um
mês grande vai em várias chamadas; clientes diferentes não se apagam). Ignorados com o motivo (inclusive
mês futuro e repetido no lote). Auditoria `SincronizacaoFonte` com o prefixo do token.

## Leitura (`services/purchase-history-service.ts`)

- `purchaseHistoryAvailability(companyId)`: sem fonte → "Configure o histórico de compras em Fontes de
  dados."; planilha/API sem nada → "O histórico de compras ainda não tem dados:
  sincronize ou importe em Fontes de dados.".
- `purchaseTotals({ productIds, filialIds, meses })`: **uma agregação** (sem laço por cliente) pela fonte,
  janela (`windowStart`: o mês corrente + os N−1 anteriores, Brasília), filiais (`null` = todas;
  `[]` = nenhuma, sem consulta) e os SKUs dos produtos; devolve cliente → produto → quantidade.
- `clientsWhoPurchasedBetween` e `lastPurchaseMonths`: clientes com compra num período e o mês da
  compra mais recente de cada cliente (filtros do segmento e cotação não fechada).
- `lastProductPurchases({ companyId, context, productIds, meses, now })`: filtro "Comprou o produto" da tela
  Carteiras (`modules/portfolios.md`). Uma agregação pela fonte, janela e SKUs (todas as filiais), ordenada por
  `{ mes: -1, ultimaCompraEm: -1 }` (o mês primeiro, porque a data é opcional) e agrupada por cliente; devolve
  cliente → `{ productId, mes, ultimaCompraEm }` da compra mais recente. Produto inexistente: sem consulta.

## Demanda prevista (Cobertura do estoque)

`POST /api/{slug}/campaigns/stock-demand` (`campaigns.view` e `stock.view` — sem ver estoque, 403 sem ler o histórico; corpo = segmento + `oferta`/`offerId`,
`campaignStockDemand`): por produto da campanha, o **total de 12 meses** comprado por **todo o segmento**
(quem passa em filiais, lista e filtros — inclusive quem fica fora do envio por WhatsApp ou opt-out,
`AudienceResult.noSegmento`), só nas **filiais do segmento** já com o escopo do usuário. A tela
(`CampaignStockCoverage`, `useStockDemand`) aplica a meta e a situação com `stock-coverage.ts`:
demanda = total × Meta de conversão (sem meta: todo o público e o aviso); Cobre (disponível ≥ demanda),
Cobre parcialmente (`floor(disponível/demanda×100)%`), Não cobre (disponível ≤ 0), **Sem histórico para
prever** (total 0 ou chave que não casa). Histórico indisponível: as colunas mostram "—" e "Demanda
prevista e cobertura indisponíveis: {motivo}". **Nunca bloqueia o envio.**

## Filtro "Compra de produtos"

Ver `modules/campaigns.md`, "Público e régua de exclusão" e "Filtros de compra" (convivência com o
"Comprou o produto" do Agente Classificador, que usa `client_purchases` e não lê este histórico).

O histórico também atende:
- **regras por categoria**: as categorias viram os produtos da empresa nelas (`categoryProductIds`), lidos
  por `purchaseTotals` como sempre; a mínima vale para a soma da categoria;
- **"Comprou entre"** do Período de compra (`clientsWhoPurchasedBetween`): clientes com qualquer item
  comprado entre dois meses (`AAAA-MM`, inclusive), nas filiais do segmento. Como o histórico é mensal, as
  datas da tela contam os meses inteiros.

## Tempo real

`purchase-history-updated` (canal da empresa, `{ origem }`, depois de gravar e auditar): a aba Fontes de
dados refaz (`useDataSourcesRealtime`), a prévia do público (`useCampaignsRealtime`) e a demanda
(`useStockRealtime`) também. Trocar a fonte (`data-sources-updated`) refaz público e demanda.

## Permissões

`purchase_history.import` (sensível, grupo Configurações › Fontes de dados) para a planilha; o resto
segue `settings.datasources.*` e as permissões de campanhas (ver `permissions.md`). Migração
`purchase-history-permissions` (uma vez, auditada) dá a chave a quem tem `products.import`.

## Testes

`__tests__/features/purchase-history/{purchase-utils,purchase-history-service,purchase-engine}.test.ts` (inclui
`lastProductPurchases` e a data da última compra na API e na planilha),
`__tests__/features/campaigns/{audience-purchases,stock-demand}.test.ts`,
`__tests__/features/campaigns/product-purchase-rules.test.tsx`, `__tests__/features/campaigns/purchase-filter-mode.test.tsx` (qual filtro de compra aparece), `__tests__/features/stock/stock-ui.test.tsx`
(cobertura) e os de fontes de dados, API de entrada e OpenAPI.
