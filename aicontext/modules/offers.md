# Módulo: Produtos e ofertas

Catálogo da empresa (**produtos**) e as promoções sobre ele (**ofertas**). Produto e oferta são
entidades separadas, ligadas muitos-para-muitos: a oferta tem um ou mais produtos, cada um com o
seu desconto. Há duas telas sobre os mesmos dados — **Produtos** (`/[slug]/produtos`) e **Ofertas**
(`/[slug]/ofertas`) — alimentadas por cadastro, planilha ou API de entrada. As
ofertas são a origem das campanhas e dão o preço dos produtos nas cotações (produto sem oferta
cotável entra pelo preço de tabela).

## Onde fica

| Camada | Caminho |
|---|---|
| Modelos | `src/lib/db/models/Product.ts` (`products`), `src/lib/db/models/Offer.ts` (`offers`), `src/lib/db/models/ProductImport.ts` (`product_imports`) |
| Constantes (sem Mongoose, usadas no cliente) | `src/features/products/constants.ts`, `src/features/offers/constants.ts` (`finalPrice`, `discountError`, `offerSituation`, `isSelectableOffer`, dias de Brasília) |
| Schemas Zod (API e formulários) | `src/features/products/schemas.ts`, `src/features/offers/schemas.ts` |
| Regra da tabela de preços (pura) | `src/features/products/price-import.ts` (`classifyPriceImport`, `ufFromSheetName`); leitor no navegador `products/utils/price-sheet.ts` |
| Serviços | `products/services/{product-service,product-import-service,price-import-service,price-vigencia-job,product-image,catalog-events}.ts`; `offers/services/{offer-service,offer-rules,offer-dto,product-offers-service,offer-import-service}.ts` |
| Motores (planilha + API de entrada) | `src/features/data-sources/engine/{products,offers}.ts` |
| Rotas | `src/app/api/[slug]/products/**`, `src/app/api/[slug]/offers/**` |
| Hooks | `products/hooks/{useProducts,useProductImport,usePriceImport,useCatalogRealtime}.ts`; `offers/hooks/{useOffers,useProductOffers,useOfferImport}.ts` |
| Telas | `src/app/[slug]/produtos/{page,novo,[id]}` → `ProductsView` / `ProductEditor`; `src/app/[slug]/ofertas/{page,nova,[id]}` → `OffersView` / `OfferEditor` |
| Migração | `src/lib/db/migrations/products-and-offers.ts` |

## Produto

`sku` (único na empresa, gravado em maiúsculas, sem espaços), nome, descrição, categoria,
unidade (padrão `un`), preços (`precos[]`), origem, campos personalizados (`campos`), imagem
(`{ key, contentType, atualizadoEm }`) e `ativo`. Catálogo **sem escopo de filial**.

- **Preços por UF com vigência** — regras que valem para todas as empresas: o preço que vale é o da
  **UF da filial que vende** (não o da UF do cliente; ofertas seguem a mesma regra); a linha "Todas as UFs"
  cobre quem vende pelo mesmo preço no país inteiro; as **condições de pagamento são da empresa** (só a base
  `a_vista` é fixa); o preço é **calculado na leitura** (nenhuma rotina grava o preço vigente — a rotina
  diária só avisa as telas abertas); atributos técnicos do produto são campos personalizados; custo,
  markup e preço mínimo nunca entram no CRM. Modelo:
  `precos[] { uf, vigenteDesde, valores, importacaoId }` — uma linha por UF (`"*"` = **Todas as
  UFs**) a partir de um dia (horário de Brasília), com o valor de cada condição de pagamento
  (`valores.{chave}`). A condição base `a_vista` é o **preço cheio** (sobre ele as ofertas aplicam
  desconto). **Toda leitura passa por `resolvePrice`** (`features/products/pricing.ts`, puro): vale a
  linha da UF com o maior início ≤ hoje; sem linha vigente na UF, cai para "Todas as UFs"; as futuras
  ficam agendadas. `basePrice` = preço base de "Todas as UFs" hoje.
  - **Preço base** (`preco` do formulário Geral, da planilha de cadastro e da API; no DTO =
    `basePrice`): grava a linha "Todas as UFs" a partir de hoje (`withBasePrice`) — mesmo valor não
    gera histórico; nova gravação no mesmo dia substitui a do dia; as demais condições e as linhas de
    UF ficam.
  - **Preço por UF** (aba Preços; `PUT /api/{slug}/products/{id}/prices` `{ uf, vigenteDesde, valores }`,
    `products.edit`): grava uma linha UF + dia (`withPriceEntry`; mesma UF e dia substitui). Dia
    **≥ hoje** (passado → 422 `PRICE_DATE_IN_PAST`: as cotações já congelaram o preço antigo); futuro
    fica **agendado**. Só condições ativas (outra → 422 `UNKNOWN_PAYMENT_CONDITION`); a base é
    obrigatória; nas demais, vazio (`null`) = sem preço nessa condição (o 0 segue a regra abaixo). `DELETE ...?uf=&vigenteDesde=`
    cancela um **agendado** (vigente/anterior → 422 `PRICE_ALREADY_EFFECTIVE`: grave um novo);
    `DELETE ...?uf=PR` tira a UF inteira (passa a valer "Todas as UFs"; `*` → 422
    `BASE_PRICE_REQUIRED`). Auditoria `Produto` com a linha antes/depois, log e evento de catálogo.
  - **DTO**: `precos[] { uf, vigenteDesde (yyyy-MM-dd), valores, situacao, importada }` com a
    situação de hoje (`priceSituation`: `vigente` / `agendado` / `anterior`), "Todas as UFs" primeiro.
  - Ofertas, cotações, campanha e motores ainda usam o preço base (a UF da filial que vende entra na
    fase 7 do plano).
- **Produto grátis — R$ 0,00 é preço** (ZC-35; regras puras em `features/products/price-rules.ts`,
  as mesmas na tela, na API da tela, nas planilhas, na API de entrada, nas ofertas, na cotação e nas
  campanhas). Preço definido = qualquer valor ≥ 0 (`isSellablePrice`); **sem preço** = `null`/ausente.
  - **Produto ativo** precisa de **Preço à vista** (Todas as UFs), que pode ser **R$ 0,00 = grátis**
    (`activeBasePriceIssue`, `.superRefine` do `productInputSchema`). O campo do formulário (`MoneyInput
    allowEmpty`) começa em R$ 0,00 no produto novo (decisão do dono: salvar sem digitar cadastra o
    produto grátis; a dica diz "R$ 0,00 = grátis"). Apagar todos os dígitos deixa o campo **vazio** =
    sem preço, recusado com "Informe o preço do produto ativo (R$ 0,00 = grátis)" no produto **ativo**. No
    **inativo**, vazio vai como `preco: null` (aceito pelo `productInputSchema` só no inativo) e o servidor
    não grava preço (`createProduct` sem linha; `updateProduct` mantém `precos`): o produto continua sem
    preço, nunca vira grátis sem decisão; produto salvo sem preço abre com o campo vazio
    (`toProductForm` lê `precoUf.valor`, não `preco`). Seletores que só têm `ProductOptionDto` mostram o
    à vista de Todas as UFs pela linha do tempo (`allUfsPriceOn(precosBase)`): "Grátis" ou "sem preço". Sem preço (API com `preco` nulo, planilha em branco sem preço atual, API de entrada sem o
    à vista de Todas as UFs) recusa com "Informe o preço do produto ativo (R$ 0,00 = grátis)" (ou
    "Informe o preço" do schema). Negativo e o teto continuam recusados.
  - **Aba Preços** (`priceValuesRule`): o **à vista 0 = grátis** em qualquer UF (ativo ou inativo).
    Nas demais condições, no produto ativo, todo valor informado precisa ser > 0 — senão "Informe um
    preço maior que R$ 0,00 ou deixe vazio" no campo da condição (422 `PRICE_NOT_POSITIVE` com
    `details.campo`). Vazio = sem preço nessa condição (o `PriceEntryDialog` usa `MoneyInput
    allowEmpty` nas condições além do à vista); o à vista continua obrigatório. No produto inativo, o
    0 nas demais condições sai (sem preço).
  - **Grátis entra na venda como brinde**: cotação (`fullPriceOf`, `quotableOffers`), ofertas e
    campanhas (oferta e produtos avulsos) aceitam o produto de R$ 0,00. Quem decide se há preço lê o
    valor que distingue sem preço de 0 (`resolvePrice`, `precoUf.valor`, `precosBase`) — nunca
    `basePrice`/`ProductDto.preco`, que devolvem 0 quando não há preço.
  - **Exibição**: preço unitário 0 aparece **"Grátis"** (`formatUnitPrice`/`FREE_PRICE_LABEL` de
    `features/products/price-label.ts`, módulo puro): `PriceTag`, lista e cartão do produto, seletor de
    produtos das ofertas e da campanha, resumo da campanha, faixa `OfferUfPrice`, catálogo e itens da
    cotação, PDFs da cotação e da proposta e o resultado de `consultar_precos` do Agente Vendedor.
    Totais, subtotais, economia e parcelas continuam em R$.
- **Origem** (`origem { tipo, em }`, `PRODUCT_ORIGINS`): `manual` (cadastro pela tela; editar pela
  tela não muda a origem), `planilha` ou `api` (gravada a cada carga, com a data). Migração
  `product-prices-by-uf`: o `preco` antigo vira a linha "Todas as UFs" vigente desde o cadastro, a
  origem é `api` para o que a API de entrada criou e `manual` para o resto, e o `preco` sai do documento.
  Tag `ProductOriginTag` no card e no cabeçalho do produto: **Manual**, **Importado · data** ou **API · data**.
- **Campos personalizados** (`campos`, entidade `produtos` — `custom-fields.md`): valores validados por
  `prepareCustomFieldValues` (mesma regra do cliente; chave desconhecida → 422 `CUSTOM_FIELDS_INVALID`),
  gravados só o que mudou (`campos.{chave}`) e auditados; o DTO traz só os campos ativos que a pessoa vê.
  Campos ativos para o formulário: `GET /api/{slug}/products/custom-fields` (`products.view`).

- **Imagem**: PNG/JPG/WEBP até 2 MB, multipart em `POST /api/{slug}/products/{id}/image`
  (`DELETE` remove), no S3 com chave `companies/{companyId}/products/{productId}/imagem-{ts}.{ext}`;
  o DTO traz URL assinada (`imagemUrl`, `null` se não houver ou o storage falhar). No cadastro a
  imagem escolhida é enviada logo depois de o produto existir.
- **Excluir**: só sem oferta usando o produto (409 `PRODUCT_IN_USE`: "desative ou tire-o das
  ofertas"). Produto **inativo** não entra em novas ofertas nem em cotações; nas ofertas em que já
  estava, continua listado com o aviso "produto inativo".
- SKU repetido → 409 `SKU_TAKEN` com `details.fieldErrors` no campo `sku`: a tela mostra "Já existe um
  produto com o SKU {SKU}" abaixo do SKU, com o foco nele, sem toast. Editar audita só os campos que mudaram (`Produto`).
- Lista: busca sem acento (nome, SKU, categoria, descrição), filtros Categoria, Situação (ativos/
  inativos) e "Com oferta vigente", todos na URL. Cada produto traz `ofertas` (quantas ofertas
  visíveis ao usuário o contêm) e `ofertaVigente` (a de **menor preço final** agora).
- `GET /api/{slug}/products/options?busca|ids`: busca leve (até 50) para incluir produtos em
  ofertas e no filtro "Comprou o produto" da tela Carteiras (`products.view`, `offers.view` **ou**
  `portfolios.view`).

## Condições de pagamento

`payment_conditions` (modelo `PaymentCondition`; serviço `products/services/payment-condition-service.ts`;
schemas `products/payment-condition-schemas.ts`; tela em Configurações › Produtos — `settings.md`). Cada
condição é uma coluna de preço do produto (`precos[].valores.{chave}`), em cada UF.

- **Base** `a_vista` (preço cheio, sobre o qual as ofertas aplicam desconto): criada sob demanda na
  primeira leitura (upsert idempotente, rótulo "À vista", 1 parcela), sempre a primeira, renomeável,
  **não arquiva** (422 `BASE_CONDITION_LOCKED`).
- **Demais**: nome (1–40; é o **cabeçalho da coluna** na planilha de preços, por isso **único entre as
  ativas**, sem acento/caixa — 409 `PAYMENT_CONDITION_LABEL_TAKEN`), parcelas (1–24) e o que o preço
  informa: `parcela` (o sistema calcula o total = parcela × parcelas) ou `total`; com 1 parcela é
  sempre `total`. **Parcelas e valor informado não mudam** depois de criada (os preços gravados
  dependem deles); a edição só renomeia.
- **Chave** gerada do nome (`paymentConditionKeyFromLabel`: "6X" → `6x`, "À vista / 28dd" →
  `a_vista_28dd`), única na empresa inclusive entre as arquivadas (acrescenta `_2`, `_3`…), imutável.
- Limite de **20 ativas** (409 `PAYMENT_CONDITION_LIMIT`, também ao restaurar). Arquivar tira das telas
  e mantém os preços gravados. Ordem: base primeiro; as ativas por `ordem` (reordenar = `PUT .../reorder`
  com exatamente as ativas que não são a base; 409 `PAYMENT_CONDITIONS_CHANGED`); arquivadas por último.
- Auditoria `CondicaoPagamento` (criar, renomear/arquivar/restaurar com antes/depois, ordem), log Pino
  com `companyId` e evento `payment-conditions-updated` no canal da empresa (`usePaymentConditionsRealtime`).

## Oferta

`codigo` (único na empresa; gerado `OF-0001`… no cadastro; informado pela planilha/API), nome,
descrição, `ativa`, vigência `{ inicio, fim }` (`fim: null` = **indeterminada**), filiais
(`ObjectId[]` ou `"todas"`) e `itens[] { _id, productId, linhas[], desconto }`. A oferta não
tem texto próprio de WhatsApp: a mensagem da campanha é sempre a do template aprovado.

- **Linhas de preço por UF e condição** (regra pura em `features/offers/lines.ts` e
  `features/offers/pricing.ts`): cada produto tem uma linha **"Todas as UFs"** (`uf: "*"`) e/ou linhas
  **por UF**, cada uma com `desconto` do à vista (`null` = o à vista da tabela) e `condicoes` com o
  **valor final digitado** de cada condição além da base, pela chave (`{ "6x": 255 }`, no mesmo
  sentido do `valorInformado` da condição: parcela ou total; ausente = o da tabela). O parcelado é
  sempre digitado: o CRM não calcula a partir do à vista (cada empresa tem a sua regra).
  - **Qual linha vale** (`lineFor`): na venda pela UF X, a linha de X; sem ela, a de "Todas as UFs";
    sem as duas, o produto **não está na oferta** em X. A linha da UF substitui a de "Todas as UFs"
    **por inteiro** (campo em branco nela = tabela de X). `lineUfs`: a linha de "Todas as UFs" vale nas
    UFs da oferta sem linha própria.
  - **Oferta antiga** (só `desconto` no item): `itemLines` lê como a linha "Todas as UFs" só com ele;
    sem migração. Toda gravação guarda `linhas` e, para leitura antiga, `desconto` = o da linha "Todas
    as UFs" (`storedLines`; `null` sem ela). Toda leitura passa por `itemLines`.
  - Tipo de desconto (`%`, `R$`, preço promocional) vale **só para o à vista**; as condições recebem o
    valor final.

- **Desconto** (`DISCOUNT_TYPES`): `percentual` (0 ≤ valor ≤ 100), `valor` (R$ abatidos, 0 ≤ valor ≤
  preço) ou `preco_fixo` (0 ≤ preço promocional ≤ preço; não acompanha o preço do produto). Desconto
  zero (preço cheio) vale. **Preço final R$ 0,00 vale como brinde** (ZC-35): 100%, desconto em R$
  igual ao preço, promocional 0 e produto grátis são aceitos (`discountError` só recusa desconto
  maior que o preço, promocional acima do preço e valores fora da faixa). **Preço final =
  `finalPrice(preço atual do produto, desconto)`**, calculado no servidor (e ao vivo na tela pela
  mesma função), nunca negativo.
- **Preço por UF** (`features/offers/pricing.ts`, puro): a oferta ainda não tem
  venda, então o preço vale nas **UFs das filiais da oferta** (`offerUfList`: `"todas"` = UFs das
  filiais ativas; empresa sem filiais = só "Todas as UFs"). Em cada UF vale o preço base da UF ou,
  sem linha própria, o de "Todas as UFs" (`priceInUf` sobre a linha do tempo `basePriceTimeline`:
  a linha vigente de cada UF e as agendadas); UF cuja linha não tem a condição base fica **sem preço**
  e sai da conta.
  - **Data de referência** (`referenceDay`): o dia em que a oferta começa, ou hoje se já começou —
    oferta agendada para 01/11 mostra o preço de 01/11.
  - **Mudanças na vigência**: preço agendado entre a referência e o fim (indeterminada: todos) vira
    mudança da UF (`offerUfPrices().mudancas`). Na tela só conta a mudança do preço **final**
    (`visibleChanges`; preço promocional não muda com o cheio): selo **"Preço muda em dd/MM"**
    (`firstChange`) e "→ R$ X a partir de dd/MM" no chip da UF.
  - **Validação por linha** (`offerLineErrors`/`offerItemError`, em `validateOfferItems` — tela, tela
    do produto, planilha — e no motor da API de entrada; `productLinesError` junta a checagem de
    condição inexistente): cada linha vale contra a tabela das UFs **em que ela vale** (a da própria
    UF; a de "Todas as UFs", contra as UFs sem linha própria), em **toda a vigência**, agendados
    inclusive, para a oferta nunca ficar inválida no meio do período. Desconto do à vista:
    `offerDiscountError` (`valor` e `preco_fixo` contra o **menor** preço dessas UFs; a mensagem diz a
    UF e, se for agendado, a partir de quando: "…maior que o preço do produto em SC a partir de 01/11
    (R$ 1.380,00, o menor das UFs da oferta na vigência)", 422 `INVALID_DISCOUNT`; produto sem preço em
    nenhuma delas também é recusado). Condição: valor > 0, não maior que a tabela da condição nessas
    UFs ("6X: o valor (R$ 274,00) é maior que o da tabela em RS (R$ 273,00)"), e a tabela precisa ter
    preço na condição. Outros erros da linha: "A oferta não tem filial nesta UF" e "Informe o desconto
    do à vista ou o valor de alguma condição"; condição inexistente/arquivada: "Condição de pagamento
    inexistente ou arquivada: {chave}". Com mais de uma linha (ou linha de UF) a mensagem leva a UF na
    frente ("PR: …"); no caso simples fica como antes. Mudar filiais ou vigência revalida todos os
    itens. O schema (`offerLinesSchema`) recusa UF repetida no produto e linha vazia.
  - O DTO traz `ufs` na oferta e, em cada item, `linhas`, `precosBase` (linha do tempo do à vista) e
    `precosCondicoes` (a mesma linha do tempo de cada condição além da base, `conditionTimelines`);
    produtos e opções de produto também trazem `precosCondicoes`: a tela calcula com as mesmas funções.
    `offerUfPrices` usa a linha de cada UF (UF sem linha fica de fora). `preco`/`precoCheio` do item
    seguem sobre "Todas as UFs" (as ofertas cotáveis da cotação já trazem o preço da UF da filial da
    venda, fase 7b). Mudar o preço do produto muda o preço final das ofertas com
  percentual/valor. **Desconto zero** (0% ou R$ 0) é válido em todas as entradas (tela, API,
  planilha): o produto entra na oferta pelo preço cheio, sem preço riscado.
- **Situação** (não gravada; `offerSituation`): `inativa` (desmarcada), `agendada` (antes do
  início), `vigente`, `encerrada` (depois do fim; indeterminada nunca encerra — sai de uso ao ser
  desativada). Filtro da lista por situação na URL.
- **Vigência em dias**: os formulários enviam `{ inicio, fim, indeterminada }` em `yyyy-MM-dd`;
  período definido exige o fim (≥ início); indeterminada exige só o início ("A partir de") e grava
  `fim: null`. O servidor grava 00:00 do início e 23:59:59.999 do fim no horário de Brasília
  (`brasiliaDayStart/End`); o DTO devolve também `vigenciaDias { inicio, fim, indeterminada }`.
  Todo filtro de "ainda vigente" usa `endsOnOrAfter` (fim nulo **ou** ≥ data): situação, lista por
  período, cotáveis, sobreposição e submissão de campanha. Exibição: `formatVigencia` ("01/10/2026 a
  31/10/2026" ou "A partir de 01/10/2026 · sem término").
- **Escopo `filial`** (`offerScopeFilter`): quem tem filial restrita vê ofertas `"todas"` ou que
  incluam alguma das suas filiais. Para **gravar** (criar, editar, ativar, excluir, mexer nos
  itens), todas as filiais da oferta precisam estar no escopo — oferta "todas" só por quem não tem
  restrição (403 `OFFER_OUT_OF_SCOPE`).
- **Sem sobreposição** (`findOverlaps`): o mesmo produto não pode estar em duas ofertas **ativas**
  com vigência e filiais que se cruzam (409 `OFFER_OVERLAP`, citando SKU e a outra oferta) — o
  preço da cotação nunca é ambíguo. Vale ao criar, editar, ativar e incluir produto, e também na
  planilha e na API.
- **Travada por campanha** (`OFFER_LOCKING_CAMPAIGN_STATUSES`: aguardando aprovação, agendada, em
  disparo, pausada): produtos, preços e vigência não mudam (409 `OFFER_LOCKED`, citando a campanha);
  só ativar/desativar. DTO `travada: true`.
- **Excluir**: só sem campanha vinculada (qualquer status; 409 `OFFER_IN_USE`: desative).
- Editar mantém o `_id` do item do mesmo produto (as cotações guardam `offerItemId`).
- Auditoria `Oferta` (`CRIAR`, `ATUALIZAR` com antes/depois, `EXCLUIR`).

## Telas

- **Produtos** (`ProductsView`): `CadastroHeader` com dois botões — **Importar ▾**
  (`ProductImportMenu`: "Cadastro de produtos" abre a escolha do arquivo, `products.import`; "Tabela
  de preços por UF" abre o diálogo da importação de preços, `products.prices.import`; "Baixar modelo de
  cadastro", `products.import`; cada item pela sua permissão e o botão some sem nenhuma) e "Novo
  produto" (`products.edit`).
  - **Filtros** (`ProductFilters` sobre `ListFilters`, na URL; tudo no mesmo cartão, sem barra própria):
    busca, Categoria, Situação, **Preço da UF** (`UfPricePicker`, `SearchPicker` com busca por sigla ou nome sem acento; `uf`; "Todas as UFs" ou uma UF — as com preço próprio em
    algum produto primeiro), Oferta ("Com oferta vigente") e, numa segunda linha (que quebra quando
    não cabe — nada é cortado), os **campos personalizados marcados como filtro**
    (`CustomFieldFilterGroups`, mesmo formato e componente da lista de clientes, `custom-fields.md` ›
    Uso; filtro antigo na URL é ignorado). Por último, numa linha própria (`display` do `ListFilters`):
    **Ordenar** (`ordem`: Nome — ativos antes —, Menor/Maior preço da UF — sem preço por último —,
    Recentes; `OptionTabs` no desktop, `Select` do DS com o rótulo "Ordenar" no celular) e **Exibir** Cards | Lista
    (`useProductView`, lembrado no navegador em `crm:produtos:visao`, troca animada). Preço da UF,
    Ordenar e Exibir mudam a exibição, não tiram produto: "Limpar" não mexe neles.
  - **Cards** (`ProductCard` em `CatalogCardGrid`: entrada em cascata e saída animadas até 50 itens;
    acima disso, virtualizada por linhas): imagem, SKU, origem, categoria, selo **"Novo preço em dd/MM"**
    (`NextPriceBadge`, valor novo na dica), selo da oferta vigente e o preço — com "Todas as UFs", o
    final com o cheio riscado; com uma UF, o preço da UF e "Preço PR" ou "PR · vale Todas as UFs"
    (a oferta sobre o preço da UF entra na fase 7).
  - **Lista** (`ProductTable` no `CadastroTableCard`, como a de clientes — carregamento com
    `CadastroTableSkeleton`, erro e vazio dentro do cartão; virtualizada acima de 50 linhas): Produto (imagem, nome, SKU) ·
    Categoria · uma coluna por campo marcado "Coluna na lista" · Preço (da UF; "vale Todas as UFs"
    quando a UF não tem preço próprio, ícone da oferta vigente, selo do agendado) · Origem · Situação;
    a linha abre o produto.
  - **API** (`GET /api/{slug}/products`): `uf`, `ordem` e `campos` além dos
    filtros antigos; campo sem "Filtro na lista" ou que a pessoa não vê → 400 `INVALID_FIELD_FILTER`.
    Cada item traz `precoUf { uf, valor, propria, proximo }` (`ufPriceSummary`: o preço base que vale
    hoje na UF e a próxima mudança — agendado da UF ou de "Todas as UFs" que a alcança); a resposta traz
    `ufs` (UFs com preço próprio).
- **Produto** (`ProductEditor` → `ProductForm`, página própria como a da campanha): cabeçalho com
  voltar, status, tag de origem e "Excluir"; abas **Geral | Preços | Ofertas** (`tabMotionProps`,
  `?aba=precos|ofertas` na URL). O editor espera os campos ativos do produto para montar o formulário.
  - Geral: `ProductGeneralFields` (mesmo schema da API): Nome | Categoria (`FORM_GRID`), SKU |
    Unidade | "Preço à vista · todas as UFs" (`FORM_GRID_3`), Descrição e "Produto ativo" em linha
    inteira; abaixo, **Informações adicionais** (`ProductCustomFieldsSection`, os campos da empresa com
    os obrigatórios exigidos — `productFormResolver`); painel lateral (`ProductSummaryCard`: imagem
    com arrastar e soltar, nome/preço ao vivo e a oferta vigente); `FormFooter` com "Salvar" e, no
    cadastro, "Salvar e cadastrar ofertas" (abre a aba Ofertas). Preços e Ofertas só liberam depois do
    primeiro salvamento.
  - Preços (`ProductPricesTab`): tabela com uma linha por UF ("Todas as UFs" primeiro) e uma coluna
    por condição ativa (parcelada mostra a parcela e "= total"); por UF: desde quando vale, selo
    "Novo preço em dd/MM/yyyy" se houver agendado, **Novo preço** (`PriceEntryDialog`: "A partir de"
    com `DatePicker` sem dias passados, um `MoneyInput` por condição com o total ao vivo),
    **Histórico** (agendados canceláveis e anteriores, animado) e **Remover UF** (confirmação; não em
    "Todas as UFs"). **Adicionar UF** escolhe uma UF sem preço. Somente leitura sem `products.edit`.
  - Ofertas (`ProductOffersTab`): as ofertas que contêm o produto mostrando **só o preço e o
    desconto deste produto** (`ProductOfferRow`: preço por UF da oferta — faixa com detalhe —, resumo
    das linhas (`linesSummary`: "10% de desconto" ou "Todas as UFs: à vista 5% · PR: à vista R$ 1.420,00,
    6X R$ 255,00"), situação, vigência, filiais, "+ N outros produtos", link para a oferta). Ações
    (`offers.edit`): **Nova oferta** (`ProductNewOfferDialog`: cabeçalho + linhas de preço deste
    produto), **Adicionar a oferta existente** e **Editar desconto** (`ProductDiscountDialog`) — os três
    com o editor de linhas (`OfferLinesEditor`) — e **Tirar da oferta** (confirmação). Editar
    desconto e tirar da oferta são **otimistas** (voltam animados com toast se falharem). Oferta
    encerrada ou travada: ações do item desabilitadas. Período, filiais e os outros produtos só
    mudam na tela da oferta.
- **Ofertas** (`OffersView`): `CadastroHeader` com **Importar ▾** (`OfferImportControls` sobre o
  `ImportMenu`, o mesmo de produtos e clientes; `offers.import`: "Ofertas" abre a escolha do arquivo e
  "Baixar modelo de ofertas") e "Nova oferta";
  `OfferFilters` (busca por nome/código/produto/SKU, Situação, Período de vigência); `OfferCard`
  com interruptor **ativa** (otimista, `useSetOfferActive`). Com a **vigência já terminada** (encerrada, ou
  inativa com o fim no passado) ele fica **desligado e desabilitado**, mesmo com `ativa` gravado, e a
  dica mostra "Encerrada em dd/mm/aaaa" (`endedAtLabel`, dia de Brasília); reabrir a oferta é mudar a
  vigência na tela da oferta. Produtos com preço final (`OfferUfPrice`:
  preço único quando não varia; senão a **faixa** menor → maior com o detalhe por UF na dica — um
  chip por preço final, UFs sem preço próprio juntas em **"Demais UFs"**, preço cheio na dica do chip),
  selo "Preço muda em dd/MM" no rodapé quando algum preço muda na vigência e "Iniciar
  campanha" (oferta vigente/agendada com ao menos um produto com preço final — R$ 0,00 inclusive — nas
  UFs da oferta — `sellableOfferItems` —, `campaigns.edit`, abre `/{slug}/campanhas/nova?oferta={id}`).
  Item sem preço nas UFs da oferta mostra "(fora da campanha)" (a situação continua calculada, ex.:
  Vigente); sem nenhum item vendável, o lugar do botão mostra "Nenhum produto com preço nas UFs da
  oferta. Corrija os preços para iniciar uma campanha." com link para a oferta.
- **Oferta** (`OfferEditor` → `OfferForm`): "Dados da oferta" (`OfferHeaderFields`, reaproveitado
  no diálogo do produto: nome; **Vigência** numa linha só — `OptionTabs` `md` "Período definido |
  Indeterminada" (mesmo tamanho do seletor de filiais) à esquerda e o campo de data (`h-11`) à
  direita: período no `DateRangeCalendar` (calendário de intervalo, o mesmo dos filtros),
  indeterminada num `DatePicker` "A partir de", troca animada; filiais com o `BranchSelector` das
  campanhas (lista vazia mostra só o aviso do seletor, "Escolha ao menos uma filial.", sem repetir o
  erro do formulário; salvar continua bloqueado);
  descrição; "Oferta ativa" só no diálogo do produto — na página da oferta, `showActive={false}`) +
  "Produtos e descontos" (`OfferItemsEditor`: todos os produtos, busca `ProductPicker` — a lista abre
  junto ao botão e presa a `#main-content` (`boundaryId`), sem nunca cobrir o menu lateral; sem espaço
  abaixo, abre acima —, `DiscountField` compacto e preço
  final ao vivo nas UFs das filiais e na vigência escolhidas no formulário. Cada item é um
  `OfferItemRow`: no caso simples (só "Todas as UFs" com desconto e sem condições) o desconto fica na
  linha, como antes; o ícone de localização ("Preços por UF e parcelas", ao lado da lixeira) abre `OfferItemLinesDialog` com o `OfferLinesEditor`
  (`OfferLineCard` por linha: UF — "Todas as UFs" ou uma UF das filiais da oferta ainda sem linha —,
  "À vista" num seletor só (`OfferCashField`: **Tabela** = preço da tabela sem desconto, ou **% | R$ | Fixo**
  com o valor ao lado; "Fixo" começa no preço da tabela; à direita o preço como na linha do produto,
  `OfferUfPrice`: verde com desconto, faixa quando as UFs da linha variam), um campo por condição ativa — `useOfferConditions`,
  parcela ou total — com o valor da tabela em cinza dentro do campo e "Tabela: R$ X · usar" abaixo
  (preenche com ele para ajustar; com UFs de valores diferentes, "usar o menor", o único que passa em
  todas). O campo **não vem preenchido**: em branco é "vale a tabela" (acompanha a tabela nova),
  preenchido é o valor fixo da oferta. Com desconto no à vista, o atalho **"Aplicar X% do à vista nas
  parcelas"** preenche cada condição com a tabela (o menor das UFs da linha) menos esse desconto,
  arredondado no centavo (`cashDiscountRate`: % é o próprio; R$ e Fixo viram o percentual equivalente
  na UF de menor preço). Os valores ficam gravados como digitados — a parcela não é calculada na venda —
  e podem ser ajustados. A chave do card é estável: trocar a UF não desmonta o card. "Vale em …" na linha de Todas as UFs,
  "+ Adicionar UF" e o erro da linha ao vivo pelas regras do servidor; "Aplicar" só sem erro). Fora do
  caso simples a linha do item mostra o resumo clicável ("3 linhas de preço · à vista e 1 condição ·
  Editar"), que abre a mesma grade. Ao salvar,
  `offerItemErrors` devolve os erros por item e linha (`itens.N.linhas`) (`useOfferUfs`; a coluna
  mostra a faixa e o selo de mudança; o detalhe fica na mini tabela **"Preço por UF"** abaixo do item
  (`OfferUfPriceTable`, fechada por padrão com "N UFs · R$ menor a R$ maior": UF — iguais juntas —,
  Tabela, Na oferta, Desconto % e uma coluna por condição, com o valor da oferta em verde e o da tabela
  em cinza, e "R$ X a partir de dd/MM" quando o preço muda na vigência), que some quando o preço é
  único, não muda e a empresa não tem condições; o desconto é conferido contra o
  menor preço da vigência, como no servidor; "Comprando 1 de cada, a partir de" pelo menor); cada item numa linha só — produto, tipo de desconto em `OptionTabs` `xs`
  "% | R$ | Fixo" (texto completo na dica/leitor de tela) com o valor ao lado (`h-8`), preço final
  e lixeira; o erro aparece abaixo só quando existe; linhas entram/saem animadas) + painel lateral com o
  **único** "Oferta ativa" da página (`OfferActiveToggle`) acima do resumo (situação ao vivo,
  número de produtos, campanhas vinculadas). O interruptor é campo do formulário em Nova oferta e na
  oferta sem trava (grava com Criar oferta/Salvar); na **travada** (aviso âmbar, formulário em leitura)
  grava na hora, a única ação possível; com a vigência do formulário já terminada fica desligado e
  desabilitado com "Encerrada em dd/mm/aaaa" e volta a funcionar ao mudar a vigência para o futuro.
- **Alterações não salvas** (Novo produto, Produto, Nova oferta, Oferta): "alteração" é qualquer
  campo diferente do salvo (`isDirty` do react-hook-form; alterar e voltar ao valor original não
  conta) e, no Novo produto, também a imagem escolhida e ainda não enviada. Com alteração, qualquer
  forma de sair — trocar de aba (Geral → Preços/Ofertas), seta de voltar, "Cancelar" do rodapé, menu
  lateral, troca de empresa e voltar do navegador — abre o `UnsavedChangesDialog` ("Descartar as
  alterações?" · "O que você preencheu será perdido.") com **Salvar e continuar** (salva e segue;
  erro de validação ou do servidor fecha o aviso e mantém a pessoa na tela com os erros nos campos;
  no cadastro não abre o item criado, segue para onde a pessoa pediu), **Descartar** (volta aos
  valores salvos e segue) e **Continuar editando**. Fechar/recarregar a aba usa o aviso do navegador.
  Depois de salvar, sair não avisa. Telas somente leitura (sem permissão, oferta travada) não
  avisam. Lógica em `useProductForm`/`useOfferForm` sobre `useUnsavedChangesGuard` (guia de UI,
  "Alterações não salvas").
- **Campos de valor** (preço do produto, desconto em R$ e preço promocional): `MoneyInput`
  (`src/components/crm/money-input.tsx`, cópia do campo de valor do formulário de proposta do Smart
  Desk: prefixo "R$", `formatNumberBR` + `parseBankingInputBR` de `src/lib/format.ts`, digitação
  pelos centavos). Preço R$ 0,00 é aceito. Desconto em % continua número livre.
- **Liga/desliga** ("Produto ativo", "Oferta ativa"): `ToggleCard`/`FormToggleCard`
  (`src/components/crm/toggle-card.tsx`, card com `Switch` e situação Ativo/Inativo — Ativa/Inativa
  na oferta —, cópia do card de status do formulário de usuários do Smart Desk). O card da lista
  de ofertas mantém o `Switch` compacto.
- **Tempo real**: `products-updated` e `offers-updated` (payload só com ids/origem) em `-all` e nos
  canais das filiais alcançadas (`publishCatalogEvent`); `useCatalogRealtime` invalida produtos e
  ofertas.
- **Estoque** (só com fonte de estoque e `stock.view`; ver `stock.md`): na lista de
  produtos, coluna **Disponível** (situação na **Filial do estoque**, padrão a primeira filial da
  pessoa) e filtro **Estoque** (`estoqueFilial`/`estoque` na URL e na API); na ficha, aba **Estoque**
  (`?aba=estoque`) com todas as filiais; no editor da oferta, selo e aviso "{produto} está sem
  estoque em {n} das filiais escolhidas." para as filiais da oferta (não bloqueia).

## Ofertas cotáveis

`quotableFilter(companyId, filialId, agora)`: `ativa`, `vigencia.inicio ≤ agora ≤ vigencia.fim` e
filial do cliente (ou `"todas"`). Na cotação (módulo do funil, `quote-pricing.ts`), qualquer
produto ativo pode entrar: se estiver numa oferta cotável, vale o **menor preço final** entre
elas (a regra de sobreposição já evita ambiguidade; o menor preço é o desempate); senão, o preço
de tabela. O preço da oferta é o da **linha da UF da venda** (sem linha nem "Todas as UFs", o
produto não está na oferta naquela UF; linha sem desconto = preço cheio, desconto 0%), e o
`BestOffer` leva as `condicoes` dessa linha (parcelado do Agente Atendente). A cotação congela só o à
vista; o **PDF da cotação** e a **proposta** (congelado na emissão, `IProposalItem.condicoes`) mostram
"Ou parcelado (por unidade): 2x de R$ 721,00 · 6x de R$ 255,00" com o valor da oferta ou, em
branco, o da tabela da UF da venda (`quote-conditions.ts`, condições ativas da empresa). Preço ≤ 0 (dado antigo) é **sem preço**: `fullPriceOf` devolve `null` (o produto não
aparece no catálogo nem é cotado) e o item de oferta com preço final 0 é ignorado só para aquele
produto (vale outra oferta ou o preço de tabela); `quotableOffers` tira só esse item da oferta.
A cotação congela `SKU · nome`, unidade, preço de tabela e o preço do momento. Não há
mais rota de "ofertas cotáveis" nem recusa por falta de oferta.

**Formulário de cotação**: ver `funnel.md`, "Cotações" (catálogo inteiro com filtro Com/Sem
oferta; a filial da venda define a UF dos preços e das ofertas que valem).

**Fim da oferta nas cotações e propostas** (D3): a cotação e a proposta só valem até o fim da
oferta mais próxima entre os itens. Oferta encerrada (inativa, com fim no passado, removida, sem o
produto ou fora da **filial da venda** da cotação — cotação antiga sem ela: a filial do cliente) bloqueia gerar e enviar; prazo ou validade além do fim
também. O vendedor atualiza o preço, remove o produto ou reduz o prazo (ver `proposals.md`,
"Janela das ofertas"). Para testar localmente: `npx tsx scripts/seed-produtos-cotacao.ts --slug
<empresa>` cria produtos e ofertas `TESTE-`/`OF-TESTE-` no banco local (`--encerrar <código>`
encerra uma oferta agora). Os preços seguem o formato por UF (`precos`): todos com "Todas as UFs";
TESTE-SERV-01 com outro preço na UF da primeira filial e TESTE-EPI-01 só em outra UF (a cotação por
essa filial o recusa com `PRODUCT_WITHOUT_PRICE`). Rodar de novo troca o `preco` antigo por `precos`.

## Campanhas

A campanha aponta para **uma** oferta (`offerId`); com as linhas por UF uma oferta regional
(ex.: Black Friday com preço diferente em cada UF) é uma oferta só, e uma campanha a divulga para
todas as UFs (o passo Oferta mostra o preço de cada UF do segmento pela linha dela). Submeter exige oferta `ativa` e não encerrada
(`isSelectableOffer`); o passo "Oferta" lista as não encerradas (inativas travadas) com os
produtos e preços, e o resumo mostra os produtos com o preço final. O card da campanha mostra a
situação quando não é vigente.
Produto sem preço nas UFs da campanha fica de fora da lista e do resumo (`hasSellableFinalPrice`;
preço final R$ 0,00 entra como brinde, ZC-35), a oferta continua com os demais. Oferta **sem nenhum**
produto com preço nessas UFs fica travada no passo "Oferta" ("Nenhum produto com preço nas UFs da
campanha: corrija os preços em Ofertas."; o contador mostra "N produtos · M sem preço"); já
escolhida, avisa e a submissão é bloqueada na tela e no servidor (409 `OFFER_WITHOUT_PRICE`,
`OFFER_WITHOUT_PRICE_MESSAGE`; ver `campaigns.md`). Produtos avulsos: só os ativos com
preço (R$ 0,00 = grátis vale; `precoUf.valor` de Todas as UFs) aparecem para escolha; o escolhido que ficou sem preço aparece marcado e sai ao salvar
(`activeProductIds`). Oferta travada por campanha em andamento não muda (a regra vale quando ela for
destravada e para campanhas novas).

## Carga por planilha

Fluxo genérico de importação (`src/features/spreadsheet-import/`), gravando pelos mesmos motores
da API de entrada. O botão das listas é o **`ImportMenu`** ("Importar ▾": as importações da tela,
com título e descrição, e os modelos para baixar separados; desabilitado enquanto importa; sem
opções, não aparece), usado em produtos, ofertas, clientes e no funil (leads).

- **Produtos** (`products.import`, sensível): uma linha por produto — SKU, Nome, Descrição,
  Categoria, Unidade, Preço (à vista de "Todas as UFs" a partir de hoje), Ativo. Upsert pelo SKU
  (`product-import-service.ts` → `upsertProducts`). Auditoria `ImportacaoProdutos`.
  - **Célula em branco mantém o gravado** num produto que já existe (não reativa produto inativo,
    não apaga descrição/categoria, não mexe no preço); para apagar um campo, use a tela do produto.
    Produto novo: nome e preço obrigatórios, unidade "un" e ativo por padrão. O modelo para download
    traz essas regras numa aba "Instruções", depois da aba de dados (a leitura usa só a primeira;
    `buildTemplateWorkbook(..., notes)`).
  - Erros por linha: SKU ausente, com espaços, com mais de 60 caracteres ou repetido; nome ausente
  (novo) ou com menos de 2 caracteres; preço inválido; preço ausente em produto novo; unidade com
    mais de 10 caracteres; produto ativo sem preço — o da linha ou, em branco, o que já vale
    ("Informe o preço do produto ativo (R$ 0,00 = grátis)"). Preço 0 = grátis. Só as linhas válidas são gravadas.
  - **Prévia comparada com o cadastro** (mesmo padrão da importação de filiais): o campo que muda
    mostra o valor atual riscado embaixo (`dados.antes`, componente `ImportChangedValue`); linha
    igual ao cadastro é **"Sem alteração"** (`sem_alteracao`, não reenviada nem gravada). Avisos
    quando o preço muda, pela linha do tempo do preço base (`basePriceTimeline`): UF com preço
    próprio vigente ("lá continua valendo o preço da UF"), UF cuja linha vigente não tem o à vista
    ("Sem preço em XX: a planilha não muda isso"), preço agendado de "Todas as UFs" que substitui
    este na data e preço agendado de uma UF ("a partir dessa data lá vale o preço da UF"); e produto
    inativo atualizado pela planilha sem a coluna Ativo ("continua inativo").
- **Ofertas** (`offers.import`, sensível): uma linha por **produto e UF da oferta**; as colunas da
  oferta se repetem — Código oferta, Nome, Descrição, Ativa, Vigência início/fim (`dd/mm/aaaa`,
  ISO ou data do Excel; fim vazio = indeterminada), Filiais (códigos ou "todas"), SKU, **UF** (sigla;
  vazia, "TODAS" ou `*` = Todas as UFs; ilegível = erro "UF inválida"), Tipo de desconto
  (`%`, `R$` ou `Preço promocional`), Desconto e **uma coluna por condição ativa** da empresa (pelo
  nome ou pela chave; valor final, parcela ou total conforme a condição; em branco = a da tabela). Tipo e Desconto em branco = à vista da tabela; a linha precisa do desconto ou de alguma
  condição. As linhas do mesmo SKU viram as linhas de preço do produto (SKU + UF repetidos = erro).
  Planilha antiga, sem UF e sem condições, continua igual. O **modelo** (`offerImportTemplate(companyId)`)
  sai com a coluna UF, as condições ativas e uma aba "Instruções". Reimportar pelo código **substitui a lista de
  produtos** da oferta (o item do mesmo produto mantém o `_id`).
  - **Erro de uma UF** (UF sem filial na oferta, valor acima da tabela da UF, condição sem preço na
    tabela) derruba só a linha dela; o motor reconfere a linha "Todas as UFs" sem as linhas que caíram
    (`checkLines`, as UFs em que ela vale mudam). Produto inexistente, inativo ou com UF repetida
    derruba todas as linhas dele.
  - **Erro da linha**: formato, filial, escopo, repetição e também os do produto
    (`prepareOffers` no modo `skip`): "Produto não cadastrado: {SKU}. Cadastre em Produtos e importe
    de novo.", "Produto inativo: {SKU}" (se ainda não estava na oferta) e desconto inválido (texto
    do `offerDiscountError`; preço final R$ 0,00 não é erro, ZC-35). A linha fica de fora e a oferta é
    gravada com as demais; a prévia mostra **todos** os erros de uma vez. Oferta sem nenhuma linha
    válida não é gravada.
  - **Erro da oferta inteira** ("Oferta recusada: …" nas linhas válidas dela): sobreposição com
    outra oferta ativa ou do mesmo lote (calculada sobre os produtos válidos) e oferta divulgada por
    campanha em andamento.
  - **Classificação** comparando com a oferta gravada, linha a linha (produto + UF): **Nova** (oferta
    nova ou produto/UF que ainda não estava nela), **Atualização** (desconto ou condições da linha
    mudaram, ou mudaram os dados da oferta — nome, descrição, ativa, vigência, filiais — ou algum
    produto ou UF de produto sai) e **Sem alteração** (mesma linha, oferta igual). A linha "Sem alteração" mostra "Igual à oferta gravada" e **é reenviada na
    confirmação** (`resendRow` do `useSpreadsheetImportWorkflow`): como a lista é substituída, o
    produto sairia da oferta se não voltasse. Oferta sem mudança não é regravada.
  - **Aviso "Sai da oferta: {SKU} · {nome}"** na primeira linha válida da oferta, para os produtos
    gravados que não estão na planilha (ou só em linhas com erro), e "{SKU} em {UF}" para a UF que sai
    de um produto. Não bloqueia.
  - A **API de entrada** usa o mesmo motor no modo padrão (`refuse`): o primeiro produto ou linha com
    problema recusa a oferta inteira ("443664: PR: 2X: o valor … maior que o da tabela em PR …").
    Cada item aceita `desconto` (como antes; vira a linha "Todas as UFs") ou `linhas[] { uf, desconto?,
    condicoes? }` — contrato e exemplos no OpenAPI (`public-api/openapi/spec.ts`).
  - **Tabela de preços** (alerta de oferta): aba de UF confere a linha que vale nela; aba TODAS, todas as
    linhas do produto (só o à vista).
  - Auditoria `ImportacaoOfertas` (criadas, atualizadas, `semAlteracao`, recusadas).

## Importação da tabela de preços

Item **Tabela de preços por UF** do menu "Importar" da lista de produtos (`PriceImportDialog`,
permissão `products.prices.import`, sensível): diálogo com as abas **Importar | Histórico** (troca de
passo animada).

- **Passo 1**: "A partir de" (`DatePicker`, hoje ou futuro; futuro = **agendada**) e o arquivo
  (react-dropzone). "Baixar modelo" (`GET .../price-imports/template`): colunas SKU, Nome (conferência)
  e uma por condição ativa (pelo nome), abas "TODAS" e "PR - Exemplo". O nome serve só para conferir
  na prévia (aceita também "Descrição", comum nas tabelas de preços de fornecedores, ou "Nome"); nunca é gravado e a
  tabela **não cria produto** — produto novo entra antes pela planilha de produtos.
- **Leitura no navegador** (`readPriceWorkbook`): todas as abas; em cada uma, o cabeçalho é a linha
  (até a 30ª) que tem a coluna **SKU ou CAI**, em qualquer coluna (ex.: linha 4, a
  partir da B). Vão para o servidor só as linhas abaixo dele, com o cabeçalho normalizado e o número
  da linha como o Excel mostra. Limite de 5.000 linhas somando as abas.
- **Regra** (`classifyPriceImport`, no servidor, em `validate` e de novo na confirmação):
  - UF = começo do nome da aba ("RS - TAB_OFC_ OUT_26" → RS); "TODAS" = Todas as UFs. Abas sem UF
    (ex.: "BASE DIN."), com UF repetida, sem SKU/CAI ou sem a coluna da condição base são
    **ignoradas** com o motivo.
  - Colunas casam com as condições ativas pelo **nome** (normalizado: "À vista / 28dd") ou pela
    chave (`6x`). As demais (custo, markup, preço mínimo, rentabilidade…) são listadas como
    ignoradas e **nunca gravadas**.
  - Valores numéricos ou texto brasileiro ("R$ 1.555,00"). A linha da tabela **substitui** o preço
    da UF a partir do dia: célula vazia numa parcelada = sem preço nela; a base é obrigatória.
    Célula **0** no à vista = **grátis** (ativo ou inativo, ZC-35). Célula **0** nas demais condições:
    produto ativo = linha com **erro** "Informe um preço maior que R$ 0,00 ou deixe vazio ("coluna")";
    produto inativo = sem preço nela (como antes). O alerta de oferta avisa quando o desconto em R$
    deixa o produto grátis na oferta com o novo preço (não bloqueia).
    Condição **sem coluna** na planilha (ex.: uma condição nova da empresa) **mantém** o valor da linha
    atual da UF (também as arquivadas); a prévia avisa "Sem coluna na planilha (mantém o preço atual
    da UF)".
  - Cada linha: **preço novo** (a UF não tinha preço próprio no dia), **atualiza**, **sem
    alteração** (igual ao que valeria no dia) ou **erro** (SKU em branco ou repetido na aba, valor
    inválido, sem preço base, produto não cadastrado — a tabela **não cria produto**). Linha sem SKU
    e sem preço (títulos, totais) é pulada.
  - **Alerta de oferta** (não bloqueia): oferta ativa que ainda vale no dia, com filial na UF
    da aba (ou para todas; a aba TODAS considera todas), cujo desconto em R$ ou preço promocional
    passa do novo preço à vista.
- **Prévia** (`PriceImportPreview`): cartão por UF com os totais e a caixa "Importar {UF}" (marcada
  quando há preço novo/alterado), abas ignoradas com o motivo, colunas ignoradas e a tabela da aba
  escolhida (até 200 linhas; valor novo, o anterior riscado quando muda, motivo/alerta). Confirmar
  (`POST .../price-imports` com `ufs`) grava só preço novo/alterado das UFs marcadas.
- **Gravação**: uma linha UF + dia por produto com `importacaoId` (mesma UF e dia substitui),
  `bulkWrite` filtrado por `companyId`. **Não muda a origem** do produto (a tag é de como ele foi
  cadastrado; a linha de preço mostra "importado" na aba Preços); registro em `product_imports`
  (arquivo, dia, UFs, totais, quem), auditoria `ImportacaoPrecos` (`IMPORTAR`), log e evento de
  catálogo (`products-updated`, `{ origem: "planilha" }`).
- **Histórico** (`GET .../price-imports`, 50 mais recentes): dia de início, situação calculada
  (**aplicada**, **agendada**, **cancelada**), UFs, arquivo, quem e quando, totais. Agendada tem
  "Cancelar importação" (confirmação; `DELETE .../price-imports/{id}`): tira dos produtos as linhas
  com aquele `importacaoId` (preço gravado depois na tela para o mesmo dia fica); já valendo → 422
  `PRICE_ALREADY_EFFECTIVE`; já cancelada → 422 `IMPORT_ALREADY_CANCELLED`. Auditoria
  `ImportacaoPrecos` (`ATUALIZAR`, agendada → cancelada).
- Outros erros: data passada → 422 `PRICE_DATE_IN_PAST`; nada a gravar nas UFs marcadas → 422
  `NOTHING_TO_IMPORT`.
- **Virada de vigência**: rotina interna `precos-virada-vigencia` (Crons, diária às 00:00, nasce
  ligada; `price-vigencia-job.ts`) publica `products-updated` (`{ origem: "vigencia" }`) para cada
  empresa com preço começando no dia, e as telas abertas refazem produtos e ofertas. Só avisa: o
  preço é calculado na leitura.

## Permissões

| Chave | Uso |
|---|---|
| `products.view` | Menu/tela Produtos, `GET /products`, `GET /products/{id}` |
| `products.edit` | Novo/editar/excluir produto, imagem, campos personalizados e preços por UF (`PUT`/`DELETE /products/{id}/prices`) |
| `products.import` (sensível) | Planilha de produtos |
| `products.prices.import` (sensível) | Tabela de preços: modelo, prévia, importar, histórico e cancelar agendada (`/products/price-imports/**`) |
| `offers.view` (escopo `filial`) | Menu/tela Ofertas, `GET /offers[/{id}]`, aba Ofertas do produto (`GET /products/{id}/offers`) |
| `offers.edit` (escopo `filial`) | Criar/editar/excluir oferta, interruptor, e pela tela do produto: nova oferta, incluir, desconto, tirar |
| `offers.import` (sensível) | Planilha de ofertas |

Bootstrap: Diretoria, Gerente e Vendedor recebem `products.view` e `offers.view`; editar e
importar ficam com o Administrador (coringa) até serem concedidos em Perfis. A migração
`products-and-offers` dá `products.view` a todo perfil salvo que já tinha `offers.view` (auditado)
e remove ofertas no formato antigo (`codigoExterno`, sem dados reais) e o índice antigo. A
migração `product-prices-import-permission` (uma vez) dá `products.prices.import` a quem tem
`products.import`.

## Testes

`__tests__/app/api/{offers,products,offers-import,quotes,product-prices,price-imports}.test.ts`,
`__tests__/features/products/{pricing,price-import,price-vigencia-job,price-rules,product-import}.test.ts`,
`__tests__/features/offers/offer-pricing.test.ts`, `__tests__/features/offers/{offer-lines,offer-lines-editor}.test.ts(x)`,
`__tests__/features/funnel/{quote-pricing,quote-conditions}.test.ts`, `__tests__/features/sales-agent/commerce-service.test.ts`,
`__tests__/features/campaigns/{campaign-offer-prices,offer-picker}.test.tsx`, `__tests__/app/api/campaigns.test.ts` (submissão com oferta sem preço),
`__tests__/features/products/{product-prices-ui,price-import-ui}.test.tsx`,
`__tests__/features/data-sources/offers-engine.test.ts`,
`__tests__/features/spreadsheet-import/workflow.test.tsx` (reenvio das linhas sem alteração na carga de ofertas),
`__tests__/features/offers/catalog-components.test.tsx`, `__tests__/features/offers/offer-header-fields.test.tsx`,
`__tests__/components/crm/toggle-card.test.tsx`, `__tests__/components/crm/search-picker.test.tsx`,
`__tests__/features/funnel/quote-editor.test.tsx`,
`__tests__/lib/db/products-and-offers-migration.test.ts`,
`__tests__/features/cadastros/list-filters-pages.test.tsx`.

## Abas com caminho próprio (ZC-27)

Na página do produto, as abas **Geral, Preços, Ofertas e Estoque** ficam no caminho (`/{empresa}/produtos/{id}/<aba>`, ZC-27); Estoque só existe com fonte de estoque (`stock.view`), o endereço antigo `?aba=` redireciona e a matriz de estoque abre o produto em `/estoque`. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
