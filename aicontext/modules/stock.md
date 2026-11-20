# Estoque por filial (`src/features/stock`)

Issue #116 (GO-DEV-810). O vendedor consulta o estoque dos produtos por filial ao negociar, a
cotação avisa quando falta produto, ofertas e campanhas consideram o estoque e o Agente Vendedor diz
se há disponibilidade, sem quantidade.

## Fonte do estoque

- O estoque é mais uma entidade de **Configurações › Fontes de dados** (`DATA_ENTITIES` inclui
  `estoque`), com as opções **Não usar estoque** (padrão = sem fonte), **Planilha** e **API de
  entrada**.
- **Empresa sem fonte de estoque não usa estoque**: nenhuma tela, selo, aba, filtro ou menu mostra
  estoque, e o Agente Vendedor continua sem falar de estoque.
- Uma fonte dona por vez: a planilha só é aceita com a fonte = Planilha (senão 409
  `SOURCE_NOT_SPREADSHEET`) e a API só com a fonte = API (409 `SOURCE_NOT_API`).
- Trocar a fonte é auditado (`FonteDeDados`) e avisa em tempo real (`data-sources-updated`); os
  saldos gravados ficam guardados.

## Saldo (`stock_balances`)

- Um saldo por produto e filial da empresa (`companyId`, `productId`, `branchId`, índice único).
  Campos: `disponivel` (obrigatório, ≥ 0), `reservado`, `emTransito`, `previsaoChegada` (dia),
  `estoqueMinimo`, `atualizadoEm` (hora da gravação), `fonteId`, `origem` (`api` | `planilha`).
- Produto pelo **SKU** e filial pelo **código da filial no CRM** (filial ativa). Produto ou filial
  que não existe é recusado com o motivo; o mesmo produto e filial repetidos no lote também.
- Motor único `upsertStock` (`engine/stock.ts`) para a API e a planilha; `applyExternalStock` é a
  entrada da API (valida cada item sozinho, recusa com o motivo e grava com `origem: "api"`).
  Na API, campo opcional omitido não mexe e `null` limpa; na planilha, célula opcional em branco
  limpa (a planilha é a foto da linha).
- Depois de gravar: `markSyncSuccess(fonte, "estoque")`, auditoria (`SincronizacaoFonte` na API,
  `ImportacaoEstoque` na planilha), log com `companyId` e evento `stock-updated` no canal da
  empresa (payload `{ origem }`).

### API de entrada

`POST /api/entrada/v1/{slug}/estoque` (OpenAPI em `/api/docs`), corpo de `externalStockSchema`
(`data-sources/schemas.ts`). O token precisa de **Estoque** em "Pode enviar".

### Planilha

Tela Estoque › Importar (permissão `stock.import`, só com a fonte = Planilha): modelo
`modelo-estoque.xlsx` (Código do produto, Código da filial, Disponível, Reservado, Em trânsito,
Previsão de chegada dd/mm/aaaa, Estoque mínimo), prévia com cada linha **nova**, **atualização**
(com o valor anterior riscado; mesmos valores = atualização que só renova a data) ou **erro com o
motivo**, e confirmação que grava só as válidas. Rotas `/api/{slug}/stock/import{,/validate,/template}`.

**Cada linha é a foto completa do saldo** daquele produto naquela filial: célula em branco em
Reservado, Em trânsito, Previsão de chegada ou Estoque mínimo **apaga** o valor gravado
(`stock-import-service.ts` envia `null` ao motor). Quem só quer atualizar o Disponível precisa
repetir os opcionais na planilha, senão perde, por exemplo, o estoque mínimo (e com ele o "Estoque
baixo"). A prévia mostra o valor anterior riscado, então a limpeza aparece antes de confirmar. Na
API de entrada é diferente: campo omitido mantém o valor e só `null` limpa.

## Situação (`utils/stock-status.ts`)

| Situação | Quando |
|---|---|
| Disponível | Disponível acima do estoque mínimo (sem mínimo informado: qualquer saldo > 0) |
| Estoque baixo | Disponível > 0 e ≤ estoque mínimo |
| Sem estoque | Disponível = 0 |
| Sem informação | A fonte não trouxe o produto naquela filial |
| Desatualizado | Sem atualização há mais de 24 horas (vale junto com a situação) |

Textos: "Atualizado em dd/mm/aaaa hh:mm" e, com em trânsito, "+{n} chegando em {dd/mm}". O "Atualizado em"
aparece **sempre ao lado do saldo** (issue #153): texto completo (`StockBalanceLine`) no Consultar estoque e
na cotação, coluna própria na aba Estoque da ficha e, nas colunas estreitas (tela Estoque e lista de
produtos, tabela e cards), a bolinha `StockUpdatedDot` — verde se atualizado nas últimas 24 h, âmbar se
Desatualizado — com o texto completo no tooltip e em `sr-only` (entra no nome da linha, que é um link).
Sem informação: sem bolinha.

## Onde aparece (só com fonte de estoque e `stock.view`)

- **Produtos (lista)**: coluna **Disponível** com a situação na **Filial do estoque** (filtro;
  padrão: a primeira filial da pessoa, senão a primeira filial ativa) e filtro **Estoque**
  (Disponível, Estoque baixo, Sem estoque), aplicados no servidor (`estoqueFilial`, `estoque`).
  O DTO da lista traz `estoque` (filial e opções) só quando a pessoa vê estoque.
- **Ficha do produto**: aba **Estoque** (`?aba=estoque`) com todas as filiais.
- **Tela Estoque** (`/[slug]/estoque`, menu Cadastros): uma linha por produto, filiais lado a lado,
  busca por nome ou código, filtros Filial, Categoria e Situação no link; clicar abre a aba Estoque
  da ficha. O item do menu usa `feature: "stock"` (`withFeatures` em `layout/navigation.ts`).
- **Atendimento**: botão **Consultar estoque** no painel do cliente; busca por nome ou código e
  mostra a filial do cliente primeiro.
- **Cotação**: por item, "Disponível na filial: {n}" (filial da venda, a do cliente por padrão),
  selo **Insuficiente** (quantidade acima do disponível) ou **Sem estoque** e "Disponível em outras
  filiais: …". Não bloqueia; o PDF e a mensagem da proposta não mostram estoque.
- **Ofertas e campanhas**: produtos Sem estoque ou Estoque baixo nas filiais escolhidas ganham o selo
  e o aviso "{produto} está sem estoque em {n} das filiais escolhidas." (não bloqueia). Em Produtos
  avulsos da campanha, o filtro **Com estoque** (disponível > 0 em alguma filial do segmento). O
  seletor de Produtos avulsos não usa `/stock/lookup` (limite de 200 ids): pede a `GET /products` com
  `estoqueFiliais` (filiais do segmento ou `todas`), `comEstoque=sim` e `ids` (os escolhidos), e o
  servidor calcula sobre o catálogo inteiro (`campaignBranchStock`; ver `modules/campaigns.md`).
- **Cobertura do estoque** (Confirmar da campanha — nova, salva ou somente leitura — e aprovação; uma vez só): por produto, o Disponível
  somado nas filiais da campanha, a **Demanda prevista** (`AnimatedNumber`) e a **Cobertura** (selo
  Cobre / Cobre parcialmente ({n}%) / Não cobre / Sem histórico para prever), pelo histórico de compras
  (issue #125, `modules/purchase-history.md`; `POST /api/{slug}/campaigns/stock-demand`, `useStockDemand`).
  Regra em `utils/stock-coverage.ts`: demanda = total comprado em 12 meses por todo o segmento, nas filiais
  do segmento, × Meta de conversão (sem meta, todo o público, com o aviso "Sem meta de conversão:
  considerando todo o público."); sem histórico, "Sem histórico para prever"; unidade sem equivalência,
  aviso no produto. Sem histórico de compras configurado: "—" e o motivo. Nunca bloqueia o envio.

Leitura: `services/stock-service.ts` (sempre por `companyId`, sem escopo de filial: quem vê estoque
vê todas as filiais da empresa). Rotas `GET /api/{slug}/stock` (matriz), `/stock/settings`,
`/stock/lookup` (`productIds`, `busca`, `clienteId`) e `/products/{id}/stock`, todas com
`stock.view`; na lista de produtos, `estoqueFiliais` só traz estoque com `stock.view`. Tempo real: `useStockRealtime` invalida as consultas `["stock", slug]` e a lista de
produtos em `stock-updated` e `data-sources-updated`, e a Demanda prevista também em
`purchase-history-updated`. Ele fica montado no `CompanyShell` (issue #153): trocar a fonte atualiza o
menu (item Estoque, `stockKeys.settings`) e as telas na hora, em qualquer tela da empresa, sem esperar o
`staleTime`; quem troca também invalida estoque, produtos e campanhas em `useChangeEntitySource`.
`POST /campaigns/stock-demand` exige `campaigns.view` e `stock.view`.

## Agente Vendedor

- Com fonte de estoque, o contexto traz `estoque: true` e o agente ganha a ferramenta
  **`consultar_estoque`** (`stockToolFor` em `engine/ai-brain.ts`), que devolve só `disponivel`,
  `sem_estoque` ou `indeterminado` na filial do cliente (`agentStockAnswers`), nunca a quantidade.
- Disponível ou Estoque baixo: "Temos disponível." · Sem estoque: "No momento está sem estoque na
  sua região." · Desatualizado, Sem informação ou cliente sem filial: não afirma. Nos dois últimos
  casos o agente **pergunta** se o cliente quer falar com um vendedor e passa com o motivo
  **Consulta de estoque** (`consulta_estoque`) se ele aceitar.
- `consulta_estoque` é um gatilho configurável (Assuntos e passagem), visível só com fonte de
  estoque; desligado, o agente informa a disponibilidade e não oferece passar.
- A regra fixa `STOCK_RULE` entra só com fonte de estoque; o agente continua sem prometer prazo.
- **Substituto (issue #285)**: com "Atributos que o substituto mantém" configurado (aba Conhecimento), antes
  de oferecer o vendedor o agente usa `buscar_substitutos`, que só devolve produtos com os mesmos valores
  nesses atributos e **disponíveis** na filial do cliente (a mesma porta `CommercePort.stock`). Detalhes em
  `sales-agent.md`, "Substituto quando não há estoque".

## Permissões

| Chave | Rótulo | De fábrica |
|---|---|---|
| `stock.view` | Ver estoque (colunas, aba, tela, selos e Consultar estoque) | Vendedor, Supervisor, Gerente, Diretoria |
| `stock.import` | Importar planilha de estoque (sensível, auditada) | Quem tem `products.import` |

Escolher a fonte do estoque segue `settings.datasources.manage`. Perfis já salvos recebem as
permissões uma vez pela migração `stock-permissions`.
