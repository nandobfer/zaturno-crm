# Módulo: Clientes e contatos

Base compartilhada do funil, do atendimento e das campanhas.
Tudo é dado de negócio da empresa: toda consulta filtra por `companyId` resolvido do slug.

## Onde fica

| Camada | Caminho |
|---|---|
| Modelos | `src/lib/db/models/{Client,Contact,ClientMemory}.ts` (`clients`, `contacts`, `client_memories`) |
| Regras puras | `src/features/clients/utils/{document,phone,search,memories}.ts` |
| Schemas Zod (API **e** formulários) | `src/features/clients/schemas.ts` |
| Serviços | `src/features/clients/services/{client-access,client-service,contact-service,memory-service,client-import-service}.ts` |
| Rotas | `src/app/api/[slug]/clients/**`, `src/app/api/[slug]/branches` (+ `/summary`), `src/app/api/[slug]/members` |
| Hooks | `src/features/clients/hooks/{useClients,useClientMutations,useMemories}.ts`; diretório da empresa em `src/features/companies/hooks/{useCompanySlug,useCompanyDirectory}.ts` |
| Tela | `src/app/[slug]/clientes/page.tsx` → `ClientList` (filtros na URL, lista virtualizada; abrir ou cadastrar leva à página do cliente) |
| Página do cliente | `src/app/[slug]/clientes/[clienteId]/page.tsx` → `components/page/ClientPage.tsx` (+ `ClientPageHeader`, `ClientKeyFacts`, `ClientOverviewTab`, `ClientDataCard`, `OptOutNotice`, `ClientNotFound`); aba e filtros em `hooks/useClientPageFilters.ts`; volta à lista em `utils/list-return.ts` |
| Painel lateral | `ClientSheet`: só nos clientes da campanha (`CampaignClientsView`) |
| Formulário (cadastro e edição) | `src/features/clients/components/ClientFormDialog.tsx` + abas `Client{General,System,Contacts}Tab.tsx`; `QuickClientDialog` (cadastro — tela de clientes, funil e atendimento) e `ClientEditDialog` são invólucros dele |

## Cliente

- **Documento opcional** (ZC-43): CNPJ **ou** CPF, guardado só com dígitos, com dígito verificador
  válido (`normalizeDocument`). Vazio ou `null` no `POST`/`PATCH` = cliente **sem documento**
  (`documento: null`). **Único por empresa só quando existe**: índice único **parcial**
  `{ companyId, documento }` (`documento` do tipo string), então vários clientes sem documento convivem;
  a checagem de duplicidade só roda com documento (duplicado → 409 `DOCUMENT_TAKEN` com `fieldErrors`
  no `documento`: a mensagem aparece no campo CNPJ/CPF, com a aba Geral aberta e marcada e o foco no
  campo, sem toast). A migração de boot `client-optional-document` troca o índice antigo (que contava os
  nulos) e roda **antes** de `branch-erp-index` (o `Client.createIndexes()` dela falharia com o índice
  antigo e derrubaria o boot).
- **Tipo de pessoa** (`tipoPessoa: "pf" | "pj"`) é **gravado** no cliente (ZC-43). Registros antigos,
  sem o campo, têm o tipo deduzido do documento na leitura (`clientTipoPessoa`: CPF → `pf`; CNPJ ou sem
  documento → `pj`), sem backfill. A lista, a ficha (rótulo CPF/CNPJ), a exportação e a edição respeitam o
  gravado, mesmo sem documento. Documento informado precisa ser do tipo ("Informe um CPF válido" /
  "Informe um CNPJ válido").
  - Pessoa física: CPF **opcional**, **nome completo obrigatório** ("Informe o nome completo", guardado
    em `razaoSocial`), cidade e UF; nome fantasia sempre `null` (também na edição e na importação).
  - Pessoa jurídica: CNPJ **opcional** e **razão social ou nome fantasia** (ao menos um; os dois vazios
    → "Informe a razão social ou o nome fantasia" nos dois campos), cidade e UF. **Sem razão social, o
    nome fantasia é gravado também em `razaoSocial`** (`resolveClientName`, decisão do dono na ZC-43):
    `razaoSocial` continua sempre preenchida e segue sendo o nome do cliente em todas as telas (lista,
    ordenação, funil, conversas, campanhas, propostas). Fantasia como único nome: mínimo de 2 caracteres.
    A cópia é **marcada** no cliente (`razaoSocialDaFantasia: true`, gravado no cadastro, no `PATCH` e na importação
    quando a razão social vem vazia): a edição abre a Razão social vazia e o `PATCH` que renomeia a fantasia sem
    trocar a razão social renomeia também o cliente, quantas vezes for (a razão social reenviada igual à fantasia nova,
    como o formulário faz, conta como não trocada); informar uma razão social diferente tira a marca. Razão social igual à
    fantasia **sem** a marca (clientes antigos, digitada pela pessoa ou da fonte) é dado real e nunca muda com a fantasia.
    Regra pura em `utils/client-name.ts` (`clientNameIssues`), usada pelo schema, pelo `PATCH` e pela
    importação.
  - **Edição** (`PATCH`): cliente **sem documento** pode trocar o tipo e receber o documento (do tipo,
    com a checagem de duplicidade). Com documento gravado: trocar o tipo → 409 `CLIENT_TYPE_LOCKED`
    (campo `tipoPessoa`), remover o documento → 409 `DOCUMENT_LOCKED`; documento de outro tipo → 400
    `INVALID_DOCUMENT`; nome fora da regra → 400 `INVALID_CLIENT_NAME` com `fieldErrors` nos campos.
  - **Exibição sem documento**: `formatDocument(null)` devolve `""`; lista, ficha, cabeçalho, painel
    da conversa, seletores e clientes da campanha juntam só as partes preenchidas (documento · fantasia) e
    as tabelas mostram "—". Exportação: célula vazia na planilha completa e **linha com o documento
    vazio** na lista no formato da campanha.
  - **Razão social (ou nome completo) e nome fantasia sem emoji** (`hasEmoji` de
    `src/lib/text/emoji.ts`: pictogramas — inclusive `©`, `®` e `™` —, bandeiras, seletor de emoji e
    keycap): cadastro, edição e cadastro rápido da conversa recusam com "Não use emojis neste campo".
    Acentos e `& . , - / ( ) ' º ª` continuam aceitos. A regra é de qualidade do cadastro. Cliente antigo com emoji continua exibido (sem migração), mas salvar a
    ficha exige a correção. O dado da fonte (sincronização) não é filtrado.
- **E-mail e endereço** (opcionais, aba Geral, `ClientAddressFields`): e-mail válido, gravado em
  minúsculas (vazio = `null`); endereço `{ logradouro, complemento, bairro, cep }` — o número vai
  no logradouro, CEP com máscara `00000-000` gravado com 8 dígitos, tudo vazio =
  `null` e, com qualquer campo preenchido, o logradouro é obrigatório ("Informe o logradouro e o
  número"). Mesmo schema na API e no formulário (`clientEmailSchema`, `clientAddressSchema`);
  planilha e cadastro rápido que não os informam ficam sem e-mail/endereço.
- **Busca de CEP**: no bloco de endereço (CEP, logradouro, complemento, bairro, cidade, UF), o CEP
  vem primeiro; com os 8 dígitos o formulário consulta `GET /api/cep/{cep}` (`useCepLookup`, sob
  demanda e com cache — abrir a edição nunca sobrescreve o endereço gravado), preenche logradouro,
  bairro, cidade e UF e põe o cursor no logradouro para o número. CEP inexistente ("CEP não
  encontrado…") ou provedor fora ("…Preencha o endereço manualmente") só avisam no campo; o
  preenchimento manual segue valendo. A rota é global (qualquer usuário autenticado, sem dado de
  empresa) e consulta o provedor pelo servidor (`src/lib/cep.ts`, 5 s de limite, cache de 1 dia).
  A URL vem da integração **Consulta de CEP** (Administração › Integrações; `.env` legado
  `CEP_API_URL` — ver `modules/integrations.md`); sem ela, 503 `CEP_NOT_CONFIGURED` e o campo pede o
  preenchimento manual. `cep` é slug reservado.
- Demais campos: filial e vendedor da carteira (usuário com vínculo à empresa, ou nenhum). O vendedor
  dono é definido **só no CRM** (ver "Dono do cliente e Histórico da carteira").
- **Campos personalizados** (`campos`): valores dos campos que a empresa definiu em
  Configurações › Ficha do cliente — aba "Adicionais" do formulário, "Informações adicionais" na
  ficha, `campos` no `POST`/`PATCH` (só o que mudou; campo da fonte travado no cliente da fonte dona,
  409 `SOURCE_MANAGED`). Número e Moeda: a partir de 0, até o teto e sem decimal em número inteiro, com
  máscara no formulário. Cliente já salvo com valor fora dessa regra abre em "Editar dados"
  com o erro no campo e só salva depois de corrigir ou limpar (a ficha continua mostrando o valor como
  foi salvo). Regras em `modules/custom-fields.md`.
- **Filial**: obrigatória quando a empresa possui filiais ativas (da própria empresa e ativa;
  ausente → 400 `BRANCH_REQUIRED`, inválida → 400 `INVALID_BRANCH`); empresa **sem filiais**
  cadastra clientes com `filialId: null`. Quem tem o escopo `filial` restrito não cadastra nem vê
  cliente sem filial. Efeitos do cliente sem filial: só cota ofertas de "todas" as filiais
  (`quotableFilter`), só entra em público de campanha com segmento "todas", e lead/contatos/
  conversas herdam `filialId: null`.
- `GET /api/{slug}/branches/summary` → `{ possuiFiliais }` (filiais ativas da EMPRESA, independente
  do escopo), consumido por `useCompanyHasBranches`.
- Cadastro com **contatos** (`contatos[]`, até 20): nome e **ao menos um telefone** — celular
  (WhatsApp) e/ou telefone fixo ("Informe o celular ou o telefone fixo") —, cargo opcional, sem
  celular repetido no cadastro; sai com exatamente um principal (o marcado, senão o primeiro).
- `busca` normalizado (sem acento/caixa) com razão social, fantasia, documento e cidade; a busca
  aceita documento com máscara.
- **Busca por telefone** (`clientSearchFilter` em `services/client-search.ts`, usada por
  Clientes, Carteira, Bolsão e pelos seletores de cliente): termo que é telefone (`phoneDigits`: 4+
  dígitos, aceita `(11) 99999-0001` e `+55 …`) também encontra o cliente pelo celular ou fixo de
  qualquer contato **ativo** dele (sem `arquivadoEm`), por trecho, como a busca do funil. Só
  restringe dentro do escopo do usuário; o campo `busca` não guarda telefone (sem migração). Os
  placeholders das buscas citam "celular".
- `optOut { em, motivo: descadastro | consentimento | manual }` — **nunca** é desfeito por
  importação nem por edição de cadastro.
- **Cadastrar, editar ou importar cliente NÃO cria lead.** O lead do cliente nasce pela mensagem
  dele (entra em Lead), pelo "+" das colunas do funil ou pela importação de planilha de leads (ver
  `modules/funnel.md`, "Criação de lead"). A ficha de cliente fora do funil explica essas entradas.

### Formulário (abas)

No padrão do formulário de usuário (`Tabs` + `tabMotionProps`, rodapé fixo, salto para a aba com
erro). No cadastro é passo a passo ("Próximo: Sistema" → "Próximo: Contatos" → "Cadastrar
cliente"), validando os campos da etapa ao avançar.

- **Geral**: seletor Pessoa física | Pessoa jurídica (`OptionTabs`, padrão PJ) e os campos do tipo,
  trocados com animação; documento com máscara progressiva (`maskDocument`). Trocar o tipo limpa o
  documento. CNPJ/CPF com a dica "Opcional"; razão social e nome fantasia se revalidam juntos (`deps`). Na
  edição, tipo e documento ficam travados **só quando o cliente já tem documento**; sem ele, os dois ficam
  editáveis e o tipo vai no `PATCH`.
- **Sistema**: Filial (só quando `possuiFiliais`; então obrigatória via
  `clientInputWithBranchSchema`) e Vendedor da carteira. Na edição, quem tem `clients.branch.edit` troca
  a filial ali: escolher outra faz surgir "Motivo da alteração da filial" (obrigatório, a mesma regra de
  `clientBranchChangeSchema`); ao salvar, grava os dados com a filial atual e depois troca pelo endpoint da
  troca (a nova filial pode ficar fora do escopo de quem edita). Sem a permissão, a filial preenchida
  fica travada. Cliente sem filial pode ganhar uma.
- **Contatos** (só no cadastro; na edição, contatos são geridos na ficha): lista dinâmica
  (`useFieldArray`) com adicionar/remover animados, marcação de principal e estado vazio. O
  `initialContact` (atendimento) pré-preenche o primeiro contato.
- Lista: sem filiais na empresa, o filtro de filial some e a coluna vira "Localidade"; ficha e
  perfil omitem a filial de cliente sem filial. Campos personalizados marcados viram coluna e
  filtro (`campos=` na URL; `modules/custom-fields.md`, "Uso").

`OptionTabs` (`src/components/crm/option-tabs.tsx`) é o seletor reutilizável para "escolher uma
opção de uma lista pequena" (cópia do seletor CIF/FOB do Smart Desk), com cor ativa `primary` do
tema da empresa e navegação por setas (`radiogroup`).

## Escopos (`@nandobfer/perfix`)

`CLIENT_SCOPE_FIELDS = { filial: "filialId", carteira: "vendedorId" }` em `client-access.ts`.

- Vendedor (filial + carteira): vê clientes das suas filiais que são seus e — só com "Ver o Bolsão"
  (`conversations.bolsao`) — os sem vendedor (o Bolsão). Sem a chave, `clientScopeFilter`
  (`withoutUnassignedClients`) deixa só os próprios em todo lugar (lista, ficha 404, exportação,
  público e clientes da campanha) e não se cadastra cliente sem vendedor (403 `OUT_OF_SCOPE`).
  Perfil sem carteira restrita continua vendo os clientes das filiais, com ou sem a chave.
- Gerente (filial): todos os clientes das suas filiais. Diretoria/Admin: todos.
- Cliente fora do escopo responde **404** (como se não existisse).
- Ao gravar, `assertClientPlacement` exige que o registro resultante fique dentro do escopo de quem
  grava (ninguém cadastra cliente que não veria → 403 `OUT_OF_SCOPE`).
- Filtros de tela (filial, vendedor, "Bolsão") só restringem dentro do escopo. A opção "Bolsão"
  (`vendedor=sem`) só aparece com "Ver o Bolsão"; sem ela, o valor vindo de um link é ignorado (tela e API).
- Cliente sem vendedor aparece como **"Bolsão"** na lista, na ficha, na página do cliente (cabeçalho e
  campo Vendedor do card "Dados do cliente") e no painel do Atendimento (`clientSellerLabel`; vendedor
  sem perfil = "Vendedor sem acesso"). O seletor do cadastro continua "Sem vendedor".

## Bolsão de clientes

Base da aba Bolsão da Minha carteira (ver `portfolio.md`) e da tela Carteiras (ver `portfolios.md`).

- `Client.bolsao: { desde, motivo, deUserId } | null` — presente só enquanto o cliente está sem dono.
  Motivos (`utils/client-bolsao.ts`): `devolvido` ("Devolvido por {nome}"), `sem_contato` ("Voltou de
  {nome} por falta de contato", produzido pela rotina da carteira, `portfolios.md`), `sem_venda` ("Voltou de {nome} sem venda em {N} dias", com
  `bolsao.dias`; Prazo para vender cliente do Bolsão), `sem_acesso_filial` ("Vendedor sem acesso à
  filial", ainda sem produtor), e `nunca_teve_dono`. `bolsaoTransition` (pura) decide a marca em todo
  ponto que grava o vendedor: `setClientSeller` (devolução → `devolvido` com o dono anterior; publica
  `client-bolsao-changed` `{ clientId, noBolsao }` no canal da filial, e `useClientsRealtime` refaz as
  consultas de clientes), cadastro/edição, importação por planilha e sincronização da fonte (que
  nunca define o vendedor: cliente novo da fonte entra como `nunca_teve_dono`). Continuar sem dono
  mantém o "desde".

## Dono do cliente e Histórico da carteira

- Cada cliente tem **um único vendedor dono** (`Client.vendedorId`) ou nenhum (Bolsão). O dono é
  gravado **só pelas regras do CRM**: a sincronização da fonte de dados **não define nem altera** o vendedor (o
  `vendedorEmail` da fonte é ignorado; os demais dados continuam vindo dela).
- Eventos que trocam o dono e o evento gravado:
  - **Assumir do Bolsão** (`bolsao`), **Atribuir conversa do Bolsão** (`atribuicao`), **Vincular
    contato** de conversa com responsável a cliente sem vendedor (`vinculo`), **Devolver** pelo dono
    (`devolucao`) — todos por `setClientSeller` (`conversations/services/portfolio-effects.ts`);
  - **Fechou a venda** (`venda`): converter o lead no funil (cotação aceita) ou "Marcar como
    aprovada" uma proposta → o **responsável pela venda** (o da proposta, senão o do lead) vira o dono
    (`claimClientOnSale`, `clients/services/client-owner-sale.ts`), **mesmo que o cliente seja de outra
    vendedora**; o histórico registra "Fechou a venda" com o dono anterior e o novo, sem aviso a quem perdeu.
    Venda pela própria dona (só encerra o Prazo para vender cliente do Bolsão), sem responsável, do provisório
    da cobertura temporária ou desfazer a aprovação: o dono não muda. Falha nesse efeito vai para o log e não
    derruba a venda;
  - **Importação de planilha** (`importacao`, só quando o vendedor da planilha é outro), **cadastro**
    já com vendedor (`cadastro`) e **edição** do vendedor no formulário (`edicao`).
  - **Tela Carteiras** (`portfolios.md`): transferência em lote (`transferencia`, "Transferido por {nome}";
    sem dono antes, `atribuicao`), pedido aprovado (`pedido`, "Pedido aprovado por {nome}"), atendimento de
    "Pedir mais clientes" (`atribuicao`) e Devolução ao Bolsão (`sem_contato`, "Voltou ao Bolsão por {X} dias
    sem contato", com `dias` na entrada).
  - **Prazo para vender cliente do Bolsão** (`portfolios.md`): volta sem venda (`sem_venda`, "Voltou ao
    Bolsão sem venda em {N} dias", com `dias`).
  Transferir conversa continua trocando só quem atende. Cobertura temporária não troca o dono.
- **Contato da carteira**: `Client.carteiraContatoEm` (mensagem de uma pessoa, venda no CRM, tarefa
  concluída, entrada na carteira atual) e `carteiraAviso` (aviso da devolução já dado); ver `portfolios.md`.
- **Histórico permanente** em `Client.carteiraHistorico [{ de, para, em, evento, porId }]`, gravado no
  mesmo update da troca (`portfolioPush`, `services/client-portfolio-store.ts`), além da auditoria
  `Cliente/ATRIBUIR` (com `evento`) ou `ATUALIZAR`. Sem migração: trocas anteriores não aparecem.
- **Bloco "Histórico da carteira"** (`ClientPortfolioHistory`) na Visão geral da página do cliente e na
  ficha do funil: um **período por dono** (`buildPortfolioPeriods`, puro), do mais recente ao mais
  antigo — o dono (ou "Bolsão"), "Desde dd/MM/aaaa" ("Antes do histórico" para o dono que já existia
  antes da primeira troca), "até dd/MM/aaaa" (ou o selo "Atual"), o evento de entrada e o de saída.
  Textos: "Assumiu do Bolsão", "Atribuído por {nome}", "Vinculou o contato", "Fechou a venda",
  "Importação de planilha por {nome}", "Devolvido por {nome}", "Alterado por {nome}", "Cadastrado por
  {nome}". Sem trocas: "Sem histórico de carteira.". Os períodos vêm no `GET /clients/{id}`
  (`carteiraHistorico`, nomes resolvidos no servidor); lista animada (Framer Motion) e atualização em
  tempo real pelo `client-bolsao-changed`. Permissão: quem vê a ficha (`clients.view` + escopo).
- Migração `client-bolsao` (registry; lotes via `runAfterResponse`, marcador ao terminar): marca os
  clientes já sem vendedor; motivo pela última auditoria `Cliente/ATRIBUIR` que tirou o vendedor
  (`devolvido`, desde a auditoria) ou `nunca_teve_dono` (desde a última alteração — aproximado).
- `GET /api/{slug}/clients/bolsao` (`listClientBolsao`; `clients.view` + "Ver o Bolsão", 403 sem ela):
  clientes sem dono no escopo de FILIAL do usuário (a carteira não restringe; sem filial restrita, a
  empresa toda). Filtros `busca`, `cidade`, `motivo`, `filial`, `esperando=1` ("Com conversa
  esperando"); `offset`/`limit`. Ordem: com conversa no Bolsão do Atendimento primeiro (a mais
  antiga antes), depois por `bolsao.desde`. Item: nome, cidade/UF, filial, situação de compra,
  `ultimaCompraEm` (dica do selo), motivo + `motivoTexto`, `desde` e `conversaEsperando { id, desde }`;
  a resposta traz também `cidades` (as cidades de todo o Bolsão da pessoa, sem os filtros da tela, em
  ordem alfabética: opções do filtro de cidade). Hook `useClientBolsao` (chave sob `["clients", slug]`).
  O item traz `pedido { solicitanteId, solicitanteNome }` quando há pedido de carteira aguardando;
  importância ainda não existe.
- `GET /api/{slug}/branches?para=<recurso>` devolve só as filiais visíveis no escopo do recurso;
  `GET /api/{slug}/members` lista usuários ativos com vínculo à empresa (id, nome, filiais), com
  cache de 30 s (`company-members.ts`, vínculos lidos de `users.atribuicao`).

## Troca de filial

Dois caminhos, sempre com o **motivo** (10 a 500 caracteres, `clientBranchChangeSchema`, o mesmo schema
na API e nos formulários): o botão **"Trocar filial"** ao lado de "Editar dados" na ficha (painel de Clientes e
ficha do Funil, `ClientBranchButton` → `ClientBranchDialog`; a filial e a última troca ficam em `ClientBranchField`) e a aba **Sistema do "Editar dados"** (ver
"Formulário (abas)"). Os dois usam o mesmo endpoint.

- Permissão **`clients.branch.edit`** ("Alterar a filial do cliente", sensível): Diretoria e Gerente
  (bootstrap + migração `client-branch-permission`, uma vez, auditada); o Administrador pelo coringa; o
  Vendedor não recebe.
- `PATCH /api/{slug}/clients/{id}/branch` (`client-branch-service.ts`): o cliente precisa estar no escopo
  de quem troca (fora dele, 404); o **destino pode ser qualquer filial ativa da empresa**, mesmo fora do
  escopo de quem troca (o Gerente passa o cliente da filial dele para outra); mesma filial → 409
  `SAME_BRANCH`; filial inativa ou de outra empresa → 400. Os seletores usam `GET /branches?para=transfer`
  (todas as ativas para quem tem a permissão). Responde só `{ id, filialId, filialNome }`: depois da troca, o
  cliente pode ter saído do escopo de quem trocou.
- **Contatos, leads (inclusive fechados) e conversas** do cliente vão para a nova filial. Auditoria
  `Cliente`/`MOVER` com a filial antiga, a nova, o motivo e quantos leads e conversas foram juntos; tempo
  real (`client-updated`, `lead-updated`, `conversation-updated`) nas filiais antiga e nova.
- **`client-updated` `{ clientId }`** (`clients/services/client-events.ts`) também sai, depois da gravação e
  da auditoria, da edição que muda nome, fantasia, documento, cidade, UF ou campos personalizados (`touchesCard`:
  vendedor, e-mail ou endereço sozinhos não publicam), dos contatos quando mexem no contato principal (criar,
  telefone, promover, arquivar, restaurar, excluir) e da importação que atualizou clientes (um evento só, `{}`,
  com os canais das filiais deles). Quem ouve: o funil, porque o card do kanban mostra esses dados (ZC-46).
- **Histórico permanente** em `filialHistorico [{ de, para, em, porId, motivo }]` no próprio cliente (a
  `audit_logs` é capped e perde eventos antigos). A ficha mostra a última troca embaixo da filial
  ("Alterada por X em dd/mm/aaaa: motivo", `filialAlteracao` no DTO).
- A edição comum (`PATCH /clients/{id}`) **não troca** a filial já preenchida: 409
  `BRANCH_CHANGE_REQUIRES_REASON`. A planilha também não (ver "Importação por planilha").
- **Cliente da fonte** (API de entrada) também troca. A troca manual **prevalece sobre a sincronização**: com
  `filialHistorico`, o motor mantém a filial e não move os contatos. Ainda não há "voltar a seguir a
  fonte" (decidido deixar para depois).

### Histórico de alterações

Botão **"Histórico de alterações"** na ficha (`ClientHistoryDialog`), `GET /api/{slug}/clients/{id}/history`
com `clients.view` e o escopo da ficha (`client-history-service.ts`): as **50 mais recentes**, do mais
recente ao mais antigo — trocas de filial (do `filialHistorico`, com o motivo) e, da `audit_logs`,
cadastro, dados alterados (campo: antes → depois, filial e vendedor pelo nome), opt-out e contatos
(adicionado, alterado, arquivado, restaurado, excluído). O que a `audit_logs` já descartou não aparece.

## Contatos

- Cada contato de cliente tem **celular** (WhatsApp; o único que recebe campanha e conversa) e/ou
  **telefone fixo** (`telefone`, só exibição). Formulários do cadastro e da ficha têm os dois campos
  ("Celular (WhatsApp)" e "Telefone fixo"); a API recusa contato sem nenhum (400 `PHONE_REQUIRED`,
  também ao editar).
- Os campos de telefone (cadastro, ficha, "+ Novo número" da conversa e lead temporário) usam
  `PhoneInput`: máscara ao digitar, `(43) 90000-0001` no celular e `(41) 3333-0000` no fixo; colar com
  `55` sem `+` descarta o código do país; `+`/`0` no início ficam sem máscara. A máscara
  é só apresentação: o valor gravado continua o E.164 do schema.
- **Celular** (`contactCelularSchema`) em E.164 só com dígitos, com a **normalização do canal
  WhatsApp**: `55` + 10 dígitos nacionais recebem o `9` após o
  DDD. DDD sem código do país assume Brasil. `whatsappValido` = celular. Fixo digitado no campo do
  celular é recusado: "É um telefone fixo: informe no campo Telefone fixo".
- **Telefone fixo** (`contactTelefoneSchema`, `normalizeLandline`): DDD + 8 dígitos começando com
  2–5, gravado como o número real (`55` + DDD + 8, **sem** o 9 inserido no celular — o fixo não é canal).
  Celular no campo do fixo: "Telefone fixo inválido: informe DDD e os 8 dígitos". Exibido em cinza,
  com ícone de telefone e "· fixo"; na lista de clientes, contato principal só com fixo mostra o fixo
  com o selo.
- **Legado** (`formatContactPhone`/`contactPhoneKind`): fixo gravado como celular antes do campo
  `telefone` (com o 9, `whatsappValido: false`) continua exibido como fixo.
- Celular único por cliente (409 `CELULAR_TAKEN`) **e na empresa**
  (`services/contact-phone-owner.ts`): um celular ativo pertence a um só cliente. Regra de serviço
  (sem índice único — duplicados antigos continuam gravados) aplicada ao cadastrar e editar contato
  na ficha, no cadastro de cliente (contatos da aba Contatos), no "+ Novo número" da Nova conversa
  e na importação de planilha (linha com "Celular já cadastrado em um contato de outro cliente da
  empresa" ou "Celular repetido na planilha em clientes diferentes"). Recusa: 409
  `CELULAR_TAKEN_COMPANY` com "Este celular já é do contato {nome}, do cliente {nome}" — sem os
  nomes se o cliente dono estiver fora do escopo de quem grava. A sincronização da fonte dona dos
  clientes não aplica essa regra. Celular de um contato **não identificado** (chegou pelo WhatsApp,
  sem cliente) não é recusado: o contato é **vinculado** ao cliente pelo mesmo `linkContact` do
  "Vincular" (conversa, histórico, lead e carteira vêm junto) e recebe o nome e o cargo
  informados; se a conversa dele estiver fora do escopo de quem grava, 409. Os três 409 de celular
  (`CELULAR_TAKEN`, `CELULAR_TAKEN_COMPANY` e o de fora do escopo) levam `details.fieldErrors` no
  campo (`celular` na ficha e na Nova conversa; `contatos.<n>.celular` no cadastro de cliente, pelo
  índice do contato), além dos donos do número quando estão no escopo: a mensagem aparece no Celular
  do contato, com o foco nele e sem toast — no cadastro, com a aba Contatos aberta e marcada; na
  ficha, com o formulário aberto. Exatamente um
  principal: o primeiro contato nasce principal; marcar outro desmarca o anterior; remover o
  principal promove o mais antigo; desmarcar o principal sem escolher outro é recusado (409).
- **Ficha**: cada contato tem editar (nome, cargo, celular e fixo; na edição só os telefones
  alterados são enviados), tornar principal e remover (`ContactsSection` → `ContactRow` +
  `ContactForm`).
- **Atalho do WhatsApp** em cada contato (`ContactWhatsAppAction`, antes do lápis; ficha, painel de
  Clientes e painel do Atendimento): com conversa, abre `/{slug}/atendimento?conversa={id}`; sem, abre a
  **Nova conversa** (`NewConversationDialog`, a mesma do botão "Iniciar conversa" da ficha e do
  Atendimento) com o cliente e o contato já escolhidos, aplicando a regra do contato (janela aberta →
  abre a conversa; outro responsável/Bolsão → motivo; senão, template — ver Conversas). A conversa vem
  no DTO do contato (`conversaId`, só no detalhe — `contactConversationIds`): uma por
  contato, **só a que a pessoa vê** (`conversations.view` + escopo filial/carteira; fora do escopo vale
  como "sem conversa", sem revelar a de outra carteira). Some sem WhatsApp válido (contato só com fixo) ou
  sem `conversations.view`; bloqueado, com o motivo na dica, com o cliente em opt-out ou sem
  `conversations.send_template` (o servidor também recusa: `BLOCKED_OPT_OUT`, 403).
- **Cadastro no escopo** (`ClientFormDialog` com `placement`, usado pela Nova conversa): filial e
  vendedor pré-preenchidos com os de quem cadastra (filial: a dele dentro do escopo, ou a única do
  escopo); com carteira restrita, só ele como vendedor, travado. O servidor confere
  (`assertClientPlacement` → 403 `OUT_OF_SCOPE`).
- **Contato da fonte dona dos clientes** (`origem: "fonte"` com o `fonteId` da fonte dona; DTO
  `fonte` = nome da fonte, senão `null`): selo com o nome da fonte; **nome e cargo editáveis,
  celular e fixo travados** (o formulário mostra só nome e cargo, com "Celular e telefone vêm do
  {fonte}: para corrigir, altere no {fonte}"; a API recusa telefone diferente com 409
  `SOURCE_MANAGED`). Contato de uma fonte que deixou de ser dona volta a ser editável e removível.
- **Arquivar** (contato da fonte dona): "remover" pede confirmação e grava `arquivadoEm` (some o
  principal, que passa adiante), em vez de apagar — apagado, a sincronização o traria de volta. O
  arquivado some da ficha, do público de campanha e do painel (consultas com `arquivadoEm: null`);
  a sincronização nunca mexe em `arquivadoEm`. **Restaurar**: adicionar de novo um contato com o
  mesmo celular reativa o arquivado (nome e cargo novos), sem duplicar. Auditoria `ATUALIZAR` com
  `arquivadoEm` antes/depois.
- Contato com `clientId: null` = **contato não identificado** (número desconhecido que falou com a
  empresa; nasce sem filial — não há filial de entrada, #12); criado pelo roteamento inbound (módulo de atendimento), único por celular
  na empresa. Nunca entra em público de campanha nem no funil.

## Memórias

A ficha (lead, cliente e ficha lateral) mostra **dois blocos**, com nomes diferentes:

- **Memórias do vendedor** (`MemoriesSection`, "N/8 ativas"): escritas pela equipe com
  `clients.memories`, regras abaixo.
- **Memórias do agente** (`ClientAgentMemories`, ZC-74): lista expansível das memórias do contato
  criadas pelo Agente Vendedor em todos os contatos do cliente (até 20 ativas por contato). Cada item
  mostra o título, o nome do contato (cliente com mais de um) e a prévia do texto em duas linhas;
  clicar abre o texto completo e clicar de novo fecha. Só aparece quando há alguma ativa (some
  enquanto carrega; erro ao carregar mostra o aviso com "Tentar novamente"). Com
  `conversations.contact_memories`, arquiva (toast com "Desfazer") e restaura as arquivadas recentes,
  como nas Memórias do vendedor; sem ela só lê. Nenhum id aparece. Detalhes em `sales-agent.md`,
  "Memórias do agente".

Memórias do vendedor:

- 10–160 caracteres, no máximo **8 ativas** por cliente, sem duplicata (comparação sem acento,
  caixa, espaços extras e pontuação final) — `checkNewMemory`.
- Remover **arquiva** (`ativa=false`, `arquivadaEm`); o toast oferece "Desfazer" e a lista mostra
  as arquivadas recentes com "Restaurar" (restaurar respeita o limite de 8).
- Resposta otimista no cliente (`useMemoryMutation`), revertida com toast em falha.

## Importação por planilha

Na lista de clientes, o botão **Importar ▾** (`ClientImportControls` sobre o `ImportMenu` de
`src/features/spreadsheet-import/components/`, o mesmo de produtos e ofertas; `clients.import`) tem
"Clientes e contatos", que abre a escolha do arquivo, e "Baixar modelo de clientes".

Fluxo genérico em `src/features/spreadsheet-import/` (cópia generalizada da importação de fretes do
Smart Desk): modelo `.xlsx` → upload (react-dropzone) → `POST .../import/validate` (servidor
classifica cada linha: `nova | atualizacao | erro` + motivo) → prévia com contadores animados →
`POST .../import` revalida e grava **só as válidas**. Limite de **5.000 linhas** (recusado inteiro
no navegador e no schema). Cabeçalhos normalizados sem acento (`"Razão social"` → `razao_social`).

- Permissão própria `clients.import` (403 mesmo com `clients.edit`).
- **Campos personalizados das pessoas** viram colunas extras do modelo (rótulo no cabeçalho), validados
  como na tela; célula vazia não apaga (`modules/custom-fields.md`, "Entrada pela planilha").
- Uma linha por contato; as colunas do cliente se repetem. Colunas do modelo: Documento, **Tipo de
  pessoa**, Razão social, Nome fantasia, Cidade, UF, E-mail, Logradouro e número, Complemento, Bairro, CEP,
  Filial código, Vendedor e-mail, Contato nome, Contato cargo, Contato celular, **Contato telefone fixo**,
  Contato principal (Sim/Não). E-mail e endereço são opcionais e seguem os schemas do cadastro
  (`clientEmailSchema`, `clientAddressSchema`); vazios não apagam o que o cliente já tem.
- **Documento opcional** (ZC-43, pedido do dono): linha sem documento passa, com a mesma regra de nome
  do cadastro (`clientNameIssues`: PF exige o nome completo na coluna Razão social; PJ, razão social ou
  nome fantasia, e sem razão social a fantasia vira o nome). **Tipo de pessoa** (opcional: PF/PJ,
  "Física"/"Jurídica"): vazio = deduzido do documento, ou PJ sem documento; ilegível ou em conflito com o
  documento → erro. O tipo é gravado no cliente.
- **Cliente sem documento é identificado pelo nome** (`razaoSocial` gravada, escrita igual) entre os
  clientes da empresa **sem documento**: um encontrado → atualização; nenhum → cliente novo; mais de um
  → erro "Mais de um cliente sem documento com este nome na empresa: informe o documento". Na planilha,
  linhas sem documento com o mesmo nome são o mesmo cliente (chave `nome:{nome}`).
- **Fixo**: a coluna "Contato telefone fixo" grava o fixo (sem o 9); fixo posto na coluna de celular
  (comum em planilhas de outros sistemas) vai sozinho para o fixo. Contato só com fixo vale
  (contato por `{ clientId, celular: null, telefone }`, `whatsappValido: false`); o principal pode
  ser ele.
- **Cliente da fonte dona** (API de entrada — `modules/data-sources.md`): a planilha **não
  sobrescreve** os campos da fonte (razão social, fantasia, cidade, UF, e-mail, endereço, filial);
  só atualiza o vendedor (a fonte não define o vendedor) e os contatos. A prévia mostra a
  linha em amarelo com o aviso "Cliente do {fonte}: só vendedor e contato são atualizados"
  (`aviso` em `ValidatedImportRow`).
- Filial código: obrigatória se a empresa possui filiais; se não possui, deve ficar vazia (erro
  "Esta empresa não possui filiais"). Cliente que **já tem filial não muda de filial** pela planilha
  (troca só pela ficha, com motivo): a linha passa com o aviso "Filial não alterada: para trocar, use
  "Trocar filial" na ficha do cliente"; a planilha só preenche filial vazia.
- Erros por linha: documento preenchido e inválido, tipo de pessoa inválido ou em conflito com o
  documento, nome ausente ("Nome completo obrigatório (coluna Razão social)" / "Razão social ou nome
  fantasia obrigatório"), razão social ou nome fantasia com emoji
  ("Razão social com emoji: remova os emojis"), UF inválida, filial inexistente/inativa
  na empresa, vendedor sem acesso à empresa, e-mail/endereço/fixo inválido, celular inválido para
  WhatsApp, contato sem celular nem fixo,
  documento (ou cliente sem documento) repetido com dados diferentes do cliente ou com o mesmo contato,
  cliente existente ou destino fora do escopo de quem importa.
- Gravação por `bulkWrite` com upsert: cliente por `{ companyId, documento }` ou, sem documento, por
  `{ companyId, _id }` (o do cliente encontrado pelo nome ou um id novo, gravando `documento: null`), contato por
  `{ companyId, clientId, celular }` (ou, só com fixo, `{ clientId, celular: null, telefone }`). Reimportar atualiza, nunca duplica; vendedor vazio não apaga
  a carteira; opt-out nunca é tocado. Principal da planilha é respeitado e todo cliente com
  contatos termina com exatamente um principal.
- AuditLog `IMPORTAR` (entidade `ImportacaoClientes`) com `criadas`, `atualizadas` e `recusadas`.

### Limite de clientes do plano (ZC-12)

Cadastrar cliente (tela ou cliente novo criado pelo Atendimento ao vincular contato) e importar planilha passam pelo
limite "Clientes cadastrados" do plano da empresa (`modules/company-plan.md`). Na importação, a prévia e a gravação
contam os clientes novos (um por documento ou, sem documento, por nome); passando do saldo, a importação inteira é bloqueada (409
`PLAN_LIMIT_REACHED`, "Esta operação precisa de {n}, e restam {saldo}.") e nada é gravado nem auditado.

### Cliente garimpado (Agente Garimpeiro, ZC-50)

O Agente Garimpeiro cadastra o cliente PJ pelo mesmo `createClient` (mesmo limite do plano, auditoria e eventos), com
`garimpagem: { runId, em, barrada }`. A filial vem do endereço (ativa da mesma cidade e UF; sem ela, a única ativa da
UF); sem decisão, o cliente fica **sem filial** (`allowNoBranch`, só nesse caminho). Os **campos personalizados** do
cliente (ex.: Categoria) são preenchidos na entrega (`clients.campos`, ZC-54) com o mesmo validador do cadastro: o
agente preenche os ativos das pessoas sem permissão própria quando tem evidência, e o **obrigatório da ficha é
exigido** (sem ele, não cadastra); campos da fonte e com permissão ficam fora. Desqualificar o lead grava
`garimpagem.barrada` com o motivo. Ver `garimpeiro.md`.

## Período da última compra e exportação

- **Filtro "Período da última compra"** na lista de Clientes, ao lado de "Situação de compra" (que continua
  igual) e com a mesma regra de visibilidade: só aparece quando a fonte dos clientes já sincronizou.
  Seletor de datas (`LastPurchasePeriodFilter` sobre o `PresetDateRangeFilter`) com atalhos "Há mais de 6
  meses", "Há mais de 12 meses" (só o fim do período) e "Entre 12 e 24 meses". Na URL como
  `compraDe`/`compraAte` (`AAAA-MM-DD`, padrões omitidos). No servidor (`buildClientListFilter`), os dias são
  **inclusivos** em `ultimaCompraEm` (UTC, como a data exibida); uma ponta só é limite aberto; com o
  período ativo, quem não tem compra registrada fica de fora; combina por E com os demais filtros. Data
  inválida ou início depois do fim → 400.
- **Exportar** (`POST /api/{slug}/clients/export`, `clients.export`, `client-export-service.ts`): botão
  "Exportar ▾" no cabeçalho da lista (`ClientExportMenu`) e a barra fixa da seleção (`ClientSelectionBar`).
  Exporta os **clientes marcados** (caixas na `ClientTable`, Shift marca o intervalo, o cabeçalho marca os
  carregados; "Selecionar todos os N do filtro") ou, sem seleção, **todos os do filtro**. O corpo é
  `{ formato: "completa" | "campanha", selecao: { tipo: "ids", ids } | { tipo: "filtro", filtros } }`
  (`clientExportSchema`); o filtro é refeito no servidor e os marcados passam de novo pelo
  `clientScopeFilter` (fora do escopo, inclusive o Bolsão sem a chave, não sai). Mudar o filtro zera a
  seleção. Sem a permissão, nem caixas nem botão.
  - **Planilha completa** (`clientes-AAAA-MM-DD-HHmm.xlsx`, até 20.000 clientes): CNPJ/CPF, tipo, razão
    social, fantasia, e-mail, endereço, cidade/UF, filial (empresa com filiais), vendedor ("Bolsão" sem
    vendedor), contato principal com celular e fixo, opt-out, última compra e situação (fonte
    sincronizada), importância e os campos personalizados que a pessoa vê (campo com permissão própria
    some sem a chave).
  - **Lista para campanha** (`lista-campanha-AAAA-MM-DD-HHmm.xlsx`, até 5.000 = `AUDIENCE_LIST_MAX`): o
    mesmo cabeçalho do modelo da lista importada do assistente de campanha (`AUDIENCE_LIST_HEADERS`:
    "CNPJ/CPF", "Cliente (opcional)"), pronta para "Lista de clientes" na etapa de público. Acima do
    limite, a opção fica desabilitada e o servidor responde 409 `EXPORT_TOO_LARGE`; nenhum cliente → 409
    `EXPORT_EMPTY`.
  - Auditoria `EXPORTAR` (entidade `Cliente`, `entidadeId: "exportacao"`, `{ formato, total, selecao }`) e
    log Pino com `companyId`, sem documentos.

## Ficha: painéis da fonte — histórico de compras, crédito e frota

Mecanismo genérico (`modules/data-sources.md`, "Painéis da ficha"): os cartões
(`ClientSourcePanels`) e o aviso da situação da fonte (`SourceStatusNotice`) só aparecem quando a
fonte dona dos clientes tem um provedor de painéis. Hoje nenhum conector tem (`PANEL_PROVIDERS = {}`),
então a ficha não mostra esses cartões. As permissões `clients.purchases.view` e
`clients.credit.view` continuam no catálogo para quando houver.

## Página do cliente

- Endereço compartilhável `/[slug]/clientes/{clienteId}`. Clicar num cliente da lista ou cadastrá-lo
  pelo cadastro rápido abre a página (o painel lateral não abre mais a partir da lista).
- **Linha da lista em camadas (ZC-68)**: a linha da `ClientTable` é um `<button>` "Abrir ficha de {razão social}"
  que cobre a linha, com o conteúdo por cima em `pointer-events-none`. A coluna de campo personalizado Texto cujo
  valor é um site mostra um link em nova guia, fora do botão e numa camada acima: clicar nele não abre a ficha
  (ver `custom-fields.md`, "Link no valor de campo Texto"). Os elementos com dica (`title`: telefone fixo,
  situação de compra) voltam a receber o mouse (`[&_[title]]:pointer-events-auto`), então a dica aparece ao
  passar o mouse, e o clique neles sobe até o conteúdo da linha, que também abre a ficha.
- **Volta para a lista:** a lista guarda a query string (busca e filtros) na sessão, como toda lista com
  filtros na URL (`useUrlFilters` → `rememberListSearch`). O caminho no topo da tela
  ("Zaturno › {CRM} › Clientes › {razão social}") e o "Voltar aos clientes" do cliente não encontrado
  voltam para `/clientes{busca}`. Sem nada guardado (link aberto direto), volta para a lista sem
  filtros. O link da página nunca carrega os filtros da lista.
- **Cabeçalho:** razão social, selo **Opt-out**, documento formatado · nome fantasia e só duas
  ações: **Ver no funil** (o cliente tem lead e a pessoa tem `funnel.view`; leva à ficha do funil
  `/[slug]/funil/{clienteId}`, que não muda) e **Editar dados** (`clients.edit`, o `ClientEditDialog`).
- **Linha de dados principais:** filial (só com filial), cidade/UF (ou "—"), vendedor (ou "Sem
  vendedor"), e-mail com `mailto:` e endereço (só quando houver). Abaixo: situação de compra, tags
  de perfil e os campos personalizados em destaque.
- **Abas** (`?aba=historico`; padrão `visao-geral` fora da URL): **Visão geral** e **Cotações e
  propostas** (com a contagem dos documentos vigentes: cotações não canceladas + propostas vigentes,
  nunca as canceladas). A segunda aba aparece com `proposals.view` **ou** `quotes.view`; sem as duas,
  ela não existe, nem quando o link a pede (abre na Visão geral). Com essa aba selecionada, o switch
  **"Mostrar canceladas"** aparece na mesma linha das abas, à direita. Os filtros e a página do
  histórico (`categoria`, `status`, `envioDe`/`envioAte`, `vencDe`/`vencAte`, `pagina`; os antigos
  `tipo`, `situacao` e `resultado` dos links já compartilhados viram `categoria`/`status` e saem da
  URL na próxima troca) também ficam na URL; ver `proposals.md`, "Histórico na página do cliente".
- **Visão geral** (duas colunas; uma em telas estreitas): à esquerda, o aviso de opt-out (motivo e
  "Ele não recebe campanhas."), o card **Dados do cliente** (campo vazio = "Não informado", exceto o
  Vendedor, que segue `clientSellerLabel` como o cabeçalho — sem vendedor = "Bolsão" —, com as
  ações **Trocar filial** e **Histórico de alterações**, mesmas regras de antes), as informações
  adicionais (`ClientCustomFieldsSection` com `emptyLabel="Não informado"`) e os painéis da fonte.
  À direita: a conversa (`conversations.view`; iniciar conversa com `conversations.send_template` e
  sem opt-out), os contatos, o **Histórico da carteira** e as memórias. Todos os blocos
  mantêm as regras de quem vê e quem edita.
- **Não encontrado:** cliente inexistente, fora da carteira/filial ou de outra empresa (a API devolve
  404 e o `useClient` não tenta de novo) mostra "Cliente não encontrado" / "Ele não existe ou está
  fora da sua carteira." com **Voltar aos clientes**, sem nenhum dado e com a mesma mensagem nos três
  casos. Outros erros mostram o `ErrorState` com tentar de novo.
- Permissões: nenhuma nova (`clients.view` abre a página; `clients.edit`, `funnel.view`,
  `quotes.view`, `quotes.send`, `proposals.view` e `proposals.create` controlam as ações e a aba).

## Importância do cliente

Cada cliente tem a **Importância** — **Alta**, **Média**, **Baixa** ou **Sem compra** — calculada pelo
**faturamento dos últimos 12 meses** e gravada em `clients.importancia { nivel, ordem (1–4),
faturamento12m, calculadaEm }`. Feature `src/features/client-importance/` (motor puro
`engine/importance.ts`, serviço `services/importance-service.ts`, configuração
`services/importance-settings-service.ts`, selo, filtro e card).

- **Faturamento de 12 meses** (`revenueOf`): o total informado pela fonte (`totalCompra12m`: o campo
  `faturamento12m` da API de entrada, ver `data-sources.md`); sem ele, a soma das compras gravadas
  pelas conversões no CRM (`client_purchases` origem `crm`, itens aceitos da cotação, últimos 12 meses).
- **Curva de Pareto** (`classifyImportance`), comparando com **todos** os clientes da empresa (sem
  olhar filial nem escopo): clientes com faturamento do maior para o menor; cada um olha a soma dos
  **anteriores** em % do total — abaixo do corte de Alta (padrão 80%) → Alta; abaixo do de Média
  (padrão 95%) → Média; o resto → Baixa. O maior cliente é sempre Alta e quem cruza o corte entra na
  faixa; valores iguais ficam na faixa do primeiro. Faturamento 0 → Sem compra. Cliente ainda sem
  cálculo conta como Sem compra (DTO e filtro).
- **Quando calcula** (grava só o que mudou e publica `clients-importance-updated`, payload vazio, em
  `-all` e nos canais das filiais; `useClientsRealtime` refaz `["clients", slug]`): rotina
  `carteira-importancia` dos Crons (diária às 06:30, mesmo motor no Docker e na Vercel); na hora, ao
  mudar os cortes; depois da resposta (`scheduleImportanceRecalc`) ao converter/reabrir lead, no fim
  do recebimento de clientes pela API de entrada; e uma vez na migração
  `client-importance` (depois da resposta).
- **Onde aparece** (quem vê o cliente vê a importância e o faturamento): selo `ImportanceBadge`
  ("Importância alta/média/baixa" ou "Sem compra em 12 meses"; dica "Calculada pelo faturamento dos
  últimos 12 meses." + o valor) na lista de Clientes (coluna **Importância**), na Minha carteira e
  na ficha (página, painel lateral, ficha do Funil e painel do Atendimento, `ClientImportanceFacts`:
  selo e, abaixo da última compra, "R$ {valor} em 12 meses" ou "Sem faturamento em 12 meses").
- **Filtro Importância** (`importancia[]`, várias opções, `ImportanceFilter`) em Clientes e na Minha
  carteira, na URL.
- Configuração dos cortes: `settings.md`, "Aba Carteira". Ordem da Minha carteira: `portfolio.md`.

## Auditoria e logs

`recordAudit` com `companyId` em criar/editar cliente (diff), contatos (criar/editar/remover),
memórias (criar/arquivar/restaurar), importação e exportação (`EXPORTAR`). Pino via `loggerFor({ companyId, userId })`.

## Testes

`__tests__/features/clients/{document,memories,client-schema,ClientFormDialog}.test.ts(x)`,
`__tests__/components/crm/option-tabs.test.tsx`, `__tests__/app/api/clients.test.ts`,
`__tests__/app/api/clients-import.test.ts`, `__tests__/features/spreadsheet-import/workflow.test.tsx`,
`__tests__/features/clients/client-purchases-ui.test.tsx` (coluna e filtro de compras),
`__tests__/features/clients/purchase-status{,-ui}.test.ts(x)` (faixas, regra da filial × empresa, filtro, rotas, card e selo),
`__tests__/features/clients/{client-source-panels,source-status-notice}.test.tsx`,
`__tests__/features/data-sources/panels-service.test.ts` e
`__tests__/app/api/client-panels-routes.test.ts` (painéis da fonte na ficha, inclusive a frota) e
`__tests__/features/clients/address.test.ts` (endereço numa linha) e
`__tests__/app/api/cep.test.ts` (busca de CEP), `__tests__/features/clients/landline.test.ts`
(telefone fixo) e `__tests__/features/clients/contacts-section.test.tsx` (telefones na ficha),
`__tests__/features/clients/client-search.test.ts` (busca por celular/fixo do contato),
`__tests__/features/clients/{client-page,client-list-navigation}.test.tsx` (página do cliente e
abertura pela lista), `__tests__/features/client-importance/*.test.ts(x)` (Importância: motor,
cálculo, rota da configuração, selo e card), `__tests__/app/api/clients.test.ts` (período da última compra
e exportação) e `__tests__/features/clients/client-export-ui.test.tsx` (barra da seleção e filtro de período).

## Agente Classificador na ficha e na lista

Com o Classificador ligado:
- a lista ganha a coluna Classe e os filtros `classe`/`recompra` na URL;
- a ficha mostra o selo da classe com a nota, a recompra, a próxima compra prevista, "Por que
  {classe}?" e "Era {classe} até {data}." (`ClientClassificadorFacts`).

A última compra e a frequência média vêm das conversões (compras guardadas em `client_purchases`). Ver `classificador.md`.

## Localização e visitas do cliente

`Client.localizacao` (`origem: checkin | manual`) é definida pelo primeiro check-in com localização ou
corrigida na ficha por quem tem `clients.edit` (`PUT /api/{slug}/clients/{id}/location`, auditada em `Cliente`
com antes/depois). `Client.ultimaVisitaEm` = último check-out (ciclo de visita). A ficha ganha o **Histórico de
visitas** (`visits.view`) e o botão Check-in no cabeçalho (Visitas ligado). Ver `visits.md`.

## Abas com caminho próprio (ZC-27)

A ficha do cliente tem as abas **Visão geral** e **Cotações e propostas** no caminho (`/{empresa}/clientes/{id}/visao-geral|historico`, ZC-27), com os filtros do histórico na query string; a aba do histórico só existe com `proposals.view` ou `quotes.view`, e o endereço antigo `?aba=historico` redireciona para o caminho. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).

## Origem e jornada (ZC-93)

A ficha mostra a seção **Origem e jornada** antes do histórico: aquisição, primeira e última origens, interações paginadas e a autorização publicitária de cada contato. Aparece com `marketing.view`, `marketing.consent` ou `marketing.privacy`. Ver `marketing.md`.
