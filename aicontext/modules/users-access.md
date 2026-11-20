# Módulo: Usuários e acesso às empresas

## Onde fica cada dado

| Dado | Onde | Observação |
|---|---|---|
| Autenticação | **A definir — Auth.js** | Hoje não há login nem sessão: `getSessionAuthId()` devolve `null`. Ver `docs/todo-auth.md` |
| **Atribuições** (cargos + vínculos empresa/filial) | Mongo, `users.atribuicao` | Store do `@nandobfer/perfix` (`createMongoAssignmentStore`, `src/lib/auth/assignment-store.ts`), pela conta `authId`; só o servidor escreve |
| Definições de cargos (permissões, escopos, hierarquia) | Mongo (`roles`, `role_hierarchy`) | `getRolesByIds` em `src/lib/auth/access.ts` |
| Perfil (nome, e-mail, celular, foto `fotoKey`, ativo, última empresa) | Mongo (`users`) | O `_id` é o id usado como responsável nos dados de negócio; `authId` é o id da conta de login |
| Celular | Mongo (`users.telefone`, E.164 só com dígitos) | Lido pelo WhatsApp; gravado pelo admin e pelo "Meu perfil" |

Formato da atribuição (`src/lib/auth/assignment.ts`, puro):

```json
{ "roles": ["<roleId>"], "extra": { "empresas": [{ "companyId": "<id>", "filiais": ["<id>"], "regionais": ["<id>"] }] } }
```

Ids inválidos e empresas repetidas são descartados na leitura (nunca ampliam acesso); atribuição
ausente ou quebrada = sem cargos e sem empresas. Vínculo antigo sem `regionais` é lido como `[]`.

### Vínculo local × externo

Uma empresa pode ser apagada do banco, então a atribuição pode trazer `companyId` que o banco não
conhece mais. A tela **só administra os vínculos com empresas que existem** (`splitCompanyLinks` em
`src/features/users/services/user-admin-service.ts`, leitura em lote sem N+1):

- **Vínculo local**: o `companyId` existe em `companies` (ativa ou não). Filiais e regionais (ativas)
  que não existem mais ou são de outra empresa são descartadas sem erro na leitura e na gravação.
- **Vínculo externo**: o `companyId` não existe em `companies`. Fica fora da tela
  (`AdminUserDto.empresas` só tem locais), nunca bloqueia a validação, nunca entra na auditoria e
  toda gravação o devolve intacto.
- O payload continua validado estritamente: empresa/filial/regional desconhecida **pedida** pelo
  cliente é 400 (`INVALID_COMPANY`/`INVALID_BRANCH`/`INVALID_REGION`).
- O acesso (`listUserCompanies`, contexto da empresa) parte das empresas do banco, então vínculo
  externo não aparece nem gera erro.

### Vínculo por regional

- Numa empresa, o usuário enxerga as **filiais vinculadas direto + as filiais das regionais
  ativas vinculadas**, sempre da mesma empresa do vínculo (`expandRegionalLinks`,
  `src/lib/auth/regional-links.ts`). O escopo continua sendo `filial`; nada muda nos módulos.
- A expansão é feita **a cada requisição** (não fica gravada na atribuição): filial nova na regional,
  ou que mudou de regional, muda o acesso na hora; regional desativada deixa de dar acesso.
- Pontos que expandem: montagem do usuário em `server.ts` (contexto, `/api/users/me` e canais do
  Pusher usam o resultado) e `listCompanyMembers` (seletores de responsável e rodízio).
- Regional de outra empresa é ignorada; restrição por filial sem filial e sem regional segue
  sendo **nenhum dado**. Perfil com escopo `filial` aceita membro que tenha só regional
  (`hasAssociatedBranch`).

## Leitura por requisição (`src/lib/auth/server.ts`)

1. `getSessionAuthId()` (`src/lib/auth/session.ts`) → id da conta (`authId`) ou `null`.
   **TODO(Auth.js)**: hoje sempre `null` (sem sessão: páginas mandam ao `/sign-in`, APIs respondem 401).
2. Perfil no Mongo pelo `authId`. Perfil inativo ou inexistente → sem acesso.
3. Atribuição lida do próprio perfil (`users.atribuicao`).
4. Cargos carregados do Mongo com a posição da hierarquia → `buildAuthContext`.
5. "Visualizar como" (só administrador real): `getAuthResolution` lê o cabeçalho
   `x-zaturno-view-as` (ou, nas páginas, o cookie da aba) e monta o contexto **efetivo** com
   `applyViewAs`. `auth.userId`/`authId`/`user` continuam sendo de quem está logado (autoria,
   auditoria, notificações); `auth.subjectId` é o dono dos "itens próprios" (carteira, "Meu dia",
   "Meus resultados"); `auth.companyLinks` são os vínculos efetivos. Ver `permissions.md`,
   "Visualizar como".

Mudanças de cargo/vínculo valem na próxima requisição (a atribuição é lida do perfil a cada vez).

No navegador, `src/features/auth/session-client.ts` expõe `useSessionStatus()` (deduzido do
`/api/users/me`: 401 = `unauthenticated`) e `signOut()` (hoje só navega para `/sign-in`), usados
pelo menu do usuário e pelas telas de bloqueio. O `middleware.ts` é uma passagem e mantém a lista
`PUBLIC_ROUTE_PATTERNS` para o Auth.js. A tela `/sign-in` mostra "Em desenvolvimento".

## Primeiro administrador — `scripts/bootstrap-admin.ts`

Não existe "primeiro usuário vira admin" nem webhook. O admin inicial é criado por script
(sem entrada no `package.json`; roda com `tsx`):

```bash
npx tsx scripts/bootstrap-admin.ts --email admin@empresa.com --firstname Ana --lastname Souza \
  --celular 41999999999 [--company acme] [--mongohost 127.0.0.1]
# Docker:
docker compose --profile dev run --rm app-dev npx tsx scripts/bootstrap-admin.ts ...
```

- Requer `MONGODB_URI`. O que faltar nos argumentos é perguntado (nome e celular só para usuário novo).
- `--mongohost` (opcional) troca só o host do `MONGODB_URI` do `.env` — para rodar fora do Docker,
  onde o nome do container do Mongo não resolve. Mantém credenciais, porta, banco e opções e
  acrescenta `directConnection=true`; não se aplica a `mongodb+srv`.
- Conecta ao Mongo e roda as migrações (garante os cargos iniciais); faz upsert do perfil **pelo
  e-mail** (usuário novo recebe um `authId` gerado, `$setOnInsert`; volta a ficar `ativo`), grava na
  atribuição o cargo Administrador e, se informada, a empresa; audita (`origem: bootstrap-admin`).
  O celular é obrigatório para usuário novo e validado com DDD.
- **Idempotente**: para um usuário existente, preserva cargos e vínculos e só acrescenta o
  Administrador (e a empresa).
- Lógica em `src/features/users/services/bootstrap-admin.ts` (`provisionUser`).
- **TODO(Auth.js)**: a conta de login (senha) do administrador virá com o Auth.js.

## Cadastro por script — `scripts/cadastrar-usuario.ts`

Mesmo fluxo do bootstrap (`provisionUser`, que o `bootstrapAdmin` chama com o Administrador), para
qualquer perfil. Nenhum e-mail é enviado.

```bash
npx tsx scripts/cadastrar-usuario.ts --email ana@empresa.com --perfil vendedor --celular 41999999999 [--empresa acme] [--filiais 001,002 | --todas-filiais] [--nome Ana] [--sobrenome Souza] [--mongohost 127.0.0.1]
```

- `--celular`: obrigatório para usuário novo; vai para `users.telefone`, também no usuário existente.
- `--perfil`: slug ou nome do perfil (ativo). `--empresa`: slug, **opcional**. `--filiais`: códigos
  das filiais **daquela empresa**, separados por vírgula; código fora da empresa recusa tudo antes de
  gravar. `--todas-filiais`: vincula todas as regionais e todas as filiais da empresa (filial nova numa
  regional vinculada entra sozinha; filial nova sem regional, não). `--filiais` e `--todas-filiais`
  exigem empresa: sem `--empresa`, o script pergunta a empresa e, vazio, encerra com erro.
- **Sem `--empresa`**: o usuário é criado sem vínculo com empresa (auditoria com `empresa: null`) e
  pode ser vinculado depois em `/administracao/usuarios`. Perfil que restringe o escopo `empresa`
  (Diretoria, Gerente, Supervisor, Vendedor) não acessa nenhuma empresa até receber o vínculo; perfil
  sem essa restrição (Administrador) acessa todas as empresas ativas.
- **Acrescenta**, nunca substitui: usuário existente ganha o perfil e a empresa; na mesma empresa, as
  filiais se somam às que já tinha. Reativa e audita (`origem: cadastrar-usuario`, com as filiais).
- Perfil que restringe por filial (Gerente, Vendedor) sem filial nem regional no vínculo: o script
  avisa que o usuário não verá dados (escopo vazio, nunca global).
- Sem permissão de cargo: roda só com acesso ao `.env` (`MONGODB_URI`), como o bootstrap.

## Administração (`/administracao/usuarios`)

- **Cadastrar usuário** (padrão do Smart Desk, sem convite):
  - Campos: nome, e-mail, **celular (WhatsApp)** obrigatório (`celularSchema`: celular com DDD válido
    para WhatsApp, gravado em E.164), ativo, perfis e vínculos.
  - `createAccountWithProfile`: gera o id da conta (`createAccountId`,
    `src/features/users/services/account-admin.ts`; **TODO(Auth.js)**: o id real virá do Auth.js), grava o
    perfil com `telefone` e depois a atribuição (`setAssignment`). E-mail já cadastrado → 409.
  - Não há senha inicial, convite nem e-mail de boas-vindas: o login está em desenvolvimento (o formulário
    avisa). Auditoria `CRIAR` com o celular, cargos e vínculos.
- **Celular na edição**: obrigatório também ao editar (o formulário usa o mesmo schema). A troca grava
  `users.telefone` (`saveUserPhone`, `services/user-phone-service.ts`) e entra na auditoria `ATUALIZAR`.
- Filtros (`UserFilters` sobre o `ListFilters`, estado na URL): busca por nome/e-mail, Perfis,
  Empresas e Status (ativo, inativo; o antigo `status=pendente` da URL é descartado).
- **Editar** cargos/vínculos grava a atribuição (`AssignmentStore.set` → `users.atribuicao`) com hierarquia
  (`canManageUser`, `evaluateRoleAssignment`, piso de chaves sensíveis); ninguém altera os
  próprios cargos nem se desativa; empresas, filiais e regionais validadas contra o Mongo
  (regional precisa ser ativa e da empresa do vínculo: 400 `INVALID_REGION`). A gravação é
  `vínculos pedidos (ou locais atuais) + externos atuais`; a auditoria compara só a parte local,
  então a limpeza silenciosa de filial/regional apagada grava a atribuição (saneia) sem auditoria.
- **Desativar** = `ativo=false` no Mongo: perfil inativo não tem acesso (`server.ts`); reativar = `ativo=true`.
- **Excluir** (`DELETE /api/users/[id]`, `users.edit` — como no Smart Desk, a mesma chave cobre
  cadastrar, editar e excluir): exclusão **definitiva** do perfil no Mongo (a atribuição vai junto).
  Ninguém exclui a própria conta (409 `SELF_DELETE`) nem quem está acima na hierarquia (403
  `HIERARCHY`). Auditoria `EXCLUIR` com os dados anteriores (nome, e-mail, ativo, cargos, vínculos) +
  log estruturado.
- **Resetar senha**: não existe enquanto o Auth.js não entrar (a ação saiu da tabela; ver `docs/todo-auth.md`).
- **Foto**: `GET /api/users` devolve `fotoUrl` (URL assinada do `fotoKey` do Meu perfil, vazia sem
  foto). A tabela mostra o `Avatar` do DS ao lado do nome (iniciais sem foto) e a edição abre a aba
  Geral com um cabeçalho de identidade (foto, nome, e-mail, último acesso). Só exibição: a foto é
  trocada pela própria pessoa no Meu perfil.
- **Tabela**: ações Editar e Excluir (`TableAction`) por linha. `GET /api/users` devolve
  `gerenciavel` (hierarquia calculada para quem lista); fora do alcance ou a própria conta, a ação
  fica desabilitada com o motivo no tooltip. A exclusão é otimista (`useDeleteUser`: a linha sai
  com animação e volta com toast se o servidor recusar), confirmada no `UserDeleteDialog`.
- **Formulário (`UserFormDialog`, padrão do Smart Desk)**: abas **Geral | Perfis | Empresas e
  filiais** com troca animada (`AnimatePresence mode="wait"` + `tabMotionProps`) e painel animado
  na entrada e na saída (`dialogPanelMotion`; o diálogo fica montado 250 ms ao fechar). Ao
  cadastrar é passo a passo — o rodapé mostra "Definir Perfis" → "Vincular Empresas" →
  "Cadastrar", validando a etapa ao avançar; erro de validação leva à aba correspondente.
  - Geral: status (switch), nome, e-mail, celular (`PhoneInput`, "Usado no WhatsApp"), o aviso de que o
    login no CRM está em desenvolvimento (ao cadastrar) e os perfis marcados em leitura com atalho para a aba.
  - Perfis (`UserRoleSelect`): linhas com `PermissionCheckbox`, `RoleChip` (contagem de
    permissões), descrição e tooltip do motivo de bloqueio; "Permissões resultantes"
    (`PermissionSummary`) com a soma dos perfis marcados. Componentes copiados do Smart Desk em
    `src/features/roles/components/permissions/`. `GET /api/users/assignable-roles` devolve
    `descricao`, `permissoes` e `escopos` para isso.
  - Empresas e filiais: quando **todos** os perfis marcados deixam de restringir o escopo
    `empresa` (`grantsAllCompanies`, `src/features/users/utils/company-access.ts`), uma nota animada
    avisa que o usuário acessa todas as empresas ativas e que o vínculo serve só para definir as
    filiais dele numa empresa.
  - Em cada empresa marcada (`UserCompanyLinks`), **árvore empresa → regional → filiais**
    (`groupBranchesByRegion`, `src/features/users/utils/link-groups.ts`): cada regional (por
    código, com a contagem de filiais) traz as filiais dela recuadas; "Sem regional" por último;
    sem regionais cadastradas, a lista é plana. Marcar a regional cobre as filiais do grupo
    (marcadas e bloqueadas com "pela regional") e **tira do vínculo as filiais dela marcadas uma
    a uma** (`toggleRegionLink`); desmarcar não traz nenhuma de volta. Filiais marcadas uma a uma
    deixam a caixa da regional em **estado parcial** (–). Marcar todas uma a uma **não** marca a
    regional (ela também inclui as filiais futuras): aparece a dica para marcá-la. Regional
    inativa não cobre: só tem caixa se já vinculada (para desmarcar) e só aparece se tiver filial
    ou vínculo.
- **Coluna Empresas** da tabela: "Todas (pelo perfil)" quando `acessoTodasEmpresas` (nenhum perfil
  ativo do usuário restringe `empresa`; calculado no servidor por `resolveCompanyAccess`).
- Auditoria `Usuario` com antes/depois (nome, ativo, cargos, vínculos).
- Contagem de usuários por empresa e listas por filial vêm de `listAssignments()` (todas as atribuições
  de `users`).
- Atribuições e id de conta centralizados em `src/features/users/services/account-admin.ts`
  (`getAssignment`, `setAssignment`, `listAssignments`, `countUsersByCompany`, `createAccountId`).

## Cadastro em lote (`/administracao/usuarios/cadastrar-em-lote`, #246 e #297)

Cadastra uma lista de pessoas com **os mesmos acessos**. Cada pessoa segue a regra do cadastro
individual (`createAccountWithProfile`: id de conta gerado, perfil com o celular e atribuição). Rotas
`/api/users/batch-create*`, código em `batch-create`/`BatchCreate*`, situação `cadastrar` para pessoa
nova. A URL antiga `/administracao/usuarios/convidar-em-lote` redireciona para a nova
(`redirects` do `next.config.ts`). A chave de permissão continua `users.invite_batch`, porque está
gravada nos perfis de cada banco.

- **Permissão**: `users.invite_batch` ("Cadastrar usuários em lote", folha própria em Usuários;
  `users.edit` não basta). O botão "Cadastrar várias pessoas" (cabeçalho da lista), a página
  (`RouteGuard`) e as 3 rotas exigem a chave. Quem a tem também lê `GET /api/users/assignable-roles`
  e `GET /api/companies`, para montar os acessos. Só o Administrador a recebe de fábrica (coringa `*`).
- **Página, e não diálogo** (`BatchCreateView`, em `components/batch-create/`): um Esc ou um clique
  fora apagaria a lista colada. São 3 passos em cartões:
  1. **Acessos** (`BatchAccessStep`): um **resumo** compacto, para a tela não crescer:
     - perfis em chips (`RoleChip`);
     - cada empresa com "todas as filiais" ou "N regionais, M filiais" (`describeLink`).

     "Escolher/Alterar perfis" e "Escolher/Alterar empresas" abrem um modal (`AccessPickerModal`)
     com os mesmos componentes do cadastro individual (`UserRoleSelect`, `UserCompanyLinks`,
     `AllCompaniesNote`). O modal edita um rascunho: Aplicar grava no formulário; Cancelar, Esc ou
     clique fora descartam. É obrigatório escolher ao menos um perfil. Acessos diferentes por
     pessoa: um lote por grupo.
  2. **Quem recebe** (`BatchListStep`): texto com uma pessoa por linha, com **nome, e-mail e
     celular**, lido por `parseBatchList` (`utils/batch-create-parser.ts`, puro). Formatos:
     `Nome <email> celular`, `Nome<TAB>email<TAB>celular` (três colunas coladas do Excel),
     `Nome; email; celular`, `Nome, email, celular` (as colunas podem vir em outra ordem: a última
     célula com `@` é o e-mail, a última só com dígitos e pontuação de telefone é o celular e o resto
     é o nome) e `Nome email celular`. Nome, e-mail e celular passam pelos validadores do
     `userInputSchema`. Até **200** e-mails válidos e únicos por envio (`BATCH_CREATE_LIMIT`; acima
     disso, 400 `BATCH_TOO_LARGE`).

     **Importar planilha** (`utils/batch-create-spreadsheet.ts`): "Importar planilha" no cabeçalho
     do cartão, ou arrastar o arquivo para o campo (react-dropzone, `.xlsx`/`.xls`/`.csv`). O
     arquivo é lido **no navegador** (xlsx, primeira aba) e cada linha vira
     `nome<TAB>email<TAB>celular`, **acrescentada** ao campo, o mesmo que colar do Excel:
     - com cabeçalho `Nome`/`E-mail`/`Telefone` (também aceita `Celular`, `Fone`, `WhatsApp`; em
       qualquer ordem e posição), usa só essas colunas;
     - sem cabeçalho, junta as células da linha.

     Vazia → "A planilha não tem nenhuma pessoa"; acima de 1.000 linhas (`MAX_SHEET_LINES`) → pede
     para dividir. "Baixar modelo" gera o `modelo-cadastro-em-lote.xlsx` com `Nome | E-mail |
     Telefone` e uma aba de instruções. Não há permissão nem rota próprias de importação, ao
     contrário do padrão de importação: a planilha só preenche o campo. Nada é gravado sem a
     revisão no servidor, a confirmação e a auditoria do cadastro em lote, sob `users.invite_batch`.
  3. **Revisão** (`BatchReviewTable`, virtualizada pelo `InfiniteRowList`): `POST
     /api/users/batch-create/validate` classifica cada linha **sem gravar nada** (o celular aparece
     formatado ao lado do e-mail):
     - **Vai ser cadastrado**: e-mail novo;
     - **Já cadastrado**: já existe em `users`; fica de fora, e a edição é pela ficha;
     - **Inválido**: sem e-mail, e-mail inválido, nome curto, **"Linha sem celular"** ou **"Celular
       inválido"**;
     - **Repetido**: e-mail **ou celular** que já apareceu numa linha anterior ("Celular repetido na
       lista (linha N)": cada pessoa tem o próprio celular).

     O botão "×" tira a linha do texto e da tabela **na hora** (as de baixo sobem um número; a
     chave de cada linha é o e-mail, então só a removida sai animada) e revisa de novo por baixo,
     **sem fechar o cartão**. Qualquer outra mudança nos acessos ou na lista **descarta a revisão**.
- **Validação dos acessos antes das linhas**: `validateCompanyLinks` + `resolveRoles` (hierarquia
  e piso de chaves sensíveis) rodam **uma vez**, antes de ler qualquer e-mail. Um perfil acima do
  de quem cadastra recusa o lote inteiro (403 `ROLE_ESCALATION`).
- **Cadastrar** (`POST /api/users/batch-create`, com confirmação explícita): o servidor **classifica
  de novo** e cadastra cada pessoa com a regra do individual (`createAccountWithProfile`), **5 ao mesmo
  tempo** (`BATCH_CONCURRENCY`).
  - O e-mail cadastrado entre a revisão e o envio (chave duplicada) fica de fora.
  - Recusa ou falha de uma pessoa a põe em `falhos`, com o motivo em pt-BR, sem derrubar as outras.
- **Resultado** (`BatchResultPanel`, fica na tela): usuários cadastrados, quem não foi cadastrado
  (e-mail e motivo) com **"Tentar de novo"** e quem ficou de fora (linha e motivo).
  `POST /api/users/batch-create/retry` recebe as pessoas que falharam (`nome`, `email`, `telefone`),
  revalida os acessos e cadastra de novo **só** quem ainda não está no CRM; quem entrou nesse
  meio-tempo volta em `jaCadastrados`.
- **Auditoria** `CRIAR` por usuário (com `email`, celular e o id do `lote`) e **log** Pino com o
  resumo (`[users] Cadastro em lote`, `warn` quando há falha).
- **Fora do escopo**: acessos diferentes por linha na planilha (faça um lote por grupo).

## Meu perfil (`/perfil`, #298)

Tela GLOBAL, fora do `/[slug]` (`src/app/(profile)/perfil`, moldura do início `HubShell`): abre para
**todo usuário logado, sem folha de permissão**, sempre com os dados de **quem está logado** (também no
"visualizar como"). Item **"Meu perfil"** no menu do avatar (`UserMenu`), entre nome/e-mail e
"Administração". Título "Meu perfil", subtítulo "Gerencie seus dados" e um cartão com as abas
**Dados gerais | Segurança** (`ProfileView`); a aba fica na URL (`?aba=seguranca`, a padrão é omitida,
`useUrlTab`) e a troca é animada (`AnimatePresence mode="wait"`). Carregando: skeleton; erro:
"Tentar novamente".

- **Dados gerais** (`ProfileGeneralTab`, `myProfileSchema` no formulário e na API):
  - **Foto** (`ImageDropzone`, JPG/PNG/WebP até 5 MB, conferido no navegador e no servidor), gravada na
    hora: `POST /api/users/me/photo` `acao: "presign"` → PUT direto ao bucket (STD-038) → `acao:
    "confirm"`. Chave `users/{userId}/foto-{ts}.{ext}` (`userPhotoKey`/`isUserPhotoKey` em
    `src/lib/storage/keys.ts`); chave de outro usuário ou fora do prefixo → 400 `INVALID_KEY`; tipo ou
    tamanho errado no storage → 422 e o arquivo é apagado. O Mongo guarda `fotoKey`, a anterior é
    apagada e `GET /api/users/me` devolve a URL assinada em `fotoUrl`. `DELETE` remove (volta às iniciais).
  - **Nome** (obrigatório), **E-mail** só leitura ("O e-mail é o seu login") e **Celular (WhatsApp)**,
    gravados só no Mongo por `PUT /api/users/me/profile` (`updateMyProfile`). Cancelar/Salvar só com
    alteração; nome e foto atualizam a barra superior na hora (cache do `current-user`).
  - Auditoria `Usuario`/`ATUALIZAR` com antes e depois (nome, telefone, foto "enviada/trocada/sem foto").
- **Segurança** (`ProfileSecurityTab`): bloco "Em desenvolvimento" (`InDevelopment`), sem controles. A troca
  de senha volta com o Auth.js (**TODO(Auth.js)**, `docs/todo-auth.md`).

## `GET /api/users/me`

Usuário autenticado, cargos ativos, permissões efetivas, escopos restritos e empresas ativas
que ele acessa (com cor e logo): as vinculadas ou, se nenhum cargo ativo restringir o escopo
`empresa`, todas as ativas (`listUserCompanies`; filiais continuam vindo do vínculo). Cada empresa
traz `ultimoAcesso` (ISO ou `null`) deste usuário, lido de `company_accesses`. Alimenta
`usePermissions`, sidebar, `CompanySwitcher` e a entrada pelo `/` (tela de seleção de empresa —
ver `companies.md`). Traz também `fotoUrl` (URL assinada de `fotoKey`, vazia = iniciais) e `telefone` (usados pelo "Meu
perfil", #298).

Durante "visualizar como", cargos, permissões, escopos e empresas são os **simulados**; nome,
e-mail e foto continuam os de quem está logado. Campos extras: `realIsAdministrator` (monta o
seletor) e `simulacao` (`{ tipo, alvoId, alvoNome, filial, restringeFilial }` ou `null`). Entrar
numa empresa simulando não grava `company_accesses` nem `ultimaEmpresaId` (`touchLastCompany`).

---

**Última atualização**: 2026-11-20
