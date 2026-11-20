# Cotações não fechadas (GO-DEV-968, issue #244)

Clientes que **receberam uma cotação e não fecharam**. A regra é uma só e vale em três lugares:
**Campanha › Segmento** (`campaigns.md`), **Públicos prontos** (`audience-presets.md`) e **Funil › Lista**
(`funnel.md`). O Dashboard › Resultados ficou para outra tarefa.

Código: `src/features/unclosed-quotes/` — `constants.ts`, `schemas.ts` (recortes em Zod), `utils/unclosed-quotes.ts`
(regra pura), `utils/unclosed-quotes-text.ts` (textos), `utils/unclosed-params.ts` (parâmetros planos `nc*` da
Lista), `services/unclosed-quotes-service.ts` (leitura), `components/UnclosedQuoteFields.tsx` e
`UnclosedPeriodField.tsx` (recortes na tela, os mesmos nos três lugares).

## O que é uma cotação não fechada

A cotação (`Quote`) precisa estar **aberta** (cancelada e aceita nunca contam; reabrir um lead Perdido já cancela as
cotações com origem `volta_etapa`, e isso não mudou), ter sido **enviada** e estar numa destas situações:

| Situação | Quando |
|---|---|
| **Perdida** | O lead está em Perdido e foi marcado depois do envio (`Lead.ultimaMovimentacaoEm` ≥ data do envio). Motivo = `Lead.motivoPerda`. |
| **Vencida** | A validade passou e o lead segue em andamento (Prospecção, Lead ou Venda quente). Sem nenhuma validade, **nunca** é Vencida: só conta se o lead for Perdido. |

Convertido e opt-out nunca têm cotação não fechada. Proposta reprovada com o lead em andamento não torna a
cotação Perdida: só conta se vencer.

- **Enviada**: há envio na cotação (`Quote.envios`) ou numa proposta ligada a ela (`Proposal.envios`, por
  `quoteId`). **Envio com status `falha` não conta** (a mensagem não chegou): mesma regra de `lastDelivered` do
  histórico de documentos. Data de envio = a do envio mais recente entre os dois tipos.
- **Validade**: se o envio mais recente é de **proposta**, vale o `validaAte` da proposta enviada por último que
  não foi substituída (sem nenhuma vigente enviada, o da última enviada). Senão, a conta da Lista
  (`quoteValidity`): prazo do último envio da cotação ou, sem prazo, o fim da oferta ativa mais próxima entre os
  itens (`quote-offer-end.ts`, compartilhado com `loadQuoteFacts`).
- **O cliente sai da visão** (por cotação): converteu uma cotação (`aceita` com `aceitaEm`, em qualquer lead)
  **depois** do envio; ou tem compra no `purchase_history` com `mes` igual ou posterior ao mês do envio
  (`AAAA-MM` em Brasília; o histórico é mensal, então comprar antes do dia do envio, no mesmo mês, também tira).
  Vale só a fonte e a carga ativas (`lastPurchaseMonths`). **Sem histórico de compras** a saída por compra não é
  aplicada, a conversão continua valendo e a tela avisa (painel do público e Lista).
- **Motivo "Outro"**: o diálogo de perda grava o texto livre no lugar de "Outro", então tudo que não for um dos
  quatro motivos fixos é "Outro" (`reasonKeyOf`).
- **Vários**: o cliente entra se **qualquer** cotação dele atende a **todos** os recortes ao mesmo tempo.

## Recortes (`unclosedQuoteFilterSchema`)

| Recorte | Valores | Regra |
|---|---|---|
| Período | Qualquer data · Últimos 30/60/90/180 dias · Entre datas | Sobre a data de envio (dia de Brasília). O atalho fica **relativo**: é resolvido no dia de cada cálculo (`resolveUnclosedFilter`), inclusive na campanha, até a aprovação congelar o público. "Entre datas": De ≤ Até ≤ hoje. |
| Situação | Perdida e/ou Vencida | Vazio vale as duas. |
| Motivo da perda | Um ou mais dos 5 motivos | Exige Perdida: com motivo, as Vencidas ficam de fora. |
| Produto cotado | Um ou mais produtos | Qualquer um (`itens.productId`); item antigo sem `productId` nunca casa, mas a cotação vale nos outros recortes. |
| Valor | De/até em R$ | Sobre `Quote.total`, extremos inclusos. |

O schema recusa a combinação contraditória **motivo + só Vencida** ("Motivo da perda só vale para cotações Perdidas"); na tela,
ficar só com Vencida marcada solta os motivos escolhidos. Na Lista, os parâmetros `nc*` passam pelo **mesmo schema**
(`refineUnclosedParams` em `funnel/schemas.ts`, na consulta, na seleção em lote e na exportação): datas completas,
De ≤ Até ≤ hoje e valor De ≤ Até devolvem 400 com a mensagem, como no Segmento e no público pronto; sem "Não fechada"
os `nc*` soltos no endereço são ignorados. Na tela, enquanto os recortes estão incompletos ou contraditórios (ex.: "Entre
datas" sem a data Até, valor De maior que Até) a Lista **não consulta** (`unclosedParamsIssue`, mesmo schema), mantém o
que já estava na tela, desabilita Exportar e mostra o aviso com a mensagem do campo em vez do "tentar novamente".

Filtro ligado sem recortes = todos os clientes com cotação não fechada, em qualquer data. Ligado é um **objeto**;
sem recortes ele é `{ periodo: null }` (um `{}` sumiria no `minimize` do Mongoose e desligaria o filtro:
`Campaign.segmento.filtros.cotacaoNaoFechada` tem um setter que garante isso).

## Leitura (`loadUnclosedQuotes`)

Uma passada por empresa, sem laço por cliente: propostas com envio → cotações abertas (com envio ou com proposta
enviada) → leads → fim das ofertas → conversões e último mês de compra dos clientes que sobraram. Sempre por
`companyId`; o escopo de quem consulta é de quem chama (carteira/filial no público da campanha, `leadScopeFilter`
na Lista). Quem consome aplica os recortes: `clientsMatching` (clientes, Segmento) e `quotesByLead` (leads, Lista).
Desempenho: o índice `{ companyId, status, clientId }` em `quotes` (migração `unclosed-quotes-index`, criado
explicitamente porque o autoIndex não roda) atende às abertas da empresa e às aceitas por cliente.
`companyHasSentQuote` diz se a empresa já enviou alguma cotação (disponibilidade do público pronto).

## Quem vê

Os mesmos de cada tela, **sem permissão nova**: público da campanha (`campaigns.edit`, escopo de filial e
carteira), públicos prontos e Funil (`funnel.view`, escopo de filial e carteira).

## Testes

`__tests__/features/unclosed-quotes/` (regra pura, leitura com envio/validade/saída, schema e parâmetros,
campos na tela, persistência na campanha), `__tests__/features/campaigns/audience-unclosed-quotes.test.ts`,
`__tests__/features/audience-presets/audience-presets.test.ts`, `__tests__/app/api/leads-table.test.ts` e
`__tests__/features/funnel/funnel-list-ui.test.tsx`.
