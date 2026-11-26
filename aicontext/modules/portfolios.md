# Módulo: Carteiras — movimentação da carteira

Tela `/[slug]/carteiras` (menu **Vendas**, "Carteiras", depois de "Minha carteira") e as regras que
movimentam a carteira: transferência em lote, cobertura temporária, Devolução ao Bolsão e pedidos de
cliente pelo vendedor. Toda troca de dono passa por `setClientSeller` e entra no **Histórico da carteira**
(`clients.md`, "Dono do cliente e Histórico da carteira"). O painel por vendedor, desbalanceamento e
adesão ficam para uma entrega futura.

Código: `src/features/portfolios` (serviços, hooks, componentes, `utils/{return-rule,coverage,transfer-summary}.ts`
puras), modelos `PortfolioCoverage` (`portfolio_coverages`), `PortfolioRequest` (`portfolio_requests`) e
`PortfolioSettings` (`portfolio_settings`), rotas `/api/{slug}/portfolios/**`, `/api/{slug}/portfolio-requests/**`
e `/api/{slug}/settings/portfolio-return`.

## Escopo da tela

- `portfolios.view` + escopo de **filial** do grupo Carteiras (`managerBranches`/`portfoliosClientScope`):
  gerente vê os clientes e os vendedores das filiais dele; Diretoria (sem filial restrita) a empresa
  toda. A carteira não restringe a tela (o grupo só declara `filial`). Cliente fora das filiais → fora da
  lista e "fora_do_escopo" nas ações.
- Vendedores da tela (`GET /portfolios/sellers`, `listPortfolioSellers`): membros elegíveis para receber
  clientes (mesma regra da regra da carteira: perfil ativo, acesso à empresa, `conversations.take` e
  filial no escopo do Atendimento) cujo escopo cruza as filiais de quem gere.
- Filiais dos filtros: `GET /branches?para=portfolios`.

## Abas (no caminho `/{empresa}/carteiras/<aba>`, troca com `AnimatePresence mode="wait"`)

- **Clientes** (padrão): `GET /portfolios/clients` — busca, **Vendedor** (vários; "Sem vendedor" = `sem`, só
  com "Ver o Bolsão"), **Filial**, **Cidade**, **Situação de compra** e **Alerta** "Perto de voltar ao Bolsão"
  (só com a devolução ligada); filtros na URL (`usePortfoliosFilters`). Ordem por nome, rolagem infinita
  (`InfiniteRowList`). Itens com os selos "Provisório: {nome} até dd/mm" e "Volta ao Bolsão em {n} dias".
  Com `portfolios.transfer`: seleção (`useSelection`, "Selecionar todos os {n}" via `/portfolios/clients/ids`)
  e a barra de lote (`BulkAssignBar`, generalizada para clientes) **Transferir para…**.
  - **Comprou o produto** (último grupo dos filtros, `ProductPurchaseFilter`, marcado com
    `guideTarget("carteiras.clientes.comprou-produto")`): produtos do catálogo pelo `RuleProductsField` (até 50,
    busca por nome ou SKU em `GET /products/options`, que aceita `portfolios.view`) e, depois do primeiro produto
    (entrada animada), o período 3/6/12/24 meses (`OptionTabs` `size="xs"`, padrão 12). Na URL: `produtos` (csv) e
    `meses` (padrão omitido; só vai à API com produto). No servidor (`portfolio-clients-service`), o histórico de
    compras (`lastProductPurchases`, compras em **qualquer filial**, últimos N meses) vira `_id $in` no filtro
    — "Selecionar todos" (`/clients/ids`) segue o mesmo — e o escopo de filiais de quem vê continua valendo.
    Histórico fora do ar (sem fonte ou sem dados) com produto escolhido = ninguém (`_id $in []`); a resposta traz
    `historicoCompras: { disponivel, motivo }` e o seletor fica desligado com o motivo como dica
    (`PURCHASE_HISTORY_REASONS`). Com o filtro, cada item traz `compraProduto: { produto, em, mes } | null` (a compra
    mais recente entre os produtos) e a coluna "Última compra" vira **Compra do produto**: o nome do produto e
    `dd/mm/aaaa` (quando a fonte informa o dia) ou `mm/aaaa`; sem compra, "—". Sem resultado: "Nenhum cliente
    comprou esses produtos no período." com "Limpar filtros". Schema: `produtos` (ObjectIds, máx.
    `PURCHASE_RULE_PRODUCTS_MAX`) e `meses` (`PURCHASE_RULE_PERIODS`, padrão 12, "Período inválido"). Testes:
    `portfolio-product-filter.test.ts` e `portfolio-product-filter-ui.test.tsx`.
- **Coberturas**: ativas e agendadas (`GET /portfolios/coverages`), **Nova cobertura** e
  **Encerrar cobertura**/"Cancelar" (agendada), com `portfolios.coverage`.
- **Pendências {n}**: pedidos aguardando (com `portfolios.requests.decide`) — Aprovar / Recusar (motivo) /
  Atender — e os clientes perto de voltar ao Bolsão (100 mais próximos, com o total). `GET /portfolios/pending`.
- **Bolsão {n}** (só com "Ver o Bolsão"): o mesmo `BolsaoTab` da Minha carteira em modo `management` —
  filtro de filial (`filial_bolsao`), seleção com **Atribuir a…** (`portfolios.transfer`) e o modo
  "atendendo pedido" (`?pedido={id}`).

## Transferência em lote

- `POST /portfolios/transfer/preview` → `{ elegiveis, foraDaFilial, jaDoDestino, foraDoEscopo, origens, paraNome }`;
  a confirmação (`TransferDialog`) mostra "{n} clientes saem de {nome} e vão para {nome}" (uma origem) ou
  "{n} clientes vão para {nome}" e "{k} clientes de filial sem acesso de {nome} ficam de fora".
- `POST /portfolios/transfer` (blocos de até 200; a tela manda em blocos com progresso e junta o resumo):
  por cliente, `setClientSeller` (evento `transferencia` = "Transferido por {nome}"; sem dono antes,
  `atribuicao` = "Atribuído por {nome}"), `reassignOpenLeads` e as conversas: com responsável →
  `handOverConversation` (transferência do Atendimento sem checagem de permissão: não lidas, pílula,
  auditoria, tempo real, aviso pessoal, encerra o Agente Atendente); sem responsável → regra da carteira.
  Destino sem a filial do cliente → `fora_da_filial`. Auditoria `Carteira/TRANSFERIR` com os totais.
- Resposta otimista: as linhas trocam de vendedor (ou saem do Bolsão) na hora; falha volta com toast.

## Cobertura temporária

- `POST /portfolios/coverages` (`coverageInputSchema`): titular ≠ provisório, fim ≥ início ("A data fim
  deve ser igual ou posterior à data início"), início ≥ hoje (422 `COVERAGE_PAST`), os dois vendedores
  das filiais de quem gere (422 `SELLER_OUT_OF_SCOPE`), sem sobreposição do titular (409 `COVERAGE_OVERLAP`)
  nem de um vendedor que já está em outra cobertura no período (409 `COVERAGE_CHAIN`). Prévia
  (`/coverages/preview`): quantos clientes vão e quantos ficam fora (filial que o provisório não atende).
- **O dono não muda.** Durante o período:
  - escopo `carteira` do provisório inclui os titulares cobertos hoje (`coverage-scope.ts`, cache 30 s):
    ele vê e atende esses clientes nas filiais dele (ficha, Funil, Atendimento, Agenda);
  - Minha carteira do provisório mostra os clientes do titular (selo "Provisório…");
  - regra da carteira (`decideConversationOwner`): o provisório elegível recebe as conversas no lugar do
    titular (`coverageProvisorioFor`); também vale para o Agente Atendente (`portfolioSeller`);
  - assumir ou vender não tira o cliente do titular (`claimClientOnSale` ignora a venda do provisório do
    dono); a venda conta para quem fechou (responsável do lead).
- Início (criação com início hoje, depois da resposta, ou rotina `carteira-coberturas` às 00:05): conversas e
  leads em andamento com o titular passam ao provisório. Fim (data fim vencida ou "Encerrar cobertura",
  também depois da resposta): os que estão com o provisório voltam ao titular (só onde o titular é
  elegível). Cada conversa e cliente isolam o próprio erro e há orçamento de tempo (40 s);
  `transicoes.iniciadaEm`/`finalizadaEm` só são gravadas quando tudo passou — senão a rotina retoma (as
  gravações são condicionais, repetir é seguro). `inicioTentadoEm` marca início parcial, que o fim também
  devolve. Erro numa cobertura não interrompe as outras da execução. Agendada cancelada: `cancelada: true`, sem transições. Auditoria `Cobertura`
  (CRIAR, ENCERRAR/CANCELAR, EXECUTAR início/fim pelo sistema).

## Devolução ao Bolsão

- Configuração (Configurações › Carteira, `ReturnSettingsCard`, `GET/PUT /settings/portfolio-return`):
  ligada/desligada, dias sem contato (X) e dias de aviso (Y < X). Padrão: ligada, 90, 15. Auditoria
  `ConfiguracaoCarteira`.
- **Contato** (`touchClientContact`, `Client.carteiraContatoEm` com `$max`): mensagem de uma pessoa no
  Atendimento (qualquer pessoa, inclusive o provisório), venda no CRM (proposta aprovada ou conversão —
  `claimClientOnSale`), tarefa concluída no cliente; ganhar dono novo reinicia (= agora). A compra do ERP
  entra pela `ultimaCompraEm` na leitura: referência = maior entre as duas. Compromisso não tem
  "realizado" ainda; relato por voz/WhatsApp e Visitas entram no mesmo ponto quando existirem.
- Rotina diária `carteira-devolucao-bolsao` (03:00, ligada; mesmo motor no Docker e na Vercel), por
  empresa com a regra ligada:
  1. **referência inicial** dos clientes com dono sem `carteiraContatoEm`: último envio de uma pessoa,
     última tarefa concluída, última compra ou a entrada na carteira atual (Histórico), o mais recente,
     nunca antes do início da janela de aviso (hoje − (X − Y)); sem nenhuma data, a data da execução
     (piso da ativação). Assim, quem tem histórico antigo é avisado na ativação e só volta Y dias depois;
  2. **devolução** (≥ X dias): `setClientSeller(null, sistema, "sem_contato", { dias: X })` — Bolsão
     "Voltou de {nome} por falta de contato" e histórico "Voltou ao Bolsão por {X} dias sem contato" —,
     leads em andamento sem responsável e conversas com o ex-dono (ou o provisório dele) liberadas para a
     regra da carteira (vão ao Bolsão);
  3. **aviso** (janela X − Y, ainda sem `carteiraAviso`): marca e envia, no canal pessoal do dono, do
     provisório e dos gerentes da filial, "{cliente} volta ao Bolsão em {Y} dias sem contato" (um toast
     por pessoa; vários = "{n} clientes voltam ao Bolsão em breve"). Contato ou troca de dono limpam a marca.
  Em lotes com orçamento de 45 s; o que sobrar continua na próxima execução.
- Selos e filtros saem da leitura (`returnBadgeDays`, `warningFilter`): nada de "dias restantes" gravado.

## Prazo para vender cliente do Bolsão

- O cliente que **sai do Bolsão para uma vendedora** entra em teste: `setClientSeller` com o cliente sem dono e
  o evento `bolsao` (Assumir do Bolsão), `atribuicao` (atribuir conversa do Bolsão, "Atribuir a…" da aba Bolsão e
  atender "Pedir mais clientes") ou `pedido` (pedido aprovado de cliente do Bolsão) grava
  `Client.carteiraTeste { desde, ate, dias, diasAviso, avisadoEm }` com a configuração vigente (`newSaleTrial`,
  `utils/sale-trial.ts`; `ate` = início do dia de hoje + dias, em Brasília). Transferência de cliente com dono,
  importação, cadastro, edição, vínculo e venda **não** entram. Com a regra desligada, ninguém novo entra; quem já
  está em teste mantém a data (mudar o prazo também só vale para quem entrar depois).
- **Venda** (lead convertido ou proposta aprovada, `claimClientOnSale`) pela dona: o teste termina e o cliente
  segue a Devolução ao Bolsão normal. Qualquer troca de dono (inclusive a venda
  por outra vendedora, que passa o cliente para ela — `clients.md`, "Fechou a venda") encerra o teste.
- **Rotina** (`runSaleTrials`, `services/sale-trial-job.ts`, passo da `carteira-devolucao-bolsao` das 03:00, em toda
  empresa, mesmo com a Devolução desligada):
  1. prazo vencido → `setClientSeller(null, sistema, "sem_venda", { dias })`: Bolsão "Voltou de {nome} sem venda em
     {N} dias", histórico "Voltou ao Bolsão sem venda em {N} dias", leads em andamento sem responsável e conversas
     da ex-dona (ou do provisório dela) liberadas para a regra da carteira (`release-conversations.ts`);
  2. dentro dos dias de aviso e sem `avisadoEm` → marca e envia `portfolio-return-warning` com `motivo: "sem_venda"`
     à dona, ao provisório e aos gerentes da filial: "{cliente} volta ao Bolsão em {n} dias se não houver venda" (um
     toast por pessoa; vários = "{n} clientes voltam ao Bolsão em breve se não houver venda").
- **Selo** "Sem venda: volta ao Bolsão em {n} dias" (`semVendaVoltaEm`, todo o prazo) na Minha carteira e na tela
  Carteiras (`SaleTrialBadge`), calculado na leitura.
- Configuração em Configurações › Carteira (`settings.md`, "Prazo para vender cliente do Bolsão").

## Pedidos de carteira

| Tipo | Quem pede | Decide | Status |
|---|---|---|---|
| "Pedir para minha carteira" (ficha do cliente e menu do Bolsão da Minha carteira) | `clients.portfolio.request` + "Ver o Bolsão"; cliente no escopo; quem pede ≠ dono e elegível na filial (422) | gerente da filial do cliente (`portfolios.requests.decide`) | Aguardando aprovação → Aprovado / Recusado |
| "Pedir mais clientes" (topo e carteira vazia da Minha carteira) | `clients.portfolio.request_more`; motivo, quantidade (1–500) e cidades | gerente das filiais do vendedor | Aguardando → Atendido ("{n} clientes recebidos") / Recusado |

- Um pedido aguardando por cliente e um "Pedir mais" aguardando por vendedor (índices únicos parciais →
  409 `REQUEST_PENDING`, "Já existe um pedido aguardando aprovação para este cliente.").
- O dono atual é avisado (toast pessoal); o Bolsão mostra "Pedido por {nome} em análise".
- Aprovar transfere com o evento `pedido` ("Pedido aprovado por {nome}"); recusar exige motivo (10–500),
  visível para quem pediu. Pedido fora das filiais de quem decide → 404; já decidido → 409.
- Atender: Pendências → Bolsão filtrado pelas filiais do vendedor e cidades pedidas (`?pedido=`), faixa
  "Atendendo o pedido de {nome}", seleção e "Atribuir a {nome}" (`POST .../fulfill` em blocos, só clientes
  sem dono; evento `atribuicao`). O primeiro bloco com cliente marca Atendido; os seguintes somam.
- Painel "Pedir mais clientes" (`MyRequestsSheet`): formulário (se não há um aguardando) e "Meus pedidos"
  com status, motivo da recusa e "{n} clientes recebidos". Cidades: `GET /portfolio-requests/cities`.
- Auditoria `PedidoCarteira` (CRIAR, APROVAR, RECUSAR, ATENDER).

## Tempo real

- `portfolio-changed` (`{ kind }`) no canal da filial/`-all` depois de transferir, cobrir, decidir,
  devolver ou configurar; `usePortfoliosRealtime` refaz `["portfolios", slug]` e `["clients", slug]`.
- Canal pessoal: `portfolio-request-updated` (criado para o dono; aprovado/recusado/atendido para quem
  pediu) e `portfolio-return-warning`; `usePortfolioNotifications` (no `CompanyShell`) mostra os toasts.

## Permissões

| Ação | Chave |
|---|---|
| Ver a tela (menu, rota, APIs de leitura) | `portfolios.view` (grupo **Carteiras**, escopo `filial`) |
| Transferir em lote e atribuir do Bolsão | `portfolios.transfer` |
| Criar/encerrar coberturas | `portfolios.coverage` |
| Aprovar, recusar e atender pedidos | `portfolios.requests.decide` (atender também exige `portfolios.transfer`) |
| Pedir um cliente | `clients.portfolio.request` (exige `conversations.bolsao` — `PERMISSION_DEPENDENCIES`) |
| Pedir mais clientes | `clients.portfolio.request_more` |
| Alterar a Devolução ao Bolsão e o Prazo para vender cliente do Bolsão | `settings.portfolio.return` (sensível); ver: `settings.portfolio.view` |

Bootstrap: Gerente e Diretoria com o grupo Carteiras e os pedidos; Vendedor só "Pedir mais clientes"
(pedir um cliente exige "Ver o Bolsão", que o Vendedor de fábrica não tem); Diretoria também
`settings.portfolio.return` (grupo Configurações › Carteira). Migração `portfolio-movement` (uma vez,
auditada): tela para `gerente`/`diretoria`, "Pedir mais" a quem tem `clients.portfolio`, "Pedir um
cliente" a quem tem também `conversations.bolsao` e a configuração a quem tem `settings.portfolio.edit`.

## Visita como contato

O check-out de visita realizada chama `touchClientContact` com o horário real do check-out: conta como contato
para a Devolução ao Bolsão. Visita "Sem check-out" não conta. Ver `visits.md`.

## Abas com caminho próprio (ZC-27)

As abas **Clientes, Coberturas, Pendências e Bolsão** ficam no caminho (`/{empresa}/carteiras/<aba>`, ZC-27), com os filtros na query string; o endereço antigo `?aba=` redireciona para o caminho da aba. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
