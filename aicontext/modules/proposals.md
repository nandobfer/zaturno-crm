# Módulo: Propostas

Proposta comercial em PDF gerada no próprio CRM a partir de uma **cotação aberta** do lead, com um
**modelo** da empresa (imagem do topo, texto com variáveis, validade e pagamento), e enviada pelo
**WhatsApp** do cliente, pela conversa do atendimento. O vendedor registra a **resposta do cliente**
(aceita pela conversão do lead, recusada com motivo). Telas: seção **Propostas** na ficha do
cliente (`/[slug]/funil/{clienteId}`) e no painel do cliente do Atendimento (ver
`conversations.md`), e aba **Vendas** em `/[slug]/configuracoes`. Este arquivo descreve o
comportamento implementado.

## Onde fica

| Parte | Caminho |
|---|---|
| Modelos (Mongo) | `src/lib/db/models/ProposalTemplate.ts` (coleção `proposal_templates`), `Proposal.ts` (`proposals`), `Counter.ts` (`counters`, numeração) |
| Regras | `src/features/proposals/services/{proposal-template-access,proposal-template-service,proposal-service,proposal-send-service,proposal-revalidation,proposal-dto}.ts` |
| Estado e ações (puros) | `src/features/proposals/utils/{proposal-state,proposal-actions,proposal-text,send-draft}.ts` |
| PDF | `src/features/proposals/pdf/{ProposalDocument.tsx,render-proposal-pdf.ts}` (`@react-pdf/renderer`, só servidor; `serverExternalPackages` no `next.config.ts`; as rotas de proposta e de cotação estão em `PDF_ROUTES`, que leva as fontes do pdfkit ao standalone, ver `reports.md`) |
| Schemas | `src/features/proposals/schemas.ts` (API e formulários) |
| UI da ficha | `src/features/proposals/components/{ProposalsSection,ProposalRow,ProposalBadges,ProposalPreview,RevalidationDialog}.tsx`, `wizard/*`, `send/*` |
| UI das Configurações | `src/features/proposals/components/settings/*` |
| Hooks | `src/features/proposals/hooks/{useProposals,useProposalTemplates,useProposalTemplateEditor,useProposalWizard,useProposalSendOptions}.ts` |
| APIs | `src/app/api/[slug]/leads/[id]/proposals/**`, `src/app/api/[slug]/settings/proposal-templates/**` |

A interface foi feita com os componentes base do repositório (`src/components/ui`, `wizard`,
`feedback`, `motion`) e extensões por composição (`ConfirmDialog`, `StatusBadge`,
`ImageDropzone`, `PriceChange`, `MoneyInput` com mínimo). Nenhum arquivo importa `references/`; os
componentes vêm só do repositório, inclusive o Design System Zaturno em `src/components/zaturno`
(teste `__tests__/app/no-exploratory-ui.test.ts`).

## Modelos de proposta (Configurações › Vendas)

- Campos: nome (até 80), **categoria** (`categoryId`, obrigatória), **filial** (`filialId`; `null`
  = todas as filiais), **imagem do topo** (PNG/JPG até 2 MB, S3 em
  `companies/{id}/proposal-templates/{id}/`) e **texto padrão** (até 5.000 caracteres, precisa da
  variável Itens). **Validade e condições de pagamento não ficam no modelo** (decisão D1): são
  informadas, obrigatórias, em cada proposta. Os modelos antigos guardam `validadeDias`/`pagamento`
  sem uso (sem migração).
- **Variáveis** (`PROPOSAL_VARIABLES`), escolhidas no editor pelo **`SourcePicker` na variação
  reduzida** (`variable-sources.ts`), que insere `{{chave}}` na posição do cursor. Origens (D2): as
  das variáveis de template das campanhas que fazem sentido numa proposta, com os mesmos rótulos e
  ícones (`CAMPAIGN_CATALOG`) — **Cliente** (`cliente.nome` razão social, `cliente.nomeFantasia`,
  `cliente.documento`, `cliente.cidade`, `cliente.uf`), **Contato** (`contato.nome`,
  `contato.primeiroNome`), **Responsável** (`responsavel.vendedor` = responsável do lead ou vendedor
  do cliente, `filial.nome`), **Empresa** (`empresa.nome`) — e o grupo **Proposta**
  (`proposta.numero`, `itens`, `total`, `economia`, `pagamento`, `validade`, `data`,
  `vendedor.nome/telefone/email` = quem gera). Campanha, Oferta e Texto livre ficam de fora. As
  chaves antigas continuam valendo nos modelos já salvos. `{{itens}}` numa linha sozinha vira a
  tabela de itens (inserida em linha própria); linha que só tinha variável vazia some; variável
  desconhecida fica como foi escrita.
- **Quem gerencia** (`proposal-template-access.ts`, escopo `filial` do grupo `configuracoes-vendas`):
  - leitura (`settings.sales.view`): escopo global vê todos; restrito vê os de "Todas as filiais" e
    os das suas filiais;
  - edição (`settings.sales.edit`): modelo de uma filial exige a filial no escopo (o responsável da
    filial); modelo de "Todas as filiais" exige escopo global; trocar a filial exige poder editar a
    de destino. Fora do escopo → 403 `TEMPLATE_OUT_OF_SCOPE`; filial de outra empresa → 422.
- Tela (`SalesSettingsTab`, aba **Vendas** — o nome da aba não muda, D6): filtro por categoria,
  botão **Categorias** (só para quem gerencia, ver abaixo), lista à esquerda (filial em selo,
  "Somente leitura", última alteração) e editor à direita com prévia ao vivo sobre uma **cotação de
  exemplo** (rotulada; validade e pagamento de exemplo). Imagem pelo `ImageDropzone` (sobe ao salvar, remover
  pede confirmação); excluir com `ConfirmDialog` (propostas já emitidas não mudam). Trocar de modelo
  com alterações não salvas pede confirmação. Tempo real: `proposal-templates-updated` refaz a
  lista. Toda mutação gera auditoria `ModeloProposta` (antes/depois). Falha do storage → 503
  `TEMPLATE_IMAGE_UNAVAILABLE` (detalhe só no log).

## Categorias dos modelos (RN-036 a RN-039; `proposal-category-service.ts`)

- `ProposalCategory` (`proposal_categories`): **nome** no plural ("Orçamentos", até 40, único na
  empresa sem diferença de acento e maiúsculas — `nomeNormalizado`), **título** do documento no
  singular ("Orçamento") e **artigo** (`a`/`o`). Toda empresa tem ao menos uma: "Propostas"
  (título "Proposta", artigo "a") é criada quando não há nenhuma (`ensureDefaultCategory`).
- Criar, renomear e excluir exigem `settings.sales.edit` com **escopo global** (403
  `CATEGORY_FORBIDDEN`); nome repetido → 422 `CATEGORY_DUPLICATED`; categoria com modelos → 409
  `CATEGORY_HAS_TEMPLATES`; a última → 409 `CATEGORY_LAST`. Auditoria `CategoriaProposta`.
  Tela: `ProposalCategoriesDialog`.
- A proposta **congela** a categoria (`categoria: { nome, titulo, artigo }`): o PDF e a tela
  mostram "{Título} nº 000124", o arquivo é `{Título sem acento}-{numero}-v{versao}.pdf`
  (`Orcamento-000124-v1.pdf`) e selos, ações e mensagens concordam com o artigo (`inGender`:
  "Enviado", "Reprovado", "marcado como aprovado"). Renomear a categoria não muda propostas já
  geradas; propostas anteriores às categorias são lidas como "Proposta".
- O assistente lista os modelos pela ordem das categorias (dentro de cada uma, os da filial do
  cliente antes dos de todas).
- Migração `proposal-categories` (idempotente): coloca os modelos sem categoria na primeira
  categoria da empresa e renomeia os resultados antigos (`aceita`/`recusada` →
  `aprovada`/`reprovada`).

## Janela das ofertas (D3; `quote-offers.ts`, `utils/offer-window.ts`)

- A cotação e a proposta **só valem até o fim da oferta mais próxima** entre os itens. Ao gerar a
  proposta, ao enviar a proposta e ao enviar a cotação, o servidor confere cada item com oferta
  contra a oferta atual (ativa, sem fim no passado, ainda válida para a **filial da venda da
  cotação** e com o produto):
  - oferta encerrada → 422 `OFFER_ENDED` (`details.itens`): "A oferta deste item terminou: … .
    Atualize o preço ou remova o produto para continuar.";
  - validade/prazo além do fim → 422 `VALIDITY_EXCEEDS_OFFER` (`details.maxDias`, `ate`,
    `ofertaNome`): "A validade máxima desta proposta é de N dias (até DD/MM/AAAA), quando termina
    a oferta X de Y. Reduza o prazo, atualize o preço ou remova o produto."
- Itens sem oferta (preço de tabela) e ofertas sem data de fim não limitam o prazo.
- A filial é sempre a **da venda gravada na cotação** (`filialVenda`, a mesma que a precificou;
  `quoteBranchId`), em todos os caminhos: envio da cotação, geração e envio da proposta, "Atualizar
  preços" e revalidação. A filial do cliente (ou a gravada na proposta) só vale para cotações
  antigas, sem filial da venda. As funções de `quote-offers.ts` exigem `filialVenda` no tipo
  (`QuoteForOffers`): consulta que não traga o campo não compila.
- Na tela, o `OfferWindowAlert` mostra o bloqueio com as **três saídas**: **Atualizar preços**
  (`QuoteRepriceDialog`: antes e depois de cada item; ver `funnel.md`), **Remover produto** (abre o
  editor da cotação) e **Ajustar para N dias** (preenche o prazo com o máximo).

## Emissão (ficha do cliente)

- Seção **Propostas** (abaixo de Cotações; some sem `proposals.view`): lista com número e versão,
  situação de entrega (Emitida, Enviada, Entregue, Lida) e os **selos** calculados (Substituída,
  Cancelada, Vencida, Desatualizada, Aprovada, Reprovada — `proposalFlags`; "Vencida" some quando
  há resultado), modelo, validade, a linha do resultado (quem, quando, "pelo funil", motivo) e o
  último envio. Mostra **1 versão** e "Ver mais (+N)"; expandida, até 3 sem rolagem e, acima
  disso, rolagem interna (`ExpandableList`, D5). Ações no menu (`proposalRowActions`): **Abrir
  PDF** e **Baixar PDF** (URL assinada; aba aberta no clique), **Enviar** (só a versão vigente:
  não substituída, cancelada, vencida nem reprovada), **Gerar nova versão** (versão atual vencida,
  desatualizada ou reprovada, com cotação aberta), **Marcar como aprovada**, **Marcar como
  reprovada** e **Desfazer resultado**. Envio com falha mostra o aviso com **Reenviar**. Lead
  **perdido**: só abrir e baixar (RN-052).
- **"Nova proposta"** (seção) ou **"Gerar proposta"** (cartão da cotação) abrem o assistente
  (`WizardStepper`, uma sessão por abertura; fechar com alterações pede confirmação):
  1. **Cotação e modelo**: cotações abertas com itens (com alerta de crédito) e os modelos da filial
     do cliente (primeiro) e de todas as filiais. Os **modelos seguem a filial do cliente** (são a
     apresentação comercial para ele), mesmo quando a cotação vende por outra filial; preços,
     ofertas e a filial impressa seguem a **filial da venda** da cotação. Cotação que já tem proposta avisa que esta será a
     versão seguinte;
  2. **Texto e condições**: começa com o texto do modelo; **validade (1–365 dias) e condições de
     pagamento (até 300) são obrigatórias** e valem só para esta proposta; a validade mostra o
     máximo pela janela das ofertas e o `OfferWindowAlert` com as saídas; prévia ao vivo com a
     cotação, o cliente reais e o título da categoria. A filial da prévia é a da venda da cotação
     escolhida, como no PDF (`.../proposals/context?quoteId=`; sem cotação ou cotação antiga: a do
     cliente). Bloqueio do servidor pelas ofertas volta o
     assistente para esta etapa;
  3. **Envio** (com `proposals.send`): ver "Envio pelo WhatsApp". **"Só gerar o PDF"** emite sem enviar.
- `POST /api/{slug}/leads/{id}/proposals` (`emitProposal`): cotação do lead **aberta** com itens
  (409 `QUOTE_CLOSED`/`QUOTE_EMPTY`), lead não perdido (409 `LEAD_LOST_READ_ONLY`), modelo
  disponível para a filial do cliente (404 `TEMPLATE_NOT_AVAILABLE`), validade dentro da janela das
  ofertas (422 `OFFER_ENDED`/`VALIDITY_EXCEEDS_OFFER`), lead com cliente (409
  `LEAD_WITHOUT_CLIENT`). Congela itens (com oferta e preço de tabela), total,
  economia, texto, validade (`validaAte` = agora + dias), pagamento e as **variáveis** (contato
  escolhido ou o principal; vendedor = quem gera). Gera o PDF na hora (sem fila) e grava no S3 em
  `companies/{id}/proposals/{proposalId}/{Título}-{numero}-v{versao}.pdf` (com tamanho e SHA-256).
  Falha ao gerar ou guardar → 503 `PROPOSAL_FILE_UNAVAILABLE` (mensagem acionável; detalhe no log).
- **Revalidação de preços** (RN-019, `proposal-revalidation.ts`): quando a versão atual da cotação
  está **vencida**, a nova versão confere cada item contra o preço de entrada vigente (melhor
  oferta cotável da filial da venda da cotação, com a UF dela, ou tabela). Item abaixo do vigente sobe para ele (motivo
  "Oferta encerrada", "Oferta alterada" ou "Preço de tabela alterado"). Sem `confirmarPrecos`, a
  emissão responde 409 `PRICES_CHANGED` com o antes e depois em `details`; a tela mostra o
  `RevalidationDialog` e, confirmado, a cotação é atualizada (auditada) e a versão é gerada.
  `GET .../proposals/revalidation?quoteId=` devolve a mesma prévia para o aviso da etapa 1.
- **Numeração**: 6 dígitos, sequencial por empresa (`counters`, `proposal:{companyId}`, atômico).
  Gerar de novo a partir da **mesma cotação** mantém o número e cria a **versão seguinte**; as
  anteriores ganham `substituidaEm` e continuam guardadas como foram enviadas.
- O PDF (`ProposalDocument`, layout próprio do CRM): imagem do topo **no canto superior esquerdo,
  dentro da margem, com altura máxima de 68 pt (40% da faixa antiga) e a proporção original**
  (`image-size.ts` lê as dimensões do PNG/JPG; nunca amplia; a prévia da tela usa a faixa
  `aspect-[8/1]` com `object-contain object-left-top`), cabeçalho com "{Título} nº", versão,
  empresa · filial e data de emissão, texto em blocos, tabela de itens (cabeçalho na cor da marca,
  linhas zebradas, oferta e preço "de" quando houver), barra de total na **cor da marca** do
  cadastro (cor inválida → grafite), economia, rodapé fixo com empresa · filial, validade e
  "Página X de Y".
- Auditoria `Proposta` `EMITIR`; tempo real `lead-updated` (a ficha refaz cotações e propostas).

## Estado calculado (`proposal-state.ts`)

- **Substituída**: há versão mais nova da mesma cotação. **Cancelada**: a cotação de origem foi
  cancelada (`canceladaEm`, gravado pelo cancelamento da cotação). **Vencida**: `validaAte` passou.
  **Desatualizada**: versão atual de cotação aberta cujos itens mudaram depois da geração
  (`itensAlteradosEm` > criação). **Aprovada/Reprovada**: `resposta.situacao` (valores antigos
  `aceita`/`recusada` são lidos como aprovada/reprovada — `responseStatusOf`).
- Bloqueio de envio (`sendBlockOf`), em ordem: substituída → `PROPOSAL_REPLACED`; cancelada →
  `PROPOSAL_CANCELLED`; reprovada → `PROPOSAL_REJECTED`; vencida → `PROPOSAL_EXPIRED` ("A proposta
  nº X venceu em DD/MM/AAAA. Gere uma nova versão para enviar."); desatualizada sem
  `confirmarDesatualizada` → `PROPOSAL_OUTDATED` (a tela pede confirmação e reenvia com ela).

## Resultado da proposta (RN-022, RN-040, RN-041)

- Resultados: **Aguardando cliente**, **Aprovada** e **Reprovada** (com motivo da lista de perda do
  funil ou "Outro" descrito). `POST .../proposals/{proposalId}/result` (`proposalResultSchema`)
  registra ou **troca** o resultado; `DELETE` **desfaz** (volta para Aguardando cliente). Só na
  versão vigente (não substituída nem cancelada), **inclusive vencida** (sem mudar a validade nem
  liberar o envio); senão 409 `PROPOSAL_NOT_RESPONDABLE`. Grava quem, quando e `origem: manual`;
  auditoria `Proposta` `RESPONDER` com antes e depois. Resposta otimista com reversão
  (`useProposalResult`).
- **Aprovar só registra**: não converte o lead nem muda a cotação. **Fechou a venda**: com
  cliente sem dono, o responsável da proposta (senão o do lead) vira o dono do cliente; cliente com
  dono não muda e desfazer não o devolve ao Bolsão (`clients.md`). Reprovar mantém a cotação
  aberta e bloqueia o reenvio desta versão (oferece "Gerar nova versão").
- **Pelo funil** (`lead-quote-rules.ts`, `origem: funil`; nunca muda resultado já registrado):
  - **conversão**: a proposta vigente da cotação aceita que aguardava o cliente fica Aprovada;
  - **marcar como Perdido**: as propostas vigentes que aguardavam o cliente ficam Reprovadas com o
    motivo da perda (CA-062).
- Desfazer não reverte conversão nem perda do lead.

## Histórico na página do cliente (cotações, canceladas e tabela)

Aba **Cotações e propostas** da página do cliente (`/[slug]/clientes/{clienteId}?aba=historico`;
ver `clients.md`). Arquivos: `services/client-document-history.ts`, `utils/client-history.ts`,
`hooks/{useClientProposals,useClientHistoryView,useDocumentPdf}.ts`, `components/client-history/*` e,
para a configuração das canceladas, `src/features/sales-settings/*`. Referência visual: a lista de
Oportunidades do Classificador (`ListFilters`, `CadastroTableCard`, tabela em grid).

- **API** `GET /api/{slug}/clients/{id}/documents` (`clients.view` + `proposals.view` **ou**
  `quotes.view`; sem as duas, 403): `findScopedClient` (fora da carteira/filial ou de outra empresa →
  404 genérica). As **cotações** vêm só com `quotes.view`, dos leads do cliente no escopo de
  cotações (`leadScopeFilter(ctx, "quotes.view")`); as **propostas** só com `proposals.view`, dos
  leads no escopo de propostas — filial e carteira como no funil, de **todos** esses leads (inclusive
  de anos anteriores). Uma lista única com `tipo: "cotacao" | "proposta"` (`ClientDocumentDto`).
  Índices `{ companyId, clientId, createdAt }` em `proposals` (migração `proposal-client-index`) e
  em `quotes` (migração `client-history-indexes`).
  - **Campos da tabela** (`ClientDocumentRowFields`, nos dois tipos): `documentoKey` (agrupa as
    versões: `proposta:{quoteId}`; `cotacao:{id}`), `filialNome` (cotação: filial da venda, antiga =
    a do cliente; proposta: a filial gravada nela), `enviadaEm` (último envio que chegou ou está
    chegando — envio com falha não conta; `null` = nunca enviado), `vencimento` (proposta:
    `validaAte`; cotação: a validade do último envio; sem envio, `null`), `responsavelNome` (quem fez
    o último envio; sem envio, quem criou; "Agente Atendente" quando foi o agente) e `naoEnviada`.
  - **Cotação** (`ClientQuoteDto`): código (antigas sem código: `quoteLabel`), **situação** —
    Aguardando (aberta), Aprovada (aceita), **Reprovada** (aberta de lead **Perdido**, com o motivo
    da perda; lead reaberto volta a Aguardando) e Cancelada —, "Montada pelo agente", total (na
    aceita, só os itens aceitos), quantidade de itens, `ultimoEnvio` (o que chegou ao cliente: o PDF
    dele é o do modal) e quem criou.
  - **Proposta** (`ClientProposalDto`): o `ProposalDto` (mesmo estado calculado da ficha) com o
    `leadId` e, cancelada, o código da cotação de origem e a causa do cancelamento dela.
  - **Causa do cancelamento** (`DocumentCancellationDto`, da cotação e das propostas ligadas):
    origem (`conversao`, `volta_etapa`, `manual`; `null` em dados antigos), data, quem
    (`canceladaPor`), etapa (`canceladaEtapa`) e, na conversão, o código da cotação **aceita** do
    mesmo lead — só quando o lead está no escopo de cotações de quem vê.
- **Cards** (`ProposalSummaryCards`; cliente inteiro, os filtros não mudam): **Vigentes** (cotação
  não cancelada; proposta na versão mais recente com a cotação de origem não cancelada);
  **Aprovadas** (cotações aceitas + propostas vigentes aprovadas, com o valor aprovado);
  **Reprovadas** (propostas vigentes reprovadas + cotações abertas de lead Perdido); **Aguardando
  cliente** (cotações abertas de lead não perdido + propostas vigentes sem resultado); e
  **Canceladas** (só com a configuração efetiva ligada: a última versão de cada documento; legenda
  "N cotações · M propostas"). Números animados. A **contagem da aba** (`historyCount`) soma só as
  vigentes, nunca as canceladas.
- **Canceladas: exibição configurável.** Efetiva = **preferência do usuário ?? padrão da empresa**
  (`GET /api/{slug}/me/preferences/client-history` → `{ empresa, usuario, efetiva }`).
  - Padrão da empresa: Configurações › Vendas (ver `settings.md`), ligado por padrão.
  - Preferência do usuário: switch **"Mostrar canceladas"** (`ShowCancelledToggle`) na **linha das
    abas**, à direita, só com a aba "Cotações e propostas" (entra e sai animado). Gravada no servidor
    por usuário e empresa (`user_preferences`): valor diferente do padrão da empresa grava (`PUT`);
    o mesmo valor apaga a preferência (`DELETE`) e a pessoa volta a seguir a empresa, inclusive nas
    mudanças futuras. Resposta otimista; falha volta o switch e mostra toast.
  - Ligada: as canceladas aparecem, com o card **Canceladas** e a opção **Canceladas** do filtro.
    Desligada: nada cancelado aparece nem conta (`visibleHistory`); só com canceladas, a aba mostra
    "Só há documentos cancelados.".
- **Status único** (`documentStatus`), por prioridade: **Cancelada > Substituída > Aprovada >
  Reprovada > Vencida > Aguardando cliente** (proposta: Vencida só sem resultado; cotação aberta com
  a validade do último envio no passado também é Vencida). Chip `StatusBadge` no gênero do documento;
  chips menores: **Desatualizada** (só a vigente) e **Não enviada** (o antigo "Emitida"). O chip
  Cancelada tem dica com a causa (`cancellationHint`: "Cancelada com a cotação COT-000002 · Cancelada
  na conversão com a COT-000001 em 20/10/2026", "Cancelada ao voltar o lead para {etapa} em …",
  "Cancelada por {nome} em …"; dados antigos: "Cancelada manualmente em …", "Cancelada em …").
- **Tabela** (`ClientHistoryTable`/`ClientHistoryRow`, em `CadastroTableCard`), 25 linhas por página
  (`ListPagination`; página na URL, `pagina`), pela data de envio (ou criação) decrescente:
  - Colunas: **Proposta/Cotação** ("Cotação COT-000001" ou "Proposta nº 000124 · v2"; "Montada pelo
    agente"), **Filial**, **Data de envio** (sem envio, a de criação com "Criada em"),
    **Vencimento**, **Vendedor/Atendente**, **Status** e as ações.
  - **Versões agrupadas** (`groupVersions`): uma linha por cotação e por documento de proposta (a
    versão mais recente). O chevron abre/fecha as versões anteriores abaixo (recuadas, animadas);
    **"Expandir todas as versões"** (só com alguma proposta de várias versões; não fica salvo) abre
    todas. As versões abertas não contam nas 25.
  - **Clicar na linha** (ou Enter) leva ao funil (`/[slug]/funil/{clienteId}`, `funnel.view`; sem ela,
    a linha não é clicável). Chevron e ações não navegam.
  - **Visualizar PDF** abre o `DocumentPdfDialog` (iframe, esqueleto, erro com "Tentar de novo" e
    "Baixar"): proposta = URL assinada do PDF gerado; cotação enviada = o PDF como o cliente recebeu
    (`.../quotes/{quoteId}/sends/{sendId}/pdf`); cotação nunca enviada = o PDF atual gerado na hora
    (`.../quotes/{quoteId}/pdf?inline=1`, basta `quotes.view`; baixado como `blob:` para tratar o
    erro). Documento não enviado mostra o aviso "Esta cotação ainda não foi enviada ao cliente."
    (proposta: no gênero da categoria).
  - **Baixar PDF** direto: proposta pela URL assinada (`?download=1`); cotação, o PDF atual
    (`.../quotes/{quoteId}/pdf`, `quotes.send`; sem ela ou sem itens, o botão some).
  - Sem ações de resultado: aprovar, reprovar, desfazer, aceitar, cancelar, gerar e enviar ficam no
    funil.
- **Filtros** (`ClientHistoryFilters`, `ListFilters`; na URL, padrões fora dela; trocar um filtro
  volta à página 1; `effectiveFilters`/`filterGroups`):
  - **Categoria** (`categoria=propostas|cotacoes`; Todas): `OptionTabs`, só para quem vê cotações e
    propostas.
  - **Status** (`status=aguardando,aprovadas,reprovadas,vencidas,substituidas,canceladas`; Todas):
    multiselect (`CadastroMultiSelect`) pelo status único; Canceladas só com a configuração ligada.
    Os filtros valem pela versão mais recente; com **Substituídas**, entram também os grupos com
    versão anterior substituída, já abertos.
  - **Data de envio** (`envioDe`/`envioAte`; sem envio, a de criação) e **Data de vencimento**
    (`vencDe`/`vencAte`; sem vencimento sai): período (`PresetDateRangeFilter`), dias locais inclusivos.
  - Links antigos: `tipo` vira `categoria`; `situacao`/`resultado` viram `status`
    (`migrateLegacyFilters`) e saem da URL na próxima troca.
  - Filtro sem resultado: "Nenhum documento com estes filtros." com **Limpar filtros**.
- **Tempo real:** `lead-updated` e `lead-moved` refazem o histórico; `sales-settings-updated` refaz
  a configuração efetiva (`useClientProposalsRealtime`).
- **Estados:** esqueleto; "Não foi possível carregar o histórico." com tentar de novo; sem
  documentos, "Nenhuma proposta ou cotação enviada" com **Ver no funil** (cliente com lead e
  `funnel.view`).

## Envio pelo WhatsApp

- Sempre pela **conversa do contato** (`ensureContactConversation` + `sendMessage` do atendimento):
  valem os mesmos guardas (conversa assumida por outro, opt-out, contato sem WhatsApp) e as
  permissões do atendimento (`conversations.reply` para documento, `conversations.send_template`
  para template) além de `proposals.send`. A mensagem aparece na conversa.
- **Número de envio (ZC-37)**, o mesmo para propostas e cotações (`documentNumberFor`,
  `sales-settings/services/document-sending-service.ts`, configurado em Configurações › Vendas › Envio pelo
  WhatsApp): com a regra `conversa_recente` (padrão), a conversa mais recente do contato num número **ativo**; sem
  nenhuma (ou com `numero_configurado`), o número configurado, criando a conversa nele. Número configurado ausente,
  desativado ou removido → 409 `DOCUMENT_SENDING_NUMBER_UNAVAILABLE` com o motivo e "Ajuste em Configurações ›
  Vendas › Envio pelo WhatsApp." (o contato aparece bloqueado com esse texto). Os modelos de mensagem são os da WABA
  desse número (`whatsappNumberId` em cada destinatário).
- O PDF é **copiado** para a pasta da conversa (o envio de mídia só aceita arquivos da conversa,
  `isConversationMediaKey`) e vai por URL assinada do storage.
- **Janela de 24 h aberta**: mensagem `media`/`document` com o nome do arquivo e a mensagem
  (padrão "Olá, {nome}! Segue a proposta nº X, válida até DD/MM/AAAA.", editável até 1.024
  caracteres). No assistente, enquanto não for editada, a mensagem padrão acompanha a validade
  digitada (o nº só aparece em nova versão, pois a v1 ainda não tem número). Em "Gerar e enviar",
  ela é refeita com o **número e a `validaAte` gravados** na proposta, iguais ao PDF e à ficha.
  Uma mensagem editada sai como está. No "Reenviar", a mensagem padrão usa os dados da proposta
  gravada (`useProposalSendOptions`, `defaultCaption`).
- **Janela fechada**: exige **modelo de mensagem aprovado com documento no cabeçalho**
  (`header.format = DOCUMENT`); o PDF entra no cabeçalho e o vendedor preenche as variáveis. Sem
  modelo → 409 `WINDOW_CLOSED_TEMPLATE_REQUIRED`; modelo sem documento → 422
  `TEMPLATE_NEEDS_DOCUMENT`. Sem nenhum modelo assim, a tela orienta a criar em Configurações ›
  WhatsApp (com link).
- Tela de envio (`SendProposalForm`, usada no assistente e no `SendProposalDialog`): destinatários
  com o principal primeiro, celular, janela de 24 h e motivo de bloqueio; mensagem ou modelo; e a
  prévia de como o cliente recebe (bolha do documento ou `TemplateMessagePreview`).
- **Destinatário já escolhido**: sem contato no rascunho, vem o `preferredContactId` (painel do
  Atendimento: o contato da conversa aberta, no "Enviar"/"Reenviar" e na etapa Envio do assistente)
  quando ele pode receber; senão, o primeiro contato sem bloqueio (o principal antes), como na ficha.
  O vendedor pode trocar (`useProposalSendOptions`).
- `GET .../proposals/recipients` (`proposals.send`): contatos do cliente com bloqueio ("Sem
  WhatsApp válido", "Em opt-out") e o fim da janela de 24 h da conversa.
- `POST .../proposals/{proposalId}/send` (`sendProposal`): aplica o bloqueio de envio acima. Grava
  o envio (`envios[]`: contato, telefone, conversa, mensagem, tipo `documento|template`, status,
  quem e quando) e avança a proposta para Enviada. Auditoria `Proposta` `ENVIAR`. Falha no envio
  vira aviso na linha ("Não foi possível enviar a proposta nº X para {contato}. A proposta continua
  gerada.") com **Reenviar**.
- **Situação de entrega**: o status das mensagens que chega pelo webhook da Meta (`whatsapp.md`, "Status") chama
  `applyProposalDeliveryStatus`: atualiza o envio e avança a proposta **só para frente**
  (Enviada → Entregue → Lida); falha ou confirmação atrasada não rebaixam. Publica `lead-updated`.
- Botões de aceite pelo cliente no WhatsApp não existem: a resposta é registrada pelo vendedor.

## APIs (todas via `withCompanyRoute`: 401 → 404 genérica → 403; escopo do lead)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/{slug}/leads/{id}/proposals` | `proposals.view` |
| GET | `/api/{slug}/clients/{id}/documents` (histórico do cliente: cotações e propostas, todos os leads no escopo de cada tipo) | `clients.view` + `proposals.view` ou `quotes.view` |
| GET / PUT / DELETE | `/api/{slug}/me/preferences/client-history` ("Mostrar canceladas" do usuário) | `proposals.view` ou `quotes.view` |
| GET / PUT | `/api/{slug}/settings/sales-preferences` (padrão da empresa para as canceladas) | `settings.sales.view` / `settings.sales.preferences.edit` |
| POST | `/api/{slug}/leads/{id}/proposals` (`proposalEmitSchema`) | `proposals.create` |
| GET | `/api/{slug}/leads/{id}/proposals/templates` e `.../context?quoteId=` (valores da prévia; filial da venda da cotação) | `proposals.create` |
| GET | `/api/{slug}/leads/{id}/proposals/revalidation?quoteId=` | `proposals.create` |
| GET | `/api/{slug}/leads/{id}/proposals/recipients` | `proposals.send` |
| GET | `/api/{slug}/leads/{id}/proposals/{proposalId}/pdf[?download=1]` → `{ url }` | `proposals.view` |
| POST | `/api/{slug}/leads/{id}/proposals/{proposalId}/send` (`proposalSendSchema`) | `proposals.send` |
| POST / DELETE | `/api/{slug}/leads/{id}/proposals/{proposalId}/result` (`proposalResultSchema`) | `proposals.create` |
| GET / POST | `/api/{slug}/settings/proposal-categories` (`proposalCategorySchema`) | `settings.sales.view` / `settings.sales.edit` + escopo global |
| PUT / DELETE | `/api/{slug}/settings/proposal-categories/{categoryId}` | `settings.sales.edit` + escopo global |
| GET / POST | `/api/{slug}/settings/proposal-templates` | `settings.sales.view` / `settings.sales.edit` |
| PUT / DELETE | `/api/{slug}/settings/proposal-templates/{templateId}` | `settings.sales.edit` |
| POST / DELETE | `/api/{slug}/settings/proposal-templates/{templateId}/image` (multipart `file`) | `settings.sales.edit` |

## Permissões

- Grupo **Propostas** (`propostas`, escopos `filial` + `carteira`, como o lead): `proposals.view`
  (ver, abrir e baixar o PDF), `proposals.create` (gerar e registrar o resultado),
  `proposals.send` (enviar pelo WhatsApp).
- Grupo **Configurações › Vendas** (`configuracoes-vendas`, escopo `filial`): `settings.sales.view`,
  `settings.sales.edit`. A aba **Vendas** aparece com `settings.sales.view`.
- Bootstrap: Diretoria `proposals.view` + `settings.sales.view`; Gerente tudo; Vendedor
  `propostas`. Migração `proposal-permissions` (uma vez, auditada): `proposals.view` e
  `settings.sales.view` para quem tem `quotes.view`; `proposals.create`/`.send` para quem tem
  `quotes.edit`; `settings.sales.edit` para o perfil Gerente.
- Grupo **Cotações** ganhou `quotes.send` (enviar a cotação pelo WhatsApp e baixar o PDF): Gerente
  e Vendedor (bootstrap pelo grupo `cotacoes`); migração `quote-send-permission` (uma vez,
  auditada) concede a quem tem `quotes.edit`.
- `proposals.view` e `settings.sales.view` entram em `COMPANY_RESOURCE_VIEW_KEYS` (canais da empresa).
- Grupo **Vendas (preferências da empresa)** (`configuracoes-vendas-preferencias`, **sem escopo**):
  `settings.sales.preferences.edit` (sensível) altera se o histórico do cliente exibe e contabiliza
  as canceladas. Bootstrap: Diretoria e Gerente; migração `sales-preferences-permission` (uma vez,
  auditada) concede a quem tem `settings.sales.edit`.
- Envio com **conversa sem responsável** (CA-078): quem envia assume a conversa; sem
  `conversations.take`, o envio é bloqueado antes de gerar ou copiar o PDF (403 `TAKE_REQUIRED`,
  MSG-058: "A conversa com {contato} está sem responsável e você não tem permissão para assumi-la.").

## Testes

`__tests__/app/api/{proposals,quotes,quote-send,proposal-categories}.test.ts`,
`__tests__/features/proposals/{proposal-text,proposal-state,proposal-template-model,send-draft,proposal-template-access,render-proposal-pdf,proposal-row,proposal-wizard,proposals-section}.test.*`,
`__tests__/features/funnel/offer-window.test.ts`, `__tests__/components/crm/expandable-list.test.tsx`
(`render-proposal-pdf` gera um PDF de verdade, sem mock), `__tests__/components/ui/quote-base-extensions.test.tsx`
e `__tests__/app/no-exploratory-ui.test.ts`. Histórico na página do cliente:
`__tests__/app/api/{client-documents,sales-preferences,quote-pdf-route}.test.ts`,
`__tests__/features/proposals/{client-history,client-proposals-tab,client-proposals-hooks}.test.*` e
`__tests__/features/clients/client-page.test.tsx`.
