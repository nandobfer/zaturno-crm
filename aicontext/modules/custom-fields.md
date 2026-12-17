# Módulo: Campos personalizados

Decisões que orientam o módulo:

- **Duas camadas**: campos personalizados (valor gravado no CRM, usado na ficha, no formulário e na lista)
  e painéis da fonte (dados lidos na hora pelo conector, só na ficha), ligados pelo **campo-resumo** (a fonte
  grava um número — veículos, total comprado — e o painel mostra o detalhe). Compras, títulos e veículos
  nunca viram campos.
- **Valores no próprio documento** (`clients.campos`, `contacts.campos`), não numa coleção à parte; um
  único gerador de schema (`buildCustomFieldsSchema`) valida tela, API, planilha e motor.
- **Cada campo tem um dono** (pessoas ou a fonte dona dos clientes); a fonte nunca sobrescreve campo das
  pessoas.
- Vertente é modelo copiável de campos, nunca herança. Lead e oferta não têm campos; o template não os usa e
  o segmento da campanha usa só os de lista como filtro (ZC-87).

Cada empresa define os dados próprios do cliente (white label): categoria, tamanho da frota, limite de
crédito… Os **valores ficam gravados no próprio cliente** (`clients.campos`), diferente dos painéis
da fonte (compras, crédito, frota), que são lidos na hora (`modules/data-sources.md`, "Painéis da ficha").

> Estado atual: definição e preenchimento **manual** (fase 2), mecanismo de colunas da fonte (3a, sem
> conector que o use hoje), entrada pela **API de entrada** (3b) e pela **planilha** (3c), e **coluna e filtro** na lista de clientes (fase 4).
> O **segmento da campanha** (e os públicos prontos) filtra pelos campos de **lista** do cliente com "Filtro na lista"
> (ZC-87, ver "Uso"); o template **não** usa campos personalizados.
> **Painéis da fonte** ligados/desligados e ordenados por empresa (fase 5). Falta: campos no contato (5b).

## Onde fica

| Camada | Caminho |
|---|---|
| Constantes (tipos, limites, evento) | `src/features/custom-fields/constants.ts` |
| Schemas (definição + gerador da validação dos valores) | `src/features/custom-fields/schemas.ts` |
| Exibição dos valores | `src/features/custom-fields/utils/format.ts`; link no valor de Texto: `utils/link.ts` + `components/CustomFieldValueLink.tsx` |
| Modelo | `src/lib/db/models/CustomField.ts` (`custom_fields`); valores em `Client.campos` |
| Serviços | `src/features/custom-fields/services/{custom-field-service,custom-field-values}.ts` |
| Rotas | `src/app/api/[slug]/settings/custom-fields/**`, `src/app/api/[slug]/clients/custom-fields` |
| Hooks | `src/features/custom-fields/hooks/useCustomFields.ts` |
| Telas | Configurações › aba "Ficha do cliente" (`components/settings/ClientProfileTab`, em sub-abas: **{fonte}** (painéis e dados da fonte; só quando há o que configurar dela, e abre nela), **Campos da empresa** (abre nela sem fonte) e **Situação de compra** (card do módulo `clients` — ver `clients.md`); a sub-aba escolhida não vai para a URL, como a aba principal); ficha (`components/client/ClientCustomFieldsSection`); aba "Adicionais" do `ClientFormDialog` (`components/client/ClientCustomFieldsTab`) |
| Migração (índices) | `src/lib/db/migrations/custom-fields-index.ts` |

## Definição (`custom_fields`)

| Campo | Regra |
|---|---|
| `entidade` | `clientes` (hoje), `contatos` (fase 5b) ou `produtos` (Configurações › Produtos, rotas `/api/{slug}/settings/products/custom-fields/**` com `settings.products.*`). As rotas e telas da Ficha do cliente só alcançam `CLIENT_FIELD_ENTITIES`; as de produto, `PRODUCT_FIELD_ENTITIES`. Campo de produto é sempre preenchido pelas pessoas (fonte → 422 `SOURCE_REQUIRED`). Lead e oferta não têm campos |
| `chave` | `a-z0-9_`, começa por letra, até 40; gerada do rótulo ("Veículos na frota" → `veiculos_na_frota`) e editável só na criação. **Imutável**; única na empresa e entidade **inclusive entre arquivados** (409 `CUSTOM_FIELD_KEY_TAKEN`) |
| `rotulo` / `descricao` / `grupo` | 2–60 / até 200 (dica no cadastro) / até 40 (agrupa na ficha) |
| `tipo` | `texto` · `numero` · `moeda` · `data` · `sim_nao` · `lista` · `lista_multipla`. **Imutável** |
| `casasDecimais` | Só em `numero` (`null` nos demais tipos): `inteiro` (não aceita vírgula) ou `decimal` (até 2 casas). Campo novo nasce **inteiro**; editável depois ("Casas decimais" no formulário, auditado). Campo ligado a coluna da fonte usa o da coluna (`SourceFieldColumn.casasDecimais`). Campo antigo sem a opção é lido como **decimal**; a migração `custom-field-decimals` grava inteiro nos ligados a colunas inteiras de conector (hoje nenhuma) e decimal nos demais (idempotente, nunca sobrescreve a escolha da empresa). Moeda não tem a opção (sempre 2 casas) |
| `opcoes` | Só nas listas (ao menos 1 — exceto lista "da fonte", que começa vazia e **ganha sozinha** as opções novas que a fonte manda —, até 100, até 60 caracteres, sem repetir sem acento/caixa). **Só crescem**: remover → 422 `OPTION_REMOVAL_NOT_ALLOWED` |
| `preenchidoPor` | `usuarios` (ficha, cadastro, planilha) ou `fonte` (a fonte dona dos clientes). "Fonte" exige a empresa ter fonte dos clientes (422 `SOURCE_REQUIRED`) |
| `colunaFonte` | Só em `fonte`: a coluna do conector da fonte dona que alimenta o campo (`CONNECTORS[conector].colunasCampos`). Precisa existir (422 `SOURCE_COLUMN_UNKNOWN`), ter o mesmo tipo do campo (422 `SOURCE_COLUMN_TYPE`) e não alimentar outro campo ativo (409 `SOURCE_COLUMN_TAKEN`). Sem coluna, a fonte manda pela chave (API de entrada) |
| `obrigatorio` | Só em `usuarios`; exigido **na tela** (cadastro e edição) — planilha e API não exigem. Limpar um obrigatório pela tela → 422 |
| `interno` | Só em `produtos` (no cliente é sempre `false`): atributo **interno** (ex.: custo) nunca vai ao Agente Atendente nem a outro serviço de IA; o agente também não pode usá-lo no roteiro, na família nem nas jogadas (422 `ATTRIBUTE_INTERNAL`). Selo "Interno" com cadeado na lista. Ver `sales-agent.md` |
| `ordem` | Novo campo entra no fim; reordenar = `PUT .../reorder` com exatamente os ativos (409 `CUSTOM_FIELDS_CHANGED`) |
| `usos` | `{ lista, filtro, funil }` — coluna e filtro na lista de clientes e card do kanban do funil ("Onde usar" no formulário; ver "Uso"). Novo campo (inclusive ligado pelo interruptor da fonte) nasce com `DEFAULT_USES`: filtro ligado, coluna e card do funil desligados. `funil` só existe em campo de **cliente** (`usoDisponivel`): em contato e produto é gravado e lido `false` (schema, serviço e DTO), mesmo vindo da API ou do MCP; campo gravado antes do uso existir é lido `false` (sem migração) |
| `apresentacao` | `{ destaque, tom, tempoDecorrido }`: **destacar no topo da ficha** (faixa abaixo do nome, formato pelo tipo: lista = selo, número/moeda = "Rótulo: valor", data com "há N anos" se `tempoDecorrido`, sim/não com o **tom do sim** — `alerta` vermelho, `positivo` verde, `neutro`; o "não" fica apagado). Sem destaque, o campo vai para "Informações adicionais". Coluna de conector traz o padrão (`padrao`); a empresa muda na tela |
| `permissao` | Permissão para **ver** o valor, vinda da coluna do conector (não editável; ex.: coluna de crédito = `clients.credit.view`) — as mesmas dos cartões da ficha. Sem ela, o servidor tira o campo de `/clients/custom-fields` e o valor do `GET` do cliente; alterar → 403. Campo com permissão não troca quem preenche nem a coluna (422 `SOURCE_COLUMN_LOCKED`: os valores ficariam sem a permissão) |
| `arquivadoEm` | Arquivar tira das telas; o valor fica gravado. Restaurar volta. Limite: **50 ativos** por entidade (409 `CUSTOM_FIELD_LIMIT`) |

## Valores (`clients.campos`; produto: `products.campos`)

- Subdocumento `{ chave: valor }` no próprio cliente. Formato gravado: texto (até 500), número
  (inteiro ou até 2 casas), moeda (reais, 2 casas), data **`yyyy-MM-dd`** (texto, sem fuso), sim/não (boolean), lista (a opção
  como está na definição), lista múltipla (opções sem repetir).
- **Um só validador**: `buildCustomFieldValuesSchema(defs, { exigirObrigatorios })` — usado pelo
  formulário (resolver do `ClientFormDialog`, com obrigatórios) e pelo servidor
  (`prepareCustomFieldValues`). Aceita lista sem acento/caixa, número pt-BR ("1.250" = 1250,
  "1.234,56", "R$ …"), data `dd/mm/aaaa` ou ISO e "sim"/"não". Vazio limpa (`null`); chave
  desconhecida → 422 `CUSTOM_FIELDS_INVALID` com `details.campos { chave: mensagem }`.
- **Regras de número e moeda** (clientes, contatos e produtos), no mesmo validador — valem
  para formulário, servidor, planilha e API de entrada. Decimais além de 2 casas são **arredondados**
  (moeda e número decimal); o valor gravado é exatamente o digitado/enviado (nada passa por notação
  científica). Mensagens no campo (impedem salvar):

  | Situação | Mensagem |
  |---|---|
  | Negativo (inclusive `-3,5e9`) | "{Campo}: informe um valor a partir de 0" |
  | Moeda acima de R$ 999.999.999,99 | "{Campo}: o valor máximo é R$ 999.999.999,99" |
  | Número acima de 999.999.999 | "{Campo}: o valor máximo é 999.999.999" |
  | Decimal em número inteiro | "{Campo}: informe um número inteiro" |

- **Campo número no formulário** (`CustomFieldControl` → `NumberInput`, máscara de
  `src/lib/number-mask.ts`): só dígitos e vírgula, ponto de milhar automático, até 2 casas no decimal e
  sem vírgula no inteiro; sinal de menos, letras e notação científica não entram ao digitar nem ao
  colar (colar `-3,5e9` → `3` no inteiro, `3,5` no decimal) e, quando isso acontece, aparece abaixo do
  campo o aviso "Use só números: sinal de menos e letras não são aceitos.". Vazio fica vazio.
- **Valor gravado fora da regra** (clientes antigos): a ficha mostra como foi salvo; em "Editar dados"
  o campo aparece com o valor e o sinal (`toFormValue`/`moneyValue` não descartam nada) e o formulário
  valida ao abrir os campos com valor — o erro já aparece e "Salvar alterações" só grava depois de
  corrigir ou limpar. Não há limpeza automática.
- **Campo moeda no formulário** (`CustomFieldControl`): usa o `MoneyInput` com `allowEmpty` (digitação
  bancária, seleção, colagem e apagar como os demais campos em R$). O valor do formulário
  continua texto pt-BR ("1.234,56") convertido pelo validador. **Vazio ≠ 0**: valor vazio aparece vazio;
  apagar todos os dígitos deixa o campo vazio (grava `null`) e digitar 0 grava 0. Moeda obrigatória
  vazia → "Preencha {Campo}". O teto e o mínimo são cobrados pelo validador (mensagem no campo). Sinal
  ou letra digitado/colado não entra e mostra o mesmo aviso do campo número (`-500abc` → R$ 5,00, pela
  digitação bancária, com o aviso).
- **Trava da fonte**: campo `fonte` em cliente que veio da fonte dona (`externo` da fonte dona) é
  somente leitura — a tela mostra com cadeado ("Vem do {fonte}") e a API recusa mudança (409
  `SOURCE_MANAGED`). Cliente cadastrado à mão: editável. Reenviar o mesmo valor não conta.
- Cadastro e edição gravam só o que mudou (`$set` em `campos.{chave}`); a auditoria do `Cliente`
  leva `antes.campos`/`depois.campos`.

## Entrada pela planilha de clientes (fase 3c)

- O modelo (`GET /api/{slug}/clients/import/template`) ganha **uma coluna por campo das pessoas** ativo,
  com o rótulo no cabeçalho e um exemplo pelo tipo (`utils/spreadsheet-columns.ts`); rótulo que colide
  com coluna fixa ou com outro campo leva a chave entre parênteses ("Cidade (cidade_extra)"). Campos da
  fonte não entram na planilha.
- Prévia e importação usam o **mesmo validador da tela** (`buildCustomFieldValuesSchema`, sem exigir os
  obrigatórios): valor inválido → linha com erro e o motivo do campo (ex.: moeda negativa → "Limite de
  crédito: informe um valor a partir de 0"); só as linhas válidas são gravadas. Lista múltipla separa por vírgula
  ou ponto e vírgula; data aceita `dd/mm/aaaa` ou a data do Excel.
- Mesmo cliente em várias linhas (um contato por linha): os campos das linhas se completam (célula vazia
  não conta); a mesma chave com valores diferentes → erro "Documento repetido na planilha com valores
  diferentes em …".
- Grava em `campos.{chave}` — também no cliente da fonte dona (aviso "só vendedor, contato e campos da
  empresa são atualizados"). **Célula vazia não apaga** o valor atual (como e-mail e endereço).

## Entrada pela API de entrada (fase 3b)

- `POST /api/entrada/v1/{slug}/clientes`: cada item aceita `campos: { chave: valor }` com os campos
  "preenchidos pela fonte" da empresa (criados na aba "Campos da empresa" com "A fonte (API de entrada)").
  Motor dos campos da fonte (`sourceFieldValues`, `changedCustomFields`, `growSourceListOptions` em
  `engine/custom-fields.ts`, chamados por `applyExternalClients`): omitido não mexe, `null`/vazio limpa,
  lista aceita a opção sem acento/caixa e opção nova entra na lista; grava só o que mudou e conta o
  cliente em `atualizados`. **Chave desconhecida, campo das pessoas ou valor inválido → o cliente é
  ignorado** com o motivo em `detalhes` (ex.: "campo segmento não é preenchido pela fonte" ou
  "Limite de crédito: informe um valor a partir de 0" — a API segue as regras de número e moeda).
- `GET /api/entrada/v1/{slug}/status` devolve `campos: [{ chave, rotulo, tipo, opcoes, casasDecimais? }]` (os da fonte; `casasDecimais` só em número),
  para o sistema da empresa descobrir as chaves. OpenAPI atualizada (exemplo e regras no `Cliente`).
- Sem `campos` em nenhum item, o motor nem consulta os campos.

## Entrada pelo Agente Garimpeiro (ZC-54)

- O cliente garimpado chega com os campos ativos **das pessoas e sem `permissao`** que o agente identificou
  (`cadastrar_empresa`, `campos: [{ chave, valores }]`), pelo mesmo `buildCustomFieldValuesSchema` e depois pelo
  `createClient`. Diferente da planilha e da API, o **obrigatório vale**: sem ele o cadastro é recusado. Chave
  desconhecida, opção fora da lista ou valor inválido → recusa sem gravar nada. Ver `garimpeiro.md`.

## Entrada pela fonte com colunas (fase 3a)

- Mecanismo genérico mantido inerte: um conector pode declarar `colunasCampos` (coluna, rótulo, tipo,
  descrição, permissão, padrão, `casasDecimais`, `formato`) e o campo "da fonte" se liga a uma coluna.
  Hoje nenhum conector declara colunas (`CONNECTORS.*.colunasCampos` vazio) e a seção "Dados do
  {fonte}" não aparece.
- **Tela — "Dados do {fonte}"** (só com conector que declara colunas): um interruptor por coluna do conector (`SourceFieldToggles`). Ligar
  cria o campo (ou restaura o desligado) com rótulo, tipo, coluna, permissão e apresentação padrão;
  desligar arquiva (o valor fica). Editar (lápis) muda rótulo, grupo e apresentação. Coluna com
  permissão própria mostra o aviso ("Só para quem vê o crédito do cliente"). Chave gerada já usada
  ganha `_2`. Conector novo: só declarar `colunasCampos` (coluna, rótulo, tipo, descrição,
  permissão, padrão) — tela e ficha não mudam; a gravação pelo motor da fonte precisa ser ligada ao adaptador.

## Uso (fase 4)

Na **lista de clientes** e na **lista de produtos** (`offers.md`; mesmo filtro, coluna e `validFieldFilters`)
(o template não usa; o segmento da campanha usa só os de lista — item "Segmento da campanha" abaixo). Filtro (`filters.ts`, puro) —
`CustomFieldFilter` pelo tipo do campo (`filterKindFor`):

| Tipo do campo | Filtro | URL (`campos=`, separados por vírgula) |
|---|---|---|
| lista, lista múltipla | `opcoes` — tem alguma das opções | `chave~in~A|B` (valores com `encodeURIComponent`) |
| sim/não | `sim_nao` — "Não" pega tudo que não é sim (inclui vazio) | `chave~sn~1` |
| número, moeda, data | `faixa` — `min`/`max` inclusivos (data `yyyy-MM-dd`) | `chave~fx~10~50` |
| texto | `preenchido` — preenchido ou vazio | `chave~pr~1` |

- **Lista de clientes**: `usos.lista` vira coluna (valor formatado, "—" vazio; a tabela alarga 140 px
  por coluna) e `usos.filtro` vira filtro numa segunda linha (`CustomFieldFilterInput`: multisseleção,
  Todos/Sim/Não, Todos/Preenchido/Vazio, período ou faixa mín./máx. que grava ao sair do campo).
  O servidor só aceita filtro em campo visível, com `usos.filtro` e do tipo certo (400
  `INVALID_FIELD_FILTER`) e consulta `campos.{chave}` no Mongo (`fieldFilterQuery`). A lista devolve em
  `campos` só as colunas. A tela manda só os filtros que ainda valem (`validFieldFilters`): filtro antigo na
  URL (campo arquivado, desmarcado ou sem permissão, link compartilhado) é ignorado e sai da URL na próxima
  mudança de filtro. Na URL, `~` dos valores vai codificado (`%7E`); `%` malformado = filtro inválido.
- **Card do kanban do funil (ZC-46)**: `usos.funil` (só cliente, inclusive campo da fonte) mostra o campo no
  card do lead: lista e lista múltipla ocupam a linha inteira, com cada opção num badge (`customFieldOptions` +
  `ChipBadges`, o chip da ficha sem o "X", texto nunca cortado); texto também ocupa a linha inteira e quebra as
  linhas que precisar, sem corte (ZC-56); número, moeda, data e sim/não ficam na grade de 2 colunas, com o valor
  formatado por `formatCustomFieldValue` em uma linha. A regra por tipo fica em `customFieldFullRow` (`utils/format.ts`). Todos os marcados aparecem, sem limite, na
  ordem da tela de campos; campo sem valor some do card (e, sem nenhum valor, o bloco inteiro). O servidor
  (`funnelCardFields` em `lead-query.ts`) usa `getVisibleCustomFields` — campo com `permissao` só para quem a
  tem, arquivado nunca — e devolve as definições em `FunnelDto.camposCard` e os valores em
  `LeadCardDto.camposFunil` (ver `funnel.md`, "Card do kanban"). Lead sem cliente não lê campos. Independente
  do destaque da ficha (`apresentacao.destaque`).

- **Segmento da campanha (ZC-87)**: o grupo "Dados do cliente" da etapa Segmento (e dos públicos prontos) oferece os
  campos de cliente **Lista** e **Lista múltipla** ativos com `usos.filtro` e sem `permissao`
  (`GET /api/{slug}/campaigns/client-fields`), com o mesmo `CustomFieldFilterInput` (opções) da lista de clientes. O
  cálculo **não** usa a consulta exata da lista (`fieldFilterQuery`, `campos.{chave} $in`): `clientFieldMatches` lê o
  valor do campo dos clientes da base do escopo (`campos.{chave} $exists`, um campo por vez, sem reter os valores brutos;
  nos públicos prontos, uma leitura por campo para todos os cartões) e compara com `normalizeText` nos próprios registros (ver `campaigns.md`, "Dados do cliente"). Desmarcar "Filtro na lista" ou arquivar tira o campo da tela, mas o
  filtro já gravado numa campanha ou público pronto continua valendo (só com as opções gravadas; filtro novo exige o
  campo elegível). A busca aceita as grafias gravadas que diferem da opção só em acento e
  caixa (opção que mudou só de grafia), pela mesma regra das opções da definição. Regras em `campaigns.md`, "Dados do cliente".

## Link no valor de campo Texto (ZC-68)

Quando o valor de um campo personalizado de **cliente** do tipo **Texto** é um endereço de site, ele aparece
como link que abre em **nova guia** (`target="_blank"`, `rel="noopener noreferrer"`), com o valor gravado como
rótulo (nada é reescrito nem encurtado). Só exibição: o cadastro e a edição continuam com digitação livre, o
valor é gravado como digitado e os clientes já cadastrados mostram o link sem reedição nem migração.

- **Reconhecimento** (ponto único e puro: `customFieldLink(def, valor)` em `utils/link.ts`, `{ href, texto } | null`):
  - só tipo `texto` com valor texto; número, moeda, data, sim/não, lista e lista múltipla nunca viram link;
  - o valor é aparado; vazio, espaço interno, vírgula, ponto e vírgula, `@` (e-mail) ou mais de um `://` (mais
    de um endereço) → texto;
  - `http://`/`https://` (qualquer caixa) → o próprio valor; outro esquema (`javascript:`, `mailto:`, `ftp:`) →
    texto; sem esquema → abre com `https://` (`host:porta`, como `zaturno.com.br:8080`, não é esquema);
  - o host precisa ter ao menos dois rótulos, nenhum vazio nem com hífen na ponta, e final só de letras (2+):
    `zaturno`, `www.`, `zaturno.` e `1.250` continuam texto;
  - sem esquema e sem `www.`, o final precisa estar em `KNOWN_TLDS` (`constants.ts`: `br`, `com`, `net`, `org`,
    `edu`, `gov`, `io`, `app`, `cloud`, `uk`, `de`, `es`…): `zaturno.com.br`, `mit.edu` e `bbc.co.uk` viram link e `joao.silva` continua texto. Com esquema ou `www.`,
    qualquer final de letras vale.
- **Onde aparece** (só onde o valor já aparecia; vazio continua "—"/"Não informado", sem link): card do funil
  e visão Lista do funil (`funnel.md`), destaques da ficha (`ClientHighlights`: "Rótulo: " + link, pelo
  `link` de `customFieldHighlight`), "Informações adicionais" (`ClientCustomFieldsSection`) e coluna da lista
  de clientes (`ClientTable`).
- **Clique**: o link (`CustomFieldValueLink`) interrompe `click`, `mousedown`, `pointerdown`, `touchstart` e
  `keydown` (`stopRowEvents`), para não abrir a ficha nem arrastar o card. Na lista de clientes, a linha é em
  camadas: um `<button>` ("Abrir ficha de {cliente}") cobre a linha, o conteúdo fica por cima com
  `pointer-events-none` e só o link recebe o clique (`pointer-events-auto relative z-10`), fora do botão.
- **Permissão**: campo com `permissao` segue a regra de sempre (o servidor não manda o valor a quem não pode
  ver), então também não há link.
- **Fora**: campos de produto e de contato, formulário de cadastro/edição (inclusive o valor travado da fonte),
  exportação em planilha; e-mail e telefone não viram link; não há tipo "URL" nem interruptor por campo.

## Telas

- **Configurações › "Ficha do cliente" › {fonte} › "Painéis do {fonte}"** (`SourcePanelToggles`, primeira seção da sub-aba):
  um interruptor por painel que o conector da fonte dona oferece (Histórico de compras, Crédito do
  cliente, Frota; hoje nenhum conector oferece) e arrastar para ordenar (dnd-kit), com resposta otimista revertida com toast. Grava em
  `data_sources.parametros.paineis` (`[{ painel, ativo }]`, a ordem é a do array; sem a chave, todos
  ligados na ordem do conector; painel que o conector passar a oferecer entra ligado no fim —
  `resolvePanels`, `data-sources/panels/config.ts`). Desligado some da ficha **para todos** e a rota do
  painel responde vazio; as permissões de cada painel continuam valendo por cima. Sem fonte dona com painéis (sem fonte,
  fonte API/planilha, ou a integração desligada/trocada): a seção **não aparece** — os painéis são lidos na
  hora e nada fica gravado, então não há o que mostrar. A configuração fica em `data_sources` e volta como
  estava quando a integração volta a ser a fonte.
- **Integração que não é a fonte dos clientes**: as configurações recebem `fontePausada` (a integração com
  colunas) com o `motivo` — `desligada` (Integrações da empresa; fonte `ativo: false`) ou `outra_fonte`
  (Fontes de dados trocou a dona dos clientes). "Dados do {fonte}" aparece **Pausado**, só com os campos ligados (último
  valor sincronizado, editáveis na ficha porque não há fonte dona deles), que dá para desligar (arquivar); ligar ou
  editar espera a integração voltar. Auditoria `FonteDeDados`/`ATUALIZAR`
  (antes/depois) e o evento `custom-fields-updated` refazem a aba e a lista/ficha de clientes abertas.
- **Configurações › "Ficha do cliente"**: **"Dados do {fonte}"** (sub-aba da fonte, abaixo dos painéis, só
  com conector que declara colunas) e **"Campos da empresa"** (sub-aba própria; vazio compacto, apontando o
  botão "Novo campo" do cabeçalho) (as pessoas; "A fonte" como opção só quando a fonte
  manda pela chave, ex.: API de entrada). Em "Campos da empresa" (`settings.clientprofile.view`): lista dos campos ativos
  (rótulo, chave, tipo/opções, quem preenche, obrigatório, grupo), "N de 50", "Arquivados (N)"
  recolhível com Restaurar. Com `settings.clientprofile.manage`: "Novo campo", editar
  (`CustomFieldFormDialog`: chave e tipo travados na edição, opções atuais fixas; tipo Número mostra
  "Casas decimais" — Inteiro ou Decimal (até 2 casas), padrão Inteiro, `DecimalsField` — também no
  atributo do produto), arquivar e
  arrastar para ordenar (dnd-kit, resposta otimista revertida com toast). Aviso de LGPD no formulário.
  Seção "Onde usar" (`UsageFields`): coluna e filtro da lista de clientes e, só em campo de cliente, "Card do
  funil de vendas" (no campo de produto: coluna e filtro da lista de produtos — Configurações › Produtos mostra a
  seção; campo de contato não mostra o card do funil).
- **Ficha** (painel de Clientes e ficha do Funil): **destaques** abaixo do nome (`ClientHighlights`, campos
  com `apresentacao.destaque` e valor; vazio some) e "Informações adicionais" com os **demais**, por
  grupo, valor formatado ou "—", cadeado nos campos da fonte. Destacado não repete em "Informações
  adicionais".
- **Cadastro/edição** (`ClientFormDialog`): aba "Adicionais" (com campos na empresa); no cadastro,
  etapa entre Sistema e Contatos. Erro num campo leva à aba.

## APIs

| Rota | Permissão | O quê |
|---|---|---|
| `GET /api/{slug}/clients/custom-fields?entidade=` | `clients.view` | Campos ativos, na ordem (ficha e formulário) |
| `GET /api/{slug}/settings/custom-fields` | `settings.clientprofile.view` | Todos os campos (arquivados por último), `fonteClientes`, `limite` |
| `POST /api/{slug}/settings/custom-fields` | `settings.clientprofile.manage` | Cria |
| `PATCH /api/{slug}/settings/custom-fields/{id}` | `settings.clientprofile.manage` | Edita, arquiva (`arquivado: true`) ou restaura |
| `PUT /api/{slug}/settings/custom-fields/reorder` | `settings.clientprofile.manage` | Nova ordem dos ativos |
| `PUT /api/{slug}/settings/client-panels` | `settings.clientprofile.manage` | Painéis da ficha `{ paineis: [{ painel, ativo }] }` na ordem; fonte sem painéis → 409 `NO_SOURCE_PANELS`, painel que o conector não oferece ou repetido → 400 `INVALID_PANELS` |
| `POST/PATCH /api/{slug}/clients[/{id}]` | `clients.edit` | `campos` no corpo (valores) |
| `GET /api/{slug}/clients?campos=` | `clients.view` | Filtros por campo (formato da seção "Uso") |

Todas por `withCompanyRoute` (401 → 404 genérica → 403); campo de outra empresa → 404.

## Auditoria, tempo real e logs

- Auditoria `CampoPersonalizado`: `CRIAR`, `ATUALIZAR` (antes/depois; arquivar/restaurar aparece em
  `arquivado`) e a ordem (`entidadeId: "ordem"`).
- `custom-fields-updated` `{ entidade }` em `private-company-{id}-all` **e nos canais de todas as filiais**
  (`publishCustomFieldsUpdated`; quem só vê a própria filial assina só o canal dela — ZC-87; nunca lança: sem as
  filiais, publica só no `-all` e registra a falha no log, sem derrubar a gravação) (definições mudaram): a aba,
  a ficha e o formulário refazem (`useCustomFieldsRealtime`), e o quadro do funil também (`useFunnelRealtime`,
  campos do card).
- Log Pino com `companyId` na criação.

## Testes

`__tests__/features/custom-fields/{schemas,custom-field-service,custom-field-values,custom-fields-ui}.test.ts(x)`,
`__tests__/features/data-sources/source-custom-fields.test.ts` (motor dos campos da fonte), `__tests__/features/data-sources/{engines,inbound-api}.test.ts` (campos pela API de entrada e no status), `__tests__/app/api/clients-import.test.ts` e `__tests__/features/spreadsheet-import/template-download.test.ts` (planilha),
`__tests__/features/custom-fields/filters.test.ts` (formato da URL e consulta no Mongo),
`__tests__/features/custom-fields/link.test.ts` (reconhecimento do link, ZC-68; os cliques que não propagam em
`__tests__/features/funnel/lead-card.test.tsx`, `__tests__/features/funnel/lead-table-cell-links.test.tsx` e
`__tests__/features/clients/client-table-links.test.tsx`),
`__tests__/features/funnel/{lead-card,lead-card-query}.test.ts(x)` (uso "Card do funil" no card),
`__tests__/features/data-sources/{data-source-service,panels-service}.test.ts` e `__tests__/features/clients/client-source-panels.test.tsx` (painéis por empresa),
`__tests__/app/api/clients.test.ts` (campos no cadastro, na edição e filtro/coluna da lista) e
`__tests__/features/clients/ClientFormDialog.test.tsx` (aba Adicionais e erro ao abrir com valor salvo
fora da regra), `__tests__/lib/number-mask.test.ts` e `__tests__/components/crm/number-input.test.tsx`
(máscara do número) e `__tests__/lib/db/custom-field-decimals-migration.test.ts`.
