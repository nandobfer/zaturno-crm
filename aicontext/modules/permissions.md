# Módulo: Permissões e autorização

> Estado atual: biblioteca `@nandobfer/perfix` instalada do GitHub com commit fixo e catálogo do CRM em
> `src/lib/permissions/`. Tela de Perfis em `/administracao/perfis` (seção "Tela de Perfis").
>
> **Vocabulário**: na interface o termo é **"perfil"** (menu "Perfis", "Perfis e permissões", como no
> Smart Desk). No código e nos documentos técnicos o conceito continua `Role`/`roles` ("cargo"),
> e a API segue `/api/roles`.

## Modelo

O CRM usa **o mesmo modelo de permissionamento do Smart Desk**, recriado como biblioteca
`@nandobfer/perfix` — o Perfix, repositório público `nandobfer/Perfix` no GitHub, instalado do
git com commit fixo (ver `AGENTS.md`) —, com
uma diferença: os **escopos de dados são
generalizados** (vários escopos definidos pela aplicação, em vez do escopo fixo de filial).

- **Catálogo em árvore** (`PERMISSION_TREE`): módulos → subgrupos → folhas. Cada folha é uma chave
  concedível, estável, com rótulo claro em pt-BR. Chaves são por domínio
  (ex.: `campaigns.approve`), nunca por cargo nem por componente técnico.
- **Definições de cargos e atribuições no MongoDB**: as definições de cargos (permissões,
  escopos, hierarquia) vivem na coleção `roles`; as atribuições de cada usuário (cargos e vínculos
  empresa/filial) ficam no perfil (`users.atribuicao`), pelo `AssignmentStore` do pacote
  (`createMongoAssignmentStore`, `src/lib/auth/assignment-store.ts`), escritas só pelo servidor (ver
  `modules/users-access.md`). Vínculos com empresas que não existem mais são preservados sem
  aparecer na tela (vínculo local × externo, em `modules/users-access.md`).
- **União de cargos**: um usuário pode ter vários cargos ativos; seu acesso efetivo é a união das
  permissões desses cargos.
- **Coringa `*`**: o cargo Administrador possui `*`. Todos os demais cargos recebem folhas
  explícitas do catálogo.
- **Cargos inativos** permanecem vinculados para auditoria, mas não concedem acesso nem influenciam
  a hierarquia.
- **`sensitive`**: folhas sensíveis só podem ser concedidas por quem já possui a mesma autoridade.
- **Hierarquia**: cargos têm posição; ninguém altera, exclui ou distribui cargos para um usuário
  cujo cargo mais alto esteja acima do seu. Referências de cargo não resolvidas bloqueiam a
  operação (fail-closed).
- **Cargos iniciais** (`BOOTSTRAP_ROLES`): criados somente quando a coleção `roles` está vazia.
  Mudanças em cargos já persistidos exigem configuração administrativa ou migração explícita e
  auditável.
- **Guardas**: na UI, `usePermissions()` e `RouteGuard` desenham apenas telas e ações permitidas;
  nas APIs, `requirePermission()`/`requireAnyPermission()` são a autoridade. Ocultar um controle
  nunca substitui a guarda do servidor.

### Cargos globais e empresas

- O catálogo de cargos tem dois escopos: **global** (`roles.companyId` ausente/`null`, Administração) e **da
  empresa** (`roles.companyId`, ZC-26, tela `/[slug]/perfis`). Perfil da empresa vale **só dentro dela** e sempre
  restringe `empresa`. Os perfis **globais** do usuário (`users.atribuicao.roles`) valem em qualquer empresa que ele
  acesse, **salvo** quando o vínculo com a empresa tem perfis próprios.
- **Perfil por empresa (ZC-17):** o vínculo (`extra.empresas[]`) pode ter `cargos` (gravado só quando há perfil).
  Dentro de `/{slug}`, se o vínculo daquela empresa tem perfil ativo, **ele SUBSTITUI os globais** (permissões e
  escopos `filial`/`carteira`); vínculo sem perfil = valem os globais (todo usuário antigo continua igual). Fora da
  empresa (`/inicio`, Administração, Aprender, rotas `withAuthRoute`) valem só os globais. O acesso à empresa
  (`companyAccess`) continua decidido pelos globais.
  - **D1 (ZC-26):** nenhum perfil dado pela empresa — inclusive o perfil de referência do dono, ainda que seja um
    perfil da própria empresa — abre outra empresa.
    `getRolesByIds` devolve a empresa dona (`CrmRoleLike.companyId`); a atribuição usa `getGlobalRolesByIds` (só
    `companyId: null`) em `getAccessControl` e no Visualizar como; `withCompanyRoles` descarta do vínculo o perfil de
    outra empresa. Usuário só com perfis da empresa fica `companyAccess = "linked"`.
  - Ponto único: `buildCompanyContext` troca `ctx.auth` pelo contexto da empresa (`companyScopedAuth`), então
    `withCompanyRoute`, os canais Pusher e as decisões sobre outro usuário (`loadViewAsTarget` → carteiras, resumo
    matinal, elegibilidade de vendedor) já respeitam o perfil por empresa. Os perfis do vínculo são carregados com
    os globais por `withCompanyRoles` (`src/lib/auth/company-roles.ts`) em `loadRealAuthContext` e `loadViewAsTarget`.
  - "Visualizar como": simulando usuário vale o perfil do alvo na empresa; simulando perfil vale o perfil
    simulado; nos dois casos em **interseção** com as permissões reais NESSA empresa (`intersectPermissions`).
  - Navegador: `GET /api/users/me?slug=` devolve perfis, permissões e escopos da empresa; `useCurrentUser` lê o slug
    do 1º segmento do caminho (rotas reservadas não são empresa) e usa a chave `["current-user", slug]`.
  - Hierarquia (`canManageUser`): o alvo conta com os perfis globais **mais** os das empresas (todas na
    Administração; só a da rota na tela da empresa). Excluir perfil usado só num vínculo também dá 409
    `ROLE_HAS_MEMBERS`.
  - Perfil que uma **empresa** dá (tela Usuários da empresa) é sempre **um perfil da própria empresa** ou o **perfil
    do dono** (D3); global avulso nos perfis acrescentados dá 400 `INVALID_ROLE`. A Administração recusa perfil da
    empresa em `cargos` globais e perfil de outra empresa no vínculo (400 `INVALID_ROLES`).
- **Tela Perfis da empresa (ZC-26):** `/[slug]/perfis` (`company.roles.view`/`company.roles.edit`) edita os perfis com
  `companyId` da empresa: ordem própria (= hierarquia, `posicaoHierarquia`), clones sincronizados dos globais e o
  perfil de referência do dono em leitura. A referência é o perfil ativo mais alto de quem criou a empresa **dentro
  dela** (perfil da empresa no vínculo; sem ele, o global mais alto ou o Administrador); nada no mesmo nível ou acima
  dele aparece na lista, no detalhe (404) nem nas opções de perfil da tela Usuários. Ninguém edita perfil no próprio
  nível ou acima (P2), a árvore não mostra Administração
  nem Integrações (`company-role-tree.ts`) e ninguém concede o que não tem — nem chave (403 `UNGRANTABLE`) nem
  alcance de dados: tirar do perfil uma restrição de escopo que quem edita tem dá 403 `SCOPE_ESCALATION`. Regras
  completas em `company-users.md`, "Perfis da empresa".
  - **Ordem da empresa x hierarquia global (limitação deliberada):** `posicaoHierarquia` é a posição global do
    momento do nascimento e não acompanha a `role_hierarchy` depois (a ordem é da empresa). Perfis da empresa entre
    si comparam certo; perfil da empresa x perfil global (`canManageUser`, `getUnassignableRoles`) compara índices de
    escalas diferentes, que se desencontram quando globais são excluídos ou reordenados. O ajuste é reordenar na tela
    da empresa.
- Consultas a `roles` fora da tela da empresa devem filtrar `companyId: null` (catálogo global, autocadastro,
  Aprender, Visualizar como, `bootstrap-admin`): o índice único é `{ companyId, slug }`, então o mesmo `slug` existe
  num global e em cada empresa.
- O **acesso à empresa** é controlado pelo escopo **`empresa`** do perfil:
  - algum cargo ativo restringe `empresa` (restrição vence) → só as empresas **vinculadas** ao
    usuário;
  - nenhum cargo ativo restringe → **todas as empresas ativas**, sem precisar de vínculo (o
    vínculo, se existir, só define as filiais do usuário naquela empresa);
  - sem cargo ativo → só as vinculadas (fail-closed).
  - Regra em `resolveCompanyAccess` (`src/lib/auth/context.ts`), exposta em
    `AuthContext.companyAccess` (`linked` | `all`) e aplicada por `buildCompanyContext` (páginas,
    APIs e canais Pusher) e `listUserCompanies` (seletor de empresas e `/`).
- O Administrador (`*`) não restringe `empresa`: tem todas as permissões em todas as empresas
  ativas.
- Ordem de verificação no servidor:
  1. autenticação (Auth.js, sessão JWT; o middleware já barra quem não tem sessão, ver `users-access.md`, "Autenticação") — falha → 401 / redirecionamento para `/sign-in`;
  2. acesso à empresa resolvida pelo slug (vínculo, ou perfil sem restrição por empresa) —
     falha → **404 genérica** (nunca 403);
  3. pendências da conta real: aceite dos termos vigentes (403 `TERMS_ACCEPTANCE_REQUIRED`, ZC-9) e, depois, a
     empresa do primeiro login com Google (403 `COMPANY_SETUP_REQUIRED`, ZC-11) — liberadas só nas rotas que declaram
     `allowPendingTerms`/`allowPendingCompany` (ver `users-access.md`);
  4. permissão da ação — falha → 403;
  5. escopos de dados declarados pelo recurso (quando o cargo restringe).
- Perfil padrão do autocadastro (`/sign-up` e primeiro login com Google) precisa restringir `empresa` (ZC-11): a
  conta nasce vinculada só à empresa que a pessoa criou e não alcança as demais.

### Escopos de dados (generalizados)

- A biblioteca conhece **escopos genéricos**; a aplicação declara quais existem (`defineScopes`),
  com estratégia de combinação entre cargos (`restrictive` = restrição vence, padrão do Smart
  Desk; ou `permissive`) e um resolvedor que devolve os valores do usuário no contexto (empresa
  acessada). Novos escopos entram só na aplicação.
- Cada **grupo do catálogo** declara os escopos que se aplicam a ele (`scopes`), herdados pelos
  filhos. Escopo não declarado pelo recurso é ignorado.
- Cada **cargo** lista os escopos que restringe (`escopos: string[]`), no lugar do
  `restricaoPorFilial` do Smart Desk.
- `resolveScope` devolve, por escopo aplicável, `global`, `values` ou `none`; escopo restrito com
  lista vazia resulta em **nenhum dado**, nunca global. A biblioteca não monta consultas: o CRM
  traduz o resultado em filtros (previsto em `src/lib/permissions/scope-query.ts`).
- Escopos do CRM:
  - **`empresa`**: empresas vinculadas ao usuário. Não é declarado em nenhum grupo do catálogo
    (não filtra dados); controla só o acesso à empresa (ver "Cargos globais e empresas");
  - **`filial`**: filiais vinculadas ao usuário na empresa acessada (nunca atravessa empresas),
    direto ou **pelas regionais ativas vinculadas** (expandidas no servidor por
    `expandRegionalLinks`; não há escopo `regional`); registros sem filial ficam fora quando o
    escopo é restrito;
  - **`carteira`**: itens de que o usuário é responsável mais os sem responsável e, em cobertura
    temporária ativa, os dos titulares que ele cobre (`src/lib/auth/coverage-scope.ts`).
- **Dependência**: `filial` exige `empresa` (filiais são vínculos dentro de uma empresa) —
  `SCOPE_DEPENDENCIES`/`missingScopeDependencies` em `scopes.ts`, validado no schema Zod (400) e no
  modelo `Role`; no formulário, "Restringir por filial" só habilita com "Restringir por empresa"
  marcado, e desmarcar empresa desmarca filial (`enforceScopeDependencies`).
- **Dependência entre permissões** (além da `view` do grupo, que a biblioteca normaliza):
  `PERMISSION_DEPENDENCIES` em `src/lib/permissions/dependencies.ts`. Hoje:
  `conversations.reply_others` exige `conversations.reply`; `funnel.move_bulk` exige `funnel.move`;
  `funnel.mark_lost_bulk` exige `funnel.mark_lost`; `alerts.bulk_ignore` exige `alerts.resolve`; `clients.portfolio.request` exige `conversations.bolsao`. Na árvore de Perfis
  (`reconcilePermissionDependencies` no `RolePermissionsTab`), ligar a dependente liga o requisito e
  desligar o requisito desliga a dependente; `createRole`/`updateRole` completam os requisitos ao
  gravar (`withPermissionDependencies`).
- Cargos iniciais: Vendedor restringe `empresa`, `filial` e `carteira`; Gerente e Supervisor
  `empresa` e `filial`; Diretoria `empresa`; Administrador não restringe nada. "Ver tudo" é ausência de restrição, não uma permissão
  `view_all`.
- O Smart Desk atual usa `Role.restricaoPorFilial`; `branchScoped`/`globalCounterpart` não existem
  mais no código dele e não são usados aqui.

### Divisão entre pacote e CRM

| Onde | O quê |
|---|---|
| `@nandobfer/perfix` (Perfix, repositório público `nandobfer/Perfix`) | Tipos do catálogo, avaliação de permissões, união de cargos, coringa, `sensitive`, hierarquia, sanitização de chaves desconhecidas, **escopos genéricos**, fábricas de guardas de API e hooks/provider de UI |
| CRM (`src/lib/permissions/{catalog,scopes,bootstrap-roles,scope-query}.ts`, `src/lib/auth/{context,server,session,access,assignment,assignment-store,route,company-route,errors,view-as,view-as-store}.ts`) | Folhas do domínio, escopos do CRM (`empresa`, `filial`, `carteira`) e seus resolvedores, tradução de escopo em filtro, `BOOTSTRAP_ROLES`, modelo Mongoose de cargos (`RoleStore`), formato do `extra` das atribuições (vínculos empresa/filial em `users.atribuicao`, `assignment-store.ts`), integração das guardas com a resolução da empresa |

Não reimplemente no CRM comportamento genérico que pertence ao pacote; se faltar, ele entra no
pacote.

## Avaliação obrigatória em todo desenvolvimento

Antes de implementar ou alterar um recurso, tela, módulo ou API, a IA deve interpretar a
capacidade de negócio envolvida, consultar o catálogo e a matriz deste documento e classificar a
mudança em um dos casos abaixo:

1. **Cobertura existente suficiente**: reutilizar as permissões atuais e incluir no plano as
   guardas e os testes afetados. Não criar uma chave sinônima.
2. **Não merece permissão própria**: continuar sem questionar o usuário e registrar no plano, de
   forma breve, por que a capacidade já está contida em outra permissão ou não é controlável por
   cargo.
3. **Merece permissão e não está mapeada**: antes de fechar o plano ou iniciar a implementação,
   explicar a lacuna e perguntar ao usuário se deseja incluir o permissionamento. A pergunta deve
   sugerir as chaves, a granularidade e os cargos que seriam afetados. Se o usuário aceitar, a
   cobertura completa passa a fazer parte da mesma entrega.
4. **Mapeamento solicitado explicitamente**: considerar a inclusão aprovada e implementar a
   cobertura granular sem perguntar novamente se ela deve ser feita. Perguntas continuam válidas
   somente quando houver ambiguidade real de negócio, como quais cargos devem receber uma
   capacidade nova.

A avaliação é obrigatória mesmo em edições de módulos existentes: uma alteração pode introduzir
uma nova ação sensível ou revelar uma tela/API que estava apenas autenticada. Ela não obriga a
criação de permissões; obriga uma decisão consciente.

### Quando uma capacidade merece permissão

Considere criar ou reutilizar uma permissão quando ao menos uma destas condições existir:

- o acesso a uma tela ou módulo deve poder variar por cargo;
- há leitura de dados sensíveis ou administrativos (ex.: contatos, dados da empresa);
- há capacidade independente de criar, editar, excluir, aprovar, disparar, cancelar, integrar ou
  executar uma operação de negócio;
- importação e exportação representam poderes distintos da edição comum;
- a operação configura o sistema ou a empresa, distribui autoridade ou altera um fluxo crítico
  (ex.: disparo de campanha).

Normalmente não crie uma chave própria para:

- mudança exclusivamente visual ou estrutural;
- componente interno que não oferece capacidade adicional;
- ação inseparável de uma permissão existente;
- preferências e dados estritamente pessoais do usuário autenticado;
- endpoint interno que apenas sustenta uma tela já autorizada e não amplia dados ou ações;
- processo automático sem controle significativo por cargo.

Granularidade não significa criar mecanicamente `view`, `create`, `edit` e `delete`. Modele as
capacidades que o negócio realmente consegue conceder separadamente.

### Cobertura exigida quando houver mapeamento

Adicionar uma folha ao catálogo, isoladamente, não conclui o permissionamento. Verifique e
implemente, conforme a superfície do recurso:

1. A folha no módulo/subgrupo correto de `PERMISSION_TREE`, com chave estável, rótulo claro e
   `sensitive` quando a concessão exigir que o gestor já possua a mesma autoridade.
2. Os grants iniciais em `BOOTSTRAP_ROLES` para instalações novas, quando aplicável.
3. O efeito em cargos já persistidos: preservar acesso anterior exige configuração administrativa
   ou migração explícita e auditável.
4. Menu e `RouteGuard` para acesso à tela, além de `usePermissions()` nos controles e estados de
   somente leitura. Essas guardas são UX, não segurança.
5. `requirePermission()`/`requireAnyPermission()` nas APIs, **depois** da resolução da empresa
   pelo slug. Ocultar um botão nunca substitui a autorização da mutação correspondente.
6. Todos os caminhos equivalentes para a mesma capacidade, inclusive telas alternativas, atalhos,
   importação/exportação e as APIs públicas por token.
7. A matriz auditada deste documento e a documentação do módulo de negócio afetado.
8. Testes Vitest de integridade do catálogo e, conforme o caso, testes de menu/rota, componente,
   API, cargos de bootstrap e migração.

Ao propor uma permissão ausente, use uma pergunta objetiva, por exemplo: "O recurso X ainda não
possui autorização própria e permite Y. Deseja incluir as permissões `x.view` e `x.edit`, com
acesso inicial para Z e proteção na UI e na API?". A implementação só começa depois da resposta,
salvo quando o próprio pedido já determinou o mapeamento.

## Implementação no CRM

- **Catálogo**: `src/lib/permissions/catalog.ts` (`defineCatalog`). Grupos de dados da empresa
  declaram `scopes` (Dashboard/Funil/Clientes/Cotações/Propostas/Atendimento: `filial`+`carteira`;
  Campanhas/Ofertas e Configurações › Vendas: `filial`). Produtos, Administração e Integrações não
  têm escopo. Não há `view_all`.
- **Cargos iniciais** (`bootstrap-roles.ts`, só com a coleção `roles` vazia; migração
  `bootstrap-roles`): Administrador `*` sem escopo, Diretoria sem escopo, Gerente `filial`, Supervisor
  `filial` (atendimento das filiais, ver a matriz), Vendedor `filial`+`carteira` (todos,
  exceto o Administrador, com `empresa`). Hierarquia inicial: Administrador, Diretoria, Gerente,
  Supervisor, Vendedor. Nenhum cargo além do
  Administrador recebe permissões de integração.
- **Migração `role-scope-empresa`** (`src/lib/db/migrations/role-scope-empresa.ts`, uma vez, marcador
  em `schema_migrations`): acrescenta `empresa` a todos os perfis já salvos, exceto o Administrador
  (coringa), preservando o acesso só às vinculadas; cada alteração gera auditoria `Perfil`
  (`userId: system-migration`, antes/depois dos escopos). Desmarcar depois não é desfeito.
- **Atribuições**: cargos e vínculos em `users.atribuicao` (store Mongo do pacote, lido junto com o
  perfil a cada requisição; ver `modules/users-access.md`); cargos definidos no Mongo.
- **Contexto**: `buildAuthContext` (cargos ativos → permissões efetivas) e `buildCompanyContext`
  (vínculo com a empresa; sem vínculo → `null`). `ctx.scopedFilter(viewKey, campos)` devolve
  `{ companyId, ...escopo }` pronto para o Mongo; escopo restrito vazio vira filtro impossível.
- **Entrada sem perfil ativo**: `getAuthEntry()` (`src/lib/auth/server.ts`) devolve
  `signed-out` (sem sessão), `no-profile` (sessão válida, mas perfil inexistente em `users`,
  ou `ativo: false`) ou `ok` com o contexto. `/` e `/administracao` mandam só
  `signed-out` para `/sign-in`; `no-profile` vê no próprio lugar a tela "Acesso não liberado"
  (`AccessNotGranted`: "Seu acesso ao CRM ainda não foi liberado. Fale com o administrador." + botão
  **Sair**, que chama `signOut()` (encerra a sessão do Auth.js e vai para `/sign-in`).
  Nunca redirecione uma sessão válida ao login: a entrada a devolveria para `/` em loop. `/[slug]`
  segue com a 404 genérica.
- **Telas de bloqueio**: "Acesso não liberado", a tela sem empresa e a 404 genérica
  (`src/app/not-found.tsx`) usam a mesma moldura `AccessBlockedScreen`
  (`src/features/auth/components`, sobre o `EmptyState` com título `h1`). **Conectada**: o
  cabeçalho padrão sem menu lateral (`BlockedTopBar`: logo para o início, "Visualizar como" do
  administrador real, faixa da simulação e menu do usuário com Administração e Sair) e, no corpo, só
  ícone, título, texto e o botão **Sair** (`AccessSessionActions`). **Desconectada** (só a 404): sem
  cabeçalho, com "Voltar para o início". O texto da 404 nunca revela se a empresa existe.
  - **Sem empresa** (`/` com zero empresas acessíveis, ou uma só sem nenhuma tela liberada,
    `NoCompanyAccess`): "Nenhum CRM liberado" / "Você ainda não tem acesso a nenhum CRM. Fale com o
    administrador do grupo." + Sair. Quem acessa alguma tela da Administração chega a ela pelo menu
    do usuário no cabeçalho. Sem "Tentar novamente": liberado o acesso, a pessoa recarrega a página
    (ou sai e entra). A regra de destino do `/` é `resolveHomeDestination`
    (`src/features/auth/utils/home-destination.ts`).
- **APIs de empresa**: `withCompanyRoute(handler, { permission })` aplica 401 → 404 genérica → 403.
  **APIs globais**: `withAuthRoute(handler, { permission })` (401 → 403).
- **UI**: `usePermissions()` (mesma matemática do pacote) e `RouteGuard` derivado da navegação
  (`src/features/layout/navigation.ts`); rotas da empresa são avaliadas sem o slug.
- **Tela sem permissão**: o `RouteGuard` mostra o aviso `AccessDenied` ("Acesso negado") **na
  própria tela**, sem redirecionar, então não há loop. Botões: administrador real (quem pode usar
  "Visualizar como") vê **Trocar tipo de visualização** (abre o seletor do cabeçalho, via
  `SwitchViewContext` do `AppShell`) e, simulando, **Sair da simulação**; os demais veem **Retornar
  para a Home**: a primeira tela permitida da área (`companyHomeHref` na empresa — Dashboard primeiro,
  depois o menu na ordem e, por último, as telas que dependem de recurso ligado (Estoque, Visitas,
  Classificador) —; `adminHomeHref` na
  administração), nunca a tela atual (`safeHomeHref`, cai em `/`). A raiz `/{slug}` redireciona para
  `companyHomeHref` ou, sem nenhuma tela, mostra o mesmo aviso.
- **Hierarquia na distribuição de cargos**: `evaluateRoleAssignment`/`canManageUser` do pacote;
  ninguém altera os próprios cargos nem se desativa.

## Agente Classificador

| Chave | Escopos | Observação |
|---|---|---|
| `classificador.opportunities` | `filial`, `carteira` | Oportunidades (vendedor: a própria carteira) |
| `classificador.results` | `filial` | Resultado das indicações, pela filial congelada do destinatário |
| `classificador.configure` | `filial` | Sensível; exige todas as filiais (403 `CLASSIFICADOR_SCOPE`) |

Ver a classe na ficha segue `clients.view`; os filtros da campanha seguem `campaigns.edit`.

**Cargos iniciais:**
- Vendedor: `opportunities`;
- Gerente: `opportunities` e `results`;
- Diretoria: `opportunities` e `results`.

A migração `classificador` concede essas chaves uma vez aos perfis já gravados.

## Agente Garimpeiro (ZC-50)

| Chave | Escopos | Observação |
|---|---|---|
| `garimpeiro.view` | — | Ver a aba, critérios, motivos, desqualificados, memórias e execuções; também assina o canal da empresa |
| `garimpeiro.configure` | `filial` | Sensível, depende de `garimpeiro.view`; exige todas as filiais |

Desqualificar um lead garimpado segue a ação configurada: Perdido → `funnel.mark_lost`; Mover/Manter → `funnel.move`.
A aba global usa `integrations.ai.view`/`.edit`. A migração auditada `garimpeiro-permissions` concede as duas chaves,
uma vez (marcador), aos perfis globais e da empresa que já têm `sales_agent.configure`; o Administrador as tem pelo `*`.

## Visualizar como (simular perfil ou usuário)

Mecanismo genérico na biblioteca (`@nandobfer/perfix` ≥ 0.4.0: `resolveViewAs`, interseções,
transporte e `ViewAsProvider`/`useViewAs`, headless). O CRM desenha o seletor e aplica o contexto.

- **Quem simula**: só quem tem o coringa `*` **real**. Para os demais o seletor nem é montado
  (`realIsAdministrator` de `/api/users/me`). O servidor revalida a cada requisição: quem pede sem
  ser administrador recebe **403 `VIEW_AS_FORBIDDEN`** e nada é simulado. Não há chave própria no
  catálogo (capacidade exclusiva do coringa, não concedível por perfil).
- **Modos** (menu "Visualizar como" no cabeçalho do `AppShell`, no início, na área da empresa e na
  administração; `src/features/view-as`):
  - **Perfil**: perfis ativos por posição. Perfil que restringe `filial` abre "Escolha a filial"
    (filiais ativas da empresa atual, busca por nome/código, voltar); no início (sem empresa) ou
    ao entrar em outra empresa, a faixa pede "Escolha a filial nesta empresa" e, até escolher, o
    escopo `filial` é **vazio**. `carteira` = itens do administrador; `empresa` = empresas
    vinculadas ao administrador. Escolher o perfil com coringa encerra a simulação.
  - **Selecionar usuário**: abre com os 20 primeiros usuários **ativos** de todas as empresas por
    nome; a digitação filtra no servidor (nome ou e-mail, sem acento nem maiúsculas), com debounce
    de 300 ms e cancelamento da consulta anterior. Sem desativados. Cada
    item mostra nome, e-mail e perfis. A simulação usa cargos e vínculos de `users.atribuicao`
    do alvo (regionais expandidas), os escopos dele (`carteira` = itens do alvo) e
    `resolveCompanyAccess`.
- **Nunca vê mais que o real**: `applyViewAs` (`src/lib/auth/context.ts`) faz a interseção das
  permissões (`simulatedPermissions`), das empresas (`intersectAccess`) e, em `buildCompanyContext`,
  dos escopos (`intersectScopeResults` entre o escopo real e o simulado). Como só o administrador
  simula, o resultado é o acesso do alvo.
- **Servidor inteiro**: `getAuthResolution` (`src/lib/auth/server.ts` + `src/lib/auth/view-as.ts`)
  aplica a simulação em páginas, Server Components, APIs (`withCompanyRoute`/`withAuthRoute`) e na
  autorização do Pusher, na ordem autenticação → empresa (404) → permissão (403) → escopos.
  Revalida administrador, alvo ativo, perfil ativo e filial ativa. Recusa: as APIs respondem
  **403 `VIEW_AS_INVALID`** (alvo/perfil/filial) e o cliente encerra a simulação com toast; as
  páginas seguem com o acesso real. Cabeçalho/cookie fora do formato: ignorado (acesso real) e
  registrado em log.
- **Ações durante a simulação**: executadas com o usuário REAL (`auth.userId`: autor,
  responsável padrão, auditoria), limitadas às permissões e escopos simulados (fora disso, 403).
  `auth.subjectId` (alvo ao simular usuário) é usado só pelo escopo `carteira` e pelos blocos
  "Meu dia", "Meus resultados" e "eu" do relatório por campanha. Auditoria (`AuditLog.simulacao`)
  e logs Pino (`loggerFor`) recebem o marcador `{ tipo, alvoId, alvoNome, escolhas?, filialNome? }`
  automaticamente: os wrappers rodam o handler dentro de `runWithViewAs` (`view-as-store.ts`).
- **Dados pessoais** (notificações, canal `private-user-*`, preferências, menu do usuário,
  atalhos, último acesso) continuam do administrador; `touchLastCompany` não grava durante a
  simulação.
- **Transporte** (padrão da biblioteca): estado por aba no `sessionStorage` (sobrevive ao F5, acaba
  ao fechar a aba); o axios envia `x-zaturno-view-as` em **toda** requisição (estado ou `none`), o
  `pusher-js` envia o mesmo cabeçalho na autorização dos canais; os Server Components leem o
  cookie `zaturno-view-as` (mapa `{abaId: simulação}`) na entrada da aba em foco (`zaturno-view-as-tab`,
  regravado ao ganhar foco). O cabeçalho vence o cookie; abas são independentes.
- **Trocar de estado** (`ViewAsRoot`): limpa o cache do TanStack Query, reassina os canais do
  Pusher (`reauthorizeChannels`), registra a auditoria e navega para a primeira tela permitida da
  empresa atual (`viewAsDestination`, com as permissões do novo contexto lidas de `/users/me`) se ele
  a acessa, senão para `/` (que lista só as empresas acessíveis); se o destino é a própria tela, só
  recarrega. Nunca leva a uma tela sem permissão.
- **Telas de bloqueio fora da casca** ("Nenhum CRM liberado", 404 genérica, "Acesso não liberado"):
  conectadas, têm o cabeçalho padrão (`BlockedTopBar`: faixa da simulação com **Sair da simulação**,
  seletor "Visualizar como" para o administrador real e menu do usuário), então ninguém fica preso à
  simulação.
- **Auditoria da simulação**: `POST /api/view-as/events` grava `entidade: "Simulacao"` com
  `SIMULACAO_INICIO`/`SIMULACAO_TROCA`/`SIMULACAO_FIM`: quem simulou, tipo, alvo (relido no
  servidor), filial, empresa atual e data/hora. Fechar a aba sem "Sair da simulação" não gera fim.
- **Indicador**: faixa fixa no topo (`ViewAsBanner`) com "Visualizando como {perfil/usuário}" (e a
  filial) e "Sair da simulação"; o botão do cabeçalho mostra "Visualizar como" ou "Como {alvo}".

## Tela de Perfis (`/administracao/perfis`)

Cópia de `cadastros/perfis` do Smart Desk (`src/features/roles/**`, `src/app/api/roles/**`); regras
de negócio em `src/features/roles/services/role-service.ts`.

- **Escopo:** esta tela e estas rotas tratam só os perfis **globais** (`companyId: null`). Perfil de empresa
  (ZC-26) é da tela `/[slug]/perfis` (`src/features/company-roles/**`) — por aqui responde 404. Gravar um global
  sincroniza os clones das empresas (`company-role-sync`); a falha volta em `sincronizacao: { falhas }` e a tela
  avisa.

- **Lista** (`RoleList`): ordem da lista = hierarquia (sem paginação). Quem pode definir perfis
  arrasta para reordenar (`PUT /api/roles/reorder`, resposta otimista revertida em erro); o
  Administrador fica sempre no topo. Sem autoridade a lista é só leitura.
  - Celular (ZC-57): abaixo de 768 px a tabela (`RoleSortableTable`) vira cards (`RoleSortableCards`) com as mesmas
    informações e ações; **continua reordenável**, arrastando o card pela alça (`touch-none`; no toque, segurar
    120 ms), com o cadeado nos protegidos. A regra de soltar é única (`nextRoleOrder`, `utils/role-reorder.ts`) e os
    sensores ficam em `useRoleReorder`, usados pelos dois formatos. Vale também na tela de perfis da empresa (ZC-26).
  - Colunas: [Ordem], Status, Perfil, Permissões, **Escopos** e Membros. Escopos
    (`RoleScopeBadges`) mostra um selo por escopo restrito, na ordem de `scopes.ts`, com rótulo e
    explicação (tooltip) vindos da definição; perfil sem escopo mostra "Sem restrição".
  - Filtros (`RoleFilters` sobre o `ListFilters`, estado na URL via `useUrlFilters`,
    `src/features/roles/utils/role-filters.ts`): busca e Status vão para a API; **Escopos** (Empresa,
    Filial, Carteira, Sem restrição) filtra no cliente — o perfil entra se restringir qualquer escopo
    marcado (OR), ou, com "Sem restrição", se não restringir nenhum. Reordenar com filtro ativo
    reordena só o subconjunto exibido (a API aceita subconjunto).
- **Grupo Aprender** (aba Permissões, `RoleLearningCourses` + `useRoleLearningCourses`): uma opção "Ver o curso <título>" por curso, com o status quando não está publicado; grava no **Salvar** do perfil por `PUT /api/roles/{id}/learning-courses`, depois do perfil e dos membros (se falhar, a tela não fecha); envia só o que o formulário mudou (`adicionar`/`remover`) a partir de um instantâneo buscado ao abrir. É a mesma lista `perfis` da aba Acesso do curso. Administrador: "O Administrador vê todos os cursos."; perfil novo: "Salve o perfil para escolher os cursos que ele vê.". Quando o perfil está bloqueado em empresas específicas do curso (exceções da aba Acesso), a opção mostra "Exceto em: <empresas>" (só leitura; tirar o curso do perfil apaga as exceções dele). Excluir o perfil o tira de todos os cursos. Ver `learning.md`.
- **Formulário** (`/novo`, `/[id]` → `RoleFormPage`/`RoleForm`, decomposto em
  `role-form/{RoleFormHeader,RoleGeneralTab,RoleScopeSelector,RolePermissionsTab,RoleAuditTab}` e
  `hooks/useRoleMembersEditor`): abas Geral, Permissões, Membros e Log de Auditoria (as duas
  últimas só em edição), com `tabMotionProps`. Rodapé único fora da área que rola.
  - **Geral**: nome, descrição, cor (token da paleta), ativo e o **seletor de escopos** — um
    checkbox por escopo de `src/lib/permissions/scopes.ts` (rótulo + explicação), gravado em
    `Role.escopos` (Zod: `z.array(z.enum(SCOPE_NAMES))` + dependências). Perfil novo começa com
    "Restringir por empresa" marcado; desmarcado, um aviso animado informa que os membros acessam
    todas as empresas ativas, mesmo sem vínculo. Restringir `filial` mostra aviso de que
    membros sem filial vinculada numa empresa não veem dados restritos por filial nela; com membros
    nessa situação, alerta com atalho "Revisar membros".
  - **Permissões**: `PermissionTree` (`toggleNode` do pacote marca a folha `view` do grupo ao
    marcar uma ação); aviso de quantas permissões os membros perdem ao salvar.
  - Somente leitura sem `roles.edit` ou fora da hierarquia (botão "Fechar"); Administrador edita só
    nome, descrição e cor.
- **Membros**: vivem na atribuição do usuário (`users.atribuicao`), não na coleção `roles`. `usuariosCount` = usuários de
  `listUsers()` cuja atribuição inclui o perfil. `PUT /api/roles/{id}/members` recebe a lista
  completa, exige `roles.edit` **e** `users.edit` e aplica cada entrada/saída por
  `updateUser(id, { cargos }, caller)`. Recusas: perfil inativo não ganha membros (409), ninguém
  entra/sai de perfil por conta própria (403), usuário sem filial em perfil com escopo `filial`
  (409), usuário fora da hierarquia ou com perfil não resolvido (403, fail-closed).
- **Regras de definição**: `canManageRole`/`canReorderRole` (exclusivo de quem tem o coringa; o
  perfil com coringa não é editável nem arrastável), `getUngrantableKeys(auth.effective, novas)`
  (ninguém concede o que não tem), `*` exclusivo do perfil `admin`; `admin` não é excluível e perfil
  com membros não é excluído (409). Toda mutação grava auditoria (`entidade: "Perfil"`, antes/depois).

## Matriz auditada

| Domínio | Chaves | Aplicação efetiva |
|---|---|---|
| Empresas e filiais | `companies.view`, `companies.edit`, `branches.edit`, `branches.import` | Menu/RouteGuard `/administracao/empresas` (o hub de empresas em modo cadastro, #12); no hub (`/` e cadastro), dados administrativos dos cartões (`companies.view`) e "Nova empresa"/"Editar" (`companies.edit`); `GET /api/companies` (`companies.view` ou `users.invite_batch`, que vincula empresas aos cadastrados em lote), `POST /api/companies`, `GET/PATCH /api/companies/{id}`, `POST .../logo` (`companies.edit`); `GET .../branches` e `GET .../regions` (`companies.view` ou `users.view`), `POST/PATCH .../branches` e `POST/PATCH .../regions` (`branches.edit`); botão Importar do painel de filiais e `GET .../branches/import/template`, `POST .../branches/import/validate` e `POST .../branches/import` (`branches.import`) |
| Plano da empresa (ZC-12) | `company_plan.view`, `company_plan.manage` (sensível), `companies.plan` (sensível, exige `companies.view`) | `company_plan.view`: menu Empresa › Meu plano, RouteGuard `/[slug]/meu-plano` (e `/planos`), `GET /api/{slug}/plan` e `GET /api/{slug}/plan/plans`, faixa de consumo no topo e assinatura do canal da empresa (`COMPANY_RESOURCE_VIEW_KEYS`); `company_plan.manage`: botões "Alterar plano", "Melhorar plano" e "Contratar vagas"; `companies.plan`: card Plano editável no detalhe da empresa, `PATCH /api/companies/{id}/plan` (`GET` com `companies.view`) e "Seguir assinatura" (`POST /api/companies/{id}/plan/follow-subscription`). Cobrança (ZC-23): `GET /api/{slug}/plan/subscription`, `GET /api/{slug}/plan/billing` e `GET …/checkout/{intencaoId}` com `company_plan.view`; assinar, comprar vagas, trocar, cancelar/manter, dados de cobrança e portal (`/api/{slug}/plan/*`) com `company_plan.manage`. **D24 (ZC-23):** quem criou a empresa no autocadastro (`companies.criadaPor`) sempre tem `company_plan.view` e `company_plan.manage` nela — concessão calculada em `buildCompanyContext` (`withPlanOwnerGrant`), sem perfil novo e sem ampliar o acesso real na simulação. De fábrica: Admin (coringa) e Diretoria (`company_plan.*`, também pela migração `company-plan-permissions`, decisão do dono) |
| Integração Pagamentos (ZC-23) | `integrations.pagamentos.view`, `integrations.pagamentos.edit` (sensível) | `view`: página `/administracao/integracoes/pagamentos`, `GET /api/integrations/pagamentos/status` e `/events`, canal `private-integration-pagamentos`; `edit`: gateway, modo e chaves pelo PATCH genérico, `POST …/webhook-register` e `POST …/events/{id}/reprocess`. Produtos dos planos: `GET /api/integrations/planos/products` (`integrations.planos.view`) e `POST …/products/sync` (`integrations.planos.edit`). Só o Administrador (coringa) de fábrica |
| Usuários | `users.view`, `users.edit`, `users.invite_batch` | Menu/RouteGuard `/administracao/usuarios`; `GET/POST /api/users`, `PATCH /api/users/{id}` (`users.edit`), `GET /api/users/assignable-roles` (`users.edit` ou `users.invite_batch`), com hierarquia e piso de chaves sensíveis. **Cadastro em lote**: botão "Cadastrar várias pessoas", RouteGuard `/administracao/usuarios/cadastrar-em-lote` e `POST /api/users/batch-create`, `.../validate` e `.../retry` exigem `users.invite_batch` (`users.edit` não basta); só o Administrador recebe de fábrica (coringa `*`), os demais perfis pela tela de Perfis |
| Perfis (cargos) | `roles.view`, `roles.edit` (`sensitive`) + coringa `*` | Menu/RouteGuard `/administracao/perfis` e `/[id]` (`roles.view`), `/novo` (`roles.edit`); `GET /api/roles` (`roles.view`, `users.view` ou `users.edit`; `users.view` só recebe `{_id,nome,cor,ativo}`), `GET /api/roles/{id}` (`roles.view`), `POST/PUT/DELETE /api/roles[/{id}]` e `PUT /api/roles/reorder` (`roles.edit` + `canManageRole`/`canReorderRole` + monotonicidade), `PUT /api/roles/{id}/members` (`roles.edit` + `users.edit` + hierarquia sobre cada usuário) |
| Auditoria | `audit.view` | Menu/RouteGuard `/administracao/auditoria`; `GET /api/audit-logs` (`audit.view`) entra com a tarefa T099 |
| Integrações | `integrations.{id}.view/.edit/.explore`, `integrations.crons.run` | Lista/detalhe `/administracao/integracoes`, rotas `/api/integrations/**` (cópia do Smart Desk), canal `private-integration-{id}`; `.explore` só nas integrações com API para explorar — Autenticação, Pusher, SMTP e Storage S3 perderam a chave na ZC-82 (lib `v0.21.0`, `apiDocs: false`; migração `remove-integration-explore-permissions` tira as chaves dos perfis gravados); Consulta de CEP tem só `.view/.edit/.explore` (a busca de CEP do cadastro não exige permissão de integração); Provedores de IA (`ai_providers`), Agentes (`ai`), os provedores-filhos (`ai_*`, inclusive os customizados `ai_custom_<slug>`, que herdam da mãe), PTAX e models.dev usam as mesmas `integrations.ai.view/.edit/.explore` (ZC-75; nó do Perfix "Provedores de IA e Agentes"); as rotas do módulo `/ia` (`/api/ai/providers/**`, `/api/opencode/**`, `/api/command-code/**`) pela permissão da integração; `GET/PUT /api/ai/features/{uso}` (`view`/`edit`) e as memórias globais `GET/POST/PATCH/DELETE /api/ai/memories[/{id}]` (`view`/`edit`) e o proxy dos universos de memórias `/api/ai/agent-memory/**` (ZC-36: `view` para ler, `edit` para gravar, os dois só com acesso a todas as empresas); a configuração do Agente Assistente (ZC-20) `GET /api/ai/assistant/tools`, `…/memories`, `…/mcp-servers`, `…/skills` (`view` para ler, `edit` para gravar). Ver `ai.md` e `assistant.md` |
| Autenticação (Administração › Integrações › Autenticação) | `integrations.auth.view/.edit` (`edit` sensível), **sem** `.explore` (ZC-82) | Métodos de entrada liga/desliga, login com Google (Client ID/secret), duração da sessão e a configuração do "Esqueci minha senha" (ZC-78; o aviso do SMTP na aba usa `view`). Entrada, autocadastro, callback do Google e o fluxo de recuperação são públicos (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/api/auth/*`, `/api/integrations/auth/password-reset/{request,verify,confirm}`, autenticadas pelo link de uso único), sem permissão. Ver `integrations.md` e `users-access.md` |
| Perfix (Administração › Integrações › Perfix, ZC-71) | `integrations.perfix.view/.edit` (`edit` sensível) | Versão do Perfix, perfis e escopos (leitura, `view`) e o card "Cadastro de novos usuários": `GET /api/integrations/perfix/settings` (`view`) e `PATCH` (`edit`; o perfil padrão só pode ser um que quem salva poderia conceder — `evaluateRoleAssignment` + `getUngrantableKeys` —, nunca o Administrador nem `*`). A migração `perfix-permissions` deu o equivalente a quem tinha `integrations.auth.*` |
| Campo privado de integração — Visualizar (ZC-71) | `integrations.{id}.edit` | `POST /api/integrations/[id]/secrets/[key]/reveal`; auditado sem o valor |
| Tema da plataforma (Administração › Integrações › Tema) | `integrations.tema.view/.edit` (`edit` sensível), **sem** `.explore` | Card "Cor da plataforma" e "Logos e ícones": `GET /api/integrations/tema/settings` (`view`), `PATCH` e `POST`/`DELETE /api/integrations/tema/assets/{arquivo}` (`edit`). Sem `edit`, a tela fica só para leitura. Os arquivos servidos em `/api/platform-theme/assets/*` são públicos (login e favicon) e o canal `private-platform-theme` vale para qualquer usuário autenticado, sem permissão. Ver `integrations.md`, "Tema" |
| Landing Page (Administração › Integrações › Landing Page, ZC-14) | `integrations.landing.view/.edit` (`edit` sensível), **sem** `.explore` | `GET /api/integrations/landing/versions` (`view`: vigente, histórico e "Ver") e `POST` (`edit`: publicar, inclusive uma versão restaurada). Sem `edit`, só a leitura da vigente e o histórico, sem "Restaurar". O canal `private-integration-landing` exige `view`. A página `/` é pública e lê a vigente no servidor. Ver `integrations.md`, "Landing Page" |
| Guias (Administração › Integrações › Guias, ZC-24) | `integrations.guides.view/.edit` (`edit` sensível), **sem** `.explore` | `view`: lista, detalhe, versões, catálogos de telas e elementos (`/api/integrations/guides/**`) e o canal `private-integration-guides`; `edit`: criar, rascunho, publicar, tornar ativa, ativar/desativar, arquivar e as empresas da prévia. Ferramentas `guias_*` com as mesmas chaves. Ver o guia na tela (`/api/guides/**`) e o realce do agente valem para todo usuário logado, filtrados pela permissão de cada elemento (`catalog/targets.ts`). Ver `guides.md` |
| Tokens do sistema da API de entrada (Administração › Integrações › API do CRM) | `integrations.crm_api.tokens` (sensível) | Card "Tokens do sistema"; `GET/POST /api/integrations/crm_api/tokens`, `PATCH/DELETE .../{tokenId}`. Um token para várias empresas escolhidas; cada empresa o vê só para leitura na aba Fontes de dados. Ver `data-sources.md` |
| Fontes de dados da empresa | `settings.datasources.view`, `settings.datasources.manage` (`sensitive`) | Aba "Fontes de dados" de `/[slug]/configuracoes` (o menu Configurações aparece com `settings.datasources.view` ou com a permissão de outra aba); `GET /api/{slug}/settings/data-sources` e `GET .../tokens` (`view`), `PUT .../data-sources/{entidade}`, `POST .../tokens` e `DELETE .../tokens/{tokenId}` (`manage`: gera e revoga os tokens da API de entrada); nenhum cargo inicial recebe (o Administrador, pelo coringa). Ver `data-sources.md` |
| Ficha do cliente (campos personalizados) | `settings.clientprofile.view`, `settings.clientprofile.manage` (`sensitive`) | Aba "Ficha do cliente" de `/[slug]/configuracoes` (o menu Configurações aparece também com `.view`); `GET /api/{slug}/settings/custom-fields` (`view`), `POST`, `PATCH .../{id}`, `PUT .../reorder` e `PUT /api/{slug}/settings/client-panels` (painéis da ficha; `manage`); `GET`/`PUT /api/{slug}/settings/purchase-status` (regra da situação de compra da empresa e das filiais; `view`/`manage`) e `GET`/`PUT /api/{slug}/settings/purchase-profile` (tags de perfil de compra; `view`/`manage`). Ler os campos ativos para a ficha e o formulário (`GET /api/{slug}/clients/custom-fields`) usa `clients.view`; preencher valores usa `clients.edit`. Campo com **permissão própria** (vinda da coluna do conector: crédito = `clients.credit.view`, compras = `clients.purchases.view`) some da lista e do valor do cliente para quem não a tem, e alterar dá 403. Nenhum cargo inicial recebe (o Administrador, pelo coringa). Ver `custom-fields.md` |
| Campanhas (aprovação e disparo) | `campaigns.approve`, `campaigns.dispatch` ("Iniciar, pausar, retomar e concluir disparo", `sensitive`), `campaigns.abort` ("Abortar disparo", `sensitive`), `dashboard.campaigns.costs` | `.../approve` (`campaigns.approve`: congela o público e agenda o disparo); `POST .../campaigns/{id}/{start,pause,resume,complete}` (`campaigns.dispatch`) e `.../abort` (`campaigns.abort`), escopo `filial` de campanhas; `GET .../campaigns/{id}/recipients` e a tela Envios (`campaigns.view`). Bootstrap: Diretoria e Gerente com as duas chaves de disparo. O custo real no dashboard (`dashboard.campaigns.costs`) fica fora desta entrega. Ver `campaigns.md` |
| WhatsApp da empresa | `settings.whatsapp.view`, `settings.whatsapp.edit` (`sensitive`), `settings.whatsapp.select` (`sensitive`, ZC-37: interruptor Ativo dos números; a migração `whatsapp-select-permission` concede a todo cargo com `.edit`), `settings.whatsapp.templates` (`sensitive`), grupo Configurações › WhatsApp, sem escopo | Aba "WhatsApp" de `/[slug]/configuracoes` (o menu Configurações também aparece com `.view`); `GET .../settings/whatsapp/numbers`, `POST .../numbers/{id}/refresh`, `GET .../templates` (`view`); `POST .../numbers`, `PUT/DELETE .../numbers/{id}` e `PUT .../numbers/{id}/read-receipt` (`edit`); `PUT .../numbers/{id}/active` (`select`); `POST .../templates`, `PUT/DELETE .../templates/{id}`, `?refresh=true` e `.../templates/media{,/upload-url}` (`templates`). Bootstrap: Diretoria o grupo; Gerente `settings.whatsapp.view`. Integração global `meta`: `integrations.meta.view/.edit/.explore`. Ver `whatsapp.md` |
| Custos do WhatsApp (ZC-45) | `settings.whatsapp.costs.view` (`sensitive`, exige `settings.whatsapp.view`), `settings.whatsapp.costs.edit` (`sensitive`, exige `.costs.view`), grupo Configurações › WhatsApp, sem escopo | Sub-aba Custos (com número cadastrado), `GET .../settings/whatsapp/costs` e `.../costs/real`, faixa de custo (`GET .../whatsapp/cost-banner`) e o alerta `custo_whatsapp` na Equipe mesmo com restrição de filial (`view`); `PUT .../costs/limits` e "Definir limite mensal" (`edit`). Preços por mensagem: `integrations.meta.view`/`.edit` (`GET/PUT /api/integrations/meta/pricing`). Bootstrap: `costs.view` onde já há `settings.whatsapp.view`. A migração `whatsapp-costs-permissions` (uma vez, auditada) concede `costs.view` a todo perfil global e de empresa com `settings.whatsapp.view`; `costs.edit` fica só com o coringa do Admin. Ver `whatsapp.md` |
| Justificativa de movimento no funil | `funnel.move_unjustified` | Dispensa a justificativa exigida em `PATCH /api/{slug}/leads/{id}/move` quando o movimento manual foge da categorização automática (422 `JUSTIFICATION_REQUIRED` sem ela) e o modal no quadro, no painel de desfechos e na ficha. Bootstrap: Gerente (pelo grupo `funil`) e Administrador (coringa); Vendedor e Diretoria não. A migração `funnel-move-justification` (uma vez, auditada) dá a chave aos perfis salvos com `funnel.move` + `funnel.reopen`. Ver `funnel.md` |
| Ações em lote e exportação do funil (visão Lista) | `funnel.move_bulk` ("Mover etapa em lote"; exige `funnel.move`), `funnel.mark_lost_bulk` ("Marcar como perdido em lote"; exige `funnel.mark_lost`), `funnel.export` ("Exportar o funil", `sensitive`); "Atribuir" em lote usa a `funnel.assign_bulk` que já existia | `POST /api/{slug}/leads/bulk` (`anyPermission` das três de lote + checagem da ação pedida → 403) e `POST /api/{slug}/leads/bulk/preview`; `POST /api/{slug}/leads/export` (`funnel.export`). A Lista (`GET /api/{slug}/leads/table`) usa `funnel.view` e o escopo `filial`/`carteira` dos leads. Cada lead do lote passa pela permissão base da ação um a um (`funnel.move`/`funnel.reopen`/`funnel.mark_lost`) e pelo escopo; quem não pode fica no resumo com o motivo. Tela: a barra de lote só mostra a ação com a permissão de lote **e** a base. Bootstrap: Administrador (coringa), Diretoria e Supervisor (com os requisitos), Gerente (grupo `funil`); Vendedor sem. Migração `funnel-bulk-permissions` (uma vez, auditada) liga as três (e os requisitos) nos cargos `diretoria`, `gerente` e `supervisor` já salvos. Ver `funnel.md`, "Visão Lista" |
| Configurar o quadro do funil (ZC-29) | `funnel.columns.edit` ("Configurar colunas e automações do funil", `sensitive`) | Criar, renomear, recolorir, reiconeizar, reordenar e excluir colunas e apontar as automações: `POST /api/{slug}/funnel/columns`, `PATCH`/`DELETE .../columns/{key}`, `PUT .../columns/order`, `PUT .../automations` e `POST .../restore`. `GET /api/{slug}/funnel/board` só exige acesso à empresa (os rótulos servem dashboard, campanhas e ficha). Sem a chave, a tela esconde a alça, o menu da coluna, "Nova coluna" e "Configurar automações" (e as ferramentas `funil_coluna_*`/`funil_automacoes_editar`/`funil_quadro_restaurar` somem do agente). Exclusão ainda obedece ao uso: coluna de desfecho ou apontada por automação → 409 `COLUMN_AUTOMATION_IN_USE`; com leads → 409 `COLUMN_NOT_EMPTY`. Bootstrap: Administrador (coringa) e Gerente (grupo `funil`); migração `funnel-columns` (uma vez, auditada) dá a chave ao `gerente` já salvo. Ver `funnel.md`, "Quadro configurável" |
| Exportar clientes | `clients.export` ("Exportar clientes", grupo Clientes) | Botão "Exportar" e caixas de seleção da lista `/[slug]/clientes` e `POST /api/{slug}/clients/export` (planilha completa ou lista para campanha; 403 sem a chave), sempre no escopo `filial`/`carteira` de `clients.view`. Bootstrap: Diretoria e Gerente (grupo `clientes`); migração `client-export-permission` (uma vez, auditada) dá aos cargos `diretoria` e `gerente` já salvos; o Vendedor não recebe. Ver `clients.md`, "Período da última compra e exportação" |
| Troca de filial do cliente | `clients.branch.edit` (`sensitive`) | "Trocar filial" ao lado de "Editar dados" na ficha (painel de Clientes e ficha do Funil) e `PATCH /api/{slug}/clients/{id}/branch`: o cliente precisa estar no escopo `clients.view` de quem troca (fora dele, 404); o destino é qualquer filial ativa da empresa (`GET /api/{slug}/branches?para=transfer` lista todas para quem tem a chave). Bootstrap: Diretoria e Gerente; migração `client-branch-permission` (uma vez, auditada) dá aos cargos `diretoria` e `gerente` já salvos; o Vendedor não recebe. O "Histórico de alterações" (`GET /api/{slug}/clients/{id}/history`) usa `clients.view`. Ver `clients.md`, "Troca de filial" |
| Painéis da fonte na ficha (hoje sem conector com painéis) | `clients.purchases.view`, `clients.credit.view` (`sensitive`) | Cartões "Histórico de compras" e "Crédito do cliente" (painel de Clientes e ficha do Funil); `GET /api/{slug}/clients/{id}/paineis/compras` e `.../paineis/resumo` (`clients.purchases.view`), `.../paineis/credito` (`clients.credit.view`), com o escopo `filial`/`carteira` do cliente; nenhum cargo inicial recebe (o Administrador, pelo coringa). O cartão **Frota** (`.../paineis/frota`) usa `clients.view` — quem vê a ficha vê a frota. `GET /api/{slug}/clients/source-status` (situação da fonte) só exige acesso à empresa |
| Relatório por campanha e clientes da campanha | `dashboard.campaign_report`, `dashboard.ranking`, `campaigns.clients` | Aba "Por campanha" do dashboard e `GET /api/{slug}/dashboard/campaign-report` (`dashboard.campaign_report`, escopo `dashboard.view`); bloco Ranking (`dashboard.ranking` — **exceção controlada à carteira**: todos os vendedores, só nome e resultado); tela `/[slug]/campanhas/{id}/clientes`, `GET /api/{slug}/campaigns/{id}/clients` e os atalhos "Ver clientes" (`campaigns.clients`, escopo `clients.view`; campanha fora do escopo → 404). Os filtros de regional/filial/vendedor e os volumes não têm chave própria. Bootstrap: Diretoria, Gerente e Vendedor; migração `campaign-report-permissions` (uma vez, auditada) dá relatório e ranking a quem tem `dashboard.view` + `campaigns.view` e `campaigns.clients` a quem tem `campaigns.view` + `clients.view`. Ver `dashboard.md` e `campaigns.md` |
| Configurações › Produtos | `settings.products.view`, `settings.products.manage` (`sensitive`) | Aba "Produtos" de `/[slug]/configuracoes` (o menu Configurações também aparece com `.view`; a `.view` assina o canal da empresa); condições de pagamento: `GET /api/{slug}/settings/payment-conditions` (`settings.products.view` **ou** `products.view` — quem vê produtos lê as colunas de preço), `POST`, `PATCH .../{id}`, `PUT .../reorder` (`manage`); campos do produto: `GET`/`POST /api/{slug}/settings/products/custom-fields`, `PATCH .../{id}`, `PUT .../reorder` (`view`/`manage`). As rotas da Ficha do cliente recusam a entidade `produtos` (422 `WRONG_ENTITY`; campo de produto pelo `PATCH` do cliente = 404) e vice-versa. Nenhum cargo inicial recebe; a migração `product-settings-permissions` (uma vez) dá as duas a quem tem `products.edit`. Ver `settings.md` e `offers.md` |
| Configurações dos dashboards | `settings.dashboards.view`, `settings.dashboards.edit` (`sensitive`) | Aba "Dashboards" de `/[slug]/configuracoes` (o menu Configurações também aparece com `settings.dashboards.view`); `GET /api/{slug}/settings/dashboards` (`view`), `PUT` (`edit`). Bootstrap: Diretoria; a migração `campaign-report-permissions` dá as duas a quem tem `settings.datasources.manage`. Ver `settings.md` |
| Preferências de vendas da empresa | `settings.sales.preferences.edit` (`sensitive`, grupo `configuracoes-vendas-preferencias`, **sem escopo**) | Card "Exibir e contabilizar cotações e propostas canceladas no histórico do cliente" da aba Vendas de `/[slug]/configuracoes` (ver com `settings.sales.view`; sem a chave, somente leitura) e `PUT /api/{slug}/settings/sales-preferences` (403 sem ela). A preferência própria de cada usuário (`/api/{slug}/me/preferences/client-history`) não tem chave própria: vale para quem vê o histórico (`proposals.view` ou `quotes.view`). A aba "Cotações e propostas" do cliente aparece com `proposals.view` **ou** `quotes.view`; cada tipo de documento só com a sua chave, no seu escopo. Bootstrap: Diretoria e Gerente; a migração `sales-preferences-permission` (uma vez, auditada) dá a chave a quem tem `settings.sales.edit`. Ver `proposals.md` e `settings.md` |
| Públicos prontos das campanhas | `settings.audiences.edit` ("Configurar públicos prontos", `sensitive`, grupo Configurações › Públicos prontos, sem escopo) | Aba "Públicos prontos" de `/[slug]/configuracoes` (o menu Configurações também aparece com ela); `GET`/`POST /api/{slug}/settings/audience-presets`, `PATCH .../{id}` e `PUT .../reorder` (403 sem a chave). Usar os públicos na campanha não tem chave própria: `POST /api/{slug}/campaigns/ready-audiences` (`campaigns.edit`). Tirar clientes à mão é editar a campanha (`campaigns.edit`); ver a lista "Clientes do público" (`POST /api/{slug}/campaigns/audience-clients`) aceita `campaigns.edit` ou `campaigns.view`; as categorias das regras (`GET /api/{slug}/campaigns/product-categories`) e os campos de lista do cliente do grupo "Dados do cliente" (`GET /api/{slug}/campaigns/client-fields`, ZC-87; sem `clients.view`, só campos sem `permissao` própria) aceitam `campaigns.edit`, `campaigns.view` ou `settings.audiences.edit`. **Público com a carteira** (decisão D3): a base do público, as contagens e a lista aplicam o escopo `carteira` de `clients.view` (`clientScopeFilter`: próprios clientes e, com "Ver o Bolsão", os sem vendedor). Bootstrap: Diretoria e Gerente; migração `audience-presets-permission` (uma vez, auditada) dá a chave a quem tem `settings.goals.edit` ou `campaigns.approve`. Ver `audience-presets.md` e `campaigns.md` |
| Central de alertas | `alerts.view` ("Ver alertas"), `alerts.resolve` ("Marcar alertas como resolvidos e ignorar alertas"), `alerts.bulk_ignore` ("Ignorar alertas em lote", exige `alerts.resolve`), grupo **Alertas** com escopos `filial` (filial do registro) e `carteira` (responsável do alerta); `settings.alerts.view`, `settings.alerts.edit` (`sensitive`, Configurações › Alertas, sem escopo) | Sino da barra superior, menu/RouteGuard `/[slug]/alertas` e `GET /api/{slug}/alerts`, `.../summary`, `.../{id}` (`alerts.view`); `POST .../{id}/resolve` e `.../ignore` (`alerts.resolve`; fora do que a pessoa vê → 404; já fechado → 409); `POST .../bulk-ignore` e a faixa "Ignorar os N" da tela (`alerts.bulk_ignore`; só no escopo da pessoa). "Equipe" não tem chave própria: `alerts.view` com a carteira sem restrição (Vendedor → 403 `ALERTS_TEAM_FORBIDDEN`), filiais do escopo, inclusive os sem responsável. Aba "Alertas" de `/[slug]/configuracoes` (o menu Configurações também aparece com `settings.alerts.view`); `GET`/`PUT /api/{slug}/settings/alerts` (`view`/`edit`). Bootstrap: grupo `alertas` só para o Gerente (com o lote); Diretoria, Supervisor e Vendedor com as folhas `alerts.view` + `alerts.resolve`; `settings.alerts.view` Diretoria; `configuracoes-alertas` Gerente. Migração `alerts-permissions` (uma vez, auditada): ver/resolver a quem tem `dashboard.view`, ver a configuração a `diretoria`/`gerente`, alterar ao `gerente`. Migração `alerts-bulk-ignore-permission` (uma vez, auditada): `alerts.bulk_ignore` ao `gerente` com `alerts.resolve`. Ver `alerts.md` |
| Metas das campanhas | `settings.goals.view`, `settings.goals.edit` (`sensitive`) | Aba "Metas" de `/[slug]/configuracoes` (o menu Configurações também aparece com `settings.goals.view`); `GET /api/{slug}/settings/goal-types` (`view`, ou `campaigns.edit`/`campaigns.view` para o assistente), `POST`/`PATCH` (`edit`). Bootstrap: Diretoria (as duas) e Gerente (`view`); a migração `goal-types-permissions` dá `view` a quem tem `settings.dashboards.view` e `edit` a quem tem `settings.dashboards.edit`. Ver `settings.md` |
| Produtos e ofertas | `products.view`, `products.edit`, `products.import` (`sensitive`), `products.prices.import` (`sensitive`; tabela de preços: `/api/{slug}/products/price-imports/**`; a migração `product-prices-import-permission` dá a quem tem `products.import`); `offers.view`, `offers.edit`, `offers.import` (`sensitive`) | Menu/RouteGuard `/[slug]/produtos` (`products.view`) e `/[slug]/ofertas` (`offers.view`); `GET/POST /api/{slug}/products`, `GET/PUT/DELETE .../products/{id}`, `POST/DELETE .../image` (`view`/`edit`); `GET .../products/options` (`products.view`, `offers.view` ou `portfolios.view` — filtro "Comprou o produto" das Carteiras); `GET/POST/PUT/DELETE /api/{slug}/offers[/{id}]` e `PATCH .../active` (`offers.view`/`offers.edit`, gravação limitada às filiais do escopo); aba Ofertas do produto: `GET .../products/{id}/offers` (`offers.view`), `POST` e `POST/PUT/DELETE .../offers/{offerId}` (`offers.edit`); planilhas `.../import/**` (`products.import`/`offers.import`). Bootstrap: Diretoria, Gerente e Vendedor só `view`; migração `products-and-offers` dá `products.view` a quem tinha `offers.view`. Ver `offers.md` |
| Estoque por filial | `stock.view` ("Ver estoque"), `stock.import` (`sensitive`) | Só com a fonte de estoque na empresa (sem fonte nada aparece). Menu/RouteGuard `/[slug]/estoque` (`stock.view` + `feature: "stock"`); `GET /api/{slug}/stock`, `.../stock/settings`, `.../stock/lookup`, `.../products/{id}/stock` (`stock.view`; sem escopo de filial — todas as filiais da empresa); coluna e filtros de estoque da lista de produtos, aba Estoque da ficha, selos da cotação, das ofertas e da campanha, Cobertura do estoque e "Consultar estoque" do Atendimento só com `stock.view` (`POST .../campaigns/stock-demand` exige `campaigns.view` **e** `stock.view`, 403 sem um deles); planilha `.../stock/import/**` (`stock.import`, só com a fonte = Planilha). Escolher a fonte: `settings.datasources.manage`. Bootstrap: `stock.view` para Diretoria, Gerente, Supervisor e Vendedor; migração `stock-permissions` (uma vez, auditada) dá `stock.view` a esses perfis e `stock.import` a quem tem `products.import`. Ver `stock.md` |
| Histórico de compras por produto | `purchase_history.import` ("Importar planilha de histórico de compras", `sensitive`, grupo Configurações › Fontes de dados) | Planilha `/api/{slug}/purchase-history/import{,/validate,/template}` (só com a fonte do histórico = Planilha; 409 senão) e o botão "Importar planilha" da linha Histórico de compras em Fontes de dados. Escolher a fonte: `settings.datasources.manage`. O filtro "Compra de produtos" e a Demanda prevista não têm chave própria: `campaigns.edit` (prévia do público) e `campaigns.view` + `stock.view` (`POST /api/{slug}/campaigns/stock-demand`; sem `stock.view`, 403 sem ler o histórico), com o escopo `filial` de campanhas limitando as filiais das compras (vazio = nenhuma). Nenhum cargo inicial recebe a chave; a migração `purchase-history-permissions` (uma vez, auditada) dá a quem tem `products.import`. Ver `purchase-history.md` |
| Tarefas e Agenda | `agenda.own` ("Usar as próprias Tarefas e Agenda") e `agenda.team` ("Ver as Tarefas e a Agenda da equipe e repassar"), grupo `agenda` com escopos `filial` (filial do cliente) e `carteira` (responsável); `settings.portfolio.view`/`.edit` (sensível) no grupo Configurações › Carteira | Menu/RouteGuard `/[slug]/tarefas` e `/[slug]/agenda` e as APIs `tasks`/`appointments` (`agenda.own`; repassar exige `agenda.team`). "Da equipe" exige `agenda.team` **sem carteira restrita** (403 `AGENDA_TEAM_FORBIDDEN`). Tipos de compromisso: `settings.portfolio.*`. Bootstrap: Vendedor `agenda.own`; Supervisor/Gerente `agenda`; Diretoria `agenda` + `configuracoes-carteira`. Migração `agenda-permission` (uma vez, auditada). Ver `agenda.md` |
| Carteiras e movimentação da carteira | `portfolios.view`, `portfolios.transfer`, `portfolios.coverage`, `portfolios.requests.decide` (grupo **Carteiras**, escopo `filial`); `clients.portfolio.request` (exige `conversations.bolsao`), `clients.portfolio.request_more` (grupo Clientes); `settings.portfolio.return` (`sensitive`, Configurações › Carteira) | Menu/RouteGuard `/[slug]/carteiras` e `GET /api/{slug}/portfolios/{clients,clients/ids,sellers,coverages,pending}` (`portfolios.view`); `POST .../portfolios/transfer[/preview]` (`portfolios.transfer`); `POST .../portfolios/coverages[/preview]` e `.../coverages/{id}/end` (`portfolios.coverage`); `POST /api/{slug}/portfolio-requests/{id}/{approve,reject,fulfill}` (`portfolios.requests.decide`; atender também `portfolios.transfer`; pedido fora das filiais → 404); `POST /api/{slug}/portfolio-requests` (`clients.portfolio.request` + `conversations.bolsao`), `POST .../more` e `GET .../cities` (`request_more`), `GET /api/{slug}/portfolio-requests` (qualquer das duas); `GET/PUT /api/{slug}/settings/portfolio-return` (`settings.portfolio.view`/`settings.portfolio.return`). Cobertura ativa amplia o escopo `carteira` do provisório com os titulares cobertos. Bootstrap: Gerente e Diretoria (tela e pedidos), Vendedor só `request_more`, Diretoria `settings.portfolio.return`. Migração `portfolio-movement` (uma vez, auditada). Ver `portfolios.md` |
| Meu dia e resumo matinal | `my_day.view` (grupo **Meu dia**, sem escopo próprio: cada bloco usa a permissão e o escopo do grupo de origem); `settings.portfolio.morning_summary` (`sensitive`, Configurações › Carteira) | Menu/RouteGuard `/[slug]/meu-dia`, `GET /api/{slug}/my-day/who-to-serve` (`my_day.view` + `clients.portfolio`, senão 403) e `GET/PUT /api/{slug}/my-day/preferences` (`my_day.view`; no "visualizar como" o PUT é 403 `VIEW_AS_READ_ONLY`). Blocos: Compromissos e Tarefas exigem `agenda.own`; Quem atender hoje exige `clients.portfolio`. Receber o resumo exige `my_day.view` na empresa. `GET/PUT /api/{slug}/settings/morning-summary` e `GET .../templates` (`settings.portfolio.view` / `settings.portfolio.morning_summary`). Bootstrap: Vendedor, Gerente e Diretoria `my_day.view`; Diretoria a chave do resumo pelo grupo `configuracoes-carteira`. Migração `my-day-permission` (uma vez, auditada): `my_day.view` a quem tem `agenda`/`agenda.own`/`clientes`/`clients.portfolio`; a chave do resumo a quem tem `settings.portfolio.edit\|return\|importance`. Ver `my-day.md` |
| Importância do cliente | `settings.portfolio.importance` ("Alterar a Importância do cliente (cortes e ordem da Prioridade)", `sensitive`, Configurações › Carteira); ver: `settings.portfolio.view` | `GET/PUT /api/{slug}/settings/portfolio-importance` (`settings.portfolio.view`/`settings.portfolio.importance`; sem a chave o card fica somente leitura). Ver a importância e o faturamento não tem chave própria: quem vê o cliente (`clients.view` e escopos) vê. Bootstrap: Diretoria (grupo `configuracoes-carteira`). Migração `client-importance` (uma vez, auditada) dá a chave a quem tem `settings.portfolio.edit`. Ver `clients.md`, "Importância do cliente" |
| Minha carteira | `clients.portfolio` ("Ver a Minha carteira", grupo Clientes) | Menu/RouteGuard `/[slug]/carteira` e `GET /api/{slug}/clients/portfolio` (403 sem a chave). "Da equipe" (`visao=equipe`) não tem chave própria: exige o escopo de `clients.view` **sem carteira restrita** (403 `PORTFOLIO_TEAM_FORBIDDEN` com ela) e lista os clientes com vendedor das filiais do escopo. Aba Bolsão: `conversations.bolsao`; "Assumir" nela: `conversations.take`; "Criar lead": `funnel.create`; "Abrir lead": `funnel.view`. Bootstrap: Diretoria, Gerente, Supervisor e Vendedor; migração `portfolio-permission` (uma vez, auditada) dá a chave aos perfis salvos com `clients.view`. Ver `portfolio.md` |
| Bolsão (atendimento, clientes e carteira) | `conversations.bolsao` ("Ver o Bolsão") | Uma chave para todo o Bolsão (a chave foi mantida; só o rótulo mudou, então os perfis existentes conservam o acesso). **Atendimento**: chip "Bolsão" e `GET /api/{slug}/conversations?filtro=bolsao` (403 sem a chave), contador `GET /api/{slug}/conversations/bolsao`; sem a chave, `conversationScopeFilter` esconde as conversas do Bolsão de toda lista, do detalhe (404), da prévia na ficha, do indicador de não lidas e do canal da conversa — e assumir/responder dá 404. Assumir do Bolsão exige também `conversations.take` (ordem: auth → empresa 404 → permissão 403 → escopo). **Clientes**: com a carteira restrita e sem a chave, `clientScopeFilter` tira os clientes sem vendedor (lista, ficha 404, exportação, público e clientes da campanha) e `assertClientPlacement` recusa cadastrar sem vendedor (403 `OUT_OF_SCOPE`); a opção "Bolsão" do filtro de vendedor só aparece com a chave (`vendedor=sem` sem ela é ignorado). **Bolsão de clientes**: `GET /api/{slug}/clients/bolsao` (`clients.view` + a chave; 403 sem ela). Bootstrap: Gerente (grupo `atendimento`), Supervisor e Diretoria; **Vendedor de fábrica vem sem** (a empresa libera por perfil); migração `bolsao` (uma vez, auditada) deu a chave aos perfis com `conversations.view`. Ver `conversations.md`, "Bolsão", e `clients.md`, "Bolsão de clientes" |
| Atribuir e transferir conversas | `conversations.assign` ("Atribuir e transferir conversas") | Botão/menu "Atribuir"/"Transferir" no cabeçalho da conversa, modo "Selecionar" e barra de lote no Atendimento; `POST /api/{slug}/conversations/{id}/assign`, `POST /api/{slug}/conversations/assign` (lote), `POST /api/{slug}/conversations/assignable-sellers` e `GET /api/{slug}/conversations/ids`. Só conversas no escopo de quem atribui (`findScopedConversation`; fora dele, 404) e só para destinos elegíveis à filial da conversa (422 `SELLER_NOT_ELIGIBLE`). Bootstrap: Gerente (grupo `atendimento`, suas filiais), Supervisor (suas filiais) e Diretoria (todas); o Vendedor não. Migração `conversation-assign-permissions` (uma vez, auditada): cria o perfil Supervisor (`empresa`+`filial`; Atendimento ver/Bolsão/responder/assumir/template/atribuir, Funil ver e mover, Clientes e Cotações ver, Dashboard e equipe, Campanhas ver, Produtos e Ofertas ver) logo abaixo do Gerente na hierarquia, se não existir, e dá a chave aos cargos `gerente` e `diretoria` já salvos. Ver `conversations.md`, "Atribuir e transferir" |
| Resetar a conversa do contato (ZC-42) | `conversations.reset` ("Resetar a conversa do contato (apaga mensagens e memórias do Agente Atendente)", `sensitive`, grupo Atendimento) | Sem tela: `GET` (opções do reset por número) e `POST /api/{slug}/contacts/{contactId}/conversation/reset` (403 sem a chave; as conversas resetadas — e, quando as memórias saem, todas as do contato — precisam estar no escopo `filial`/`carteira` de `conversations.view`, senão 404) e as ferramentas `atendimento_conversa_reset_opcoes` (leitura) e `atendimento_conversa_resetar` (MCP e Agente Assistente, destrutiva). Bootstrap: **só o Administrador**, pelo coringa; o Gerente passou a listar as folhas do Atendimento uma a uma (em vez do nó `atendimento`) para não herdar a chave. Sem migração: nenhum perfil gravado deve recebê-la. Ver `conversations.md`, "Reset do atendimento do contato" |
| Responder conversas de outra pessoa | `conversations.reply_others` ("Responder conversas assumidas por outra pessoa"; exige `conversations.reply`) | Compositor liberado na conversa assumida por outra pessoa (texto, emoji, anexo, áudio, reação, reenvio, "digitando"; template continua exigindo `conversations.send_template`) — `evaluateComposer({ canReplyOthers })` na tela e em `send-service`/`conversation-signals-service`; com o Agente Atendente atendendo, responder assume sem `conversations.take`; "Devolver ao agente" na conversa de outra pessoa (`POST .../agent-return`). Respeita o escopo da conversa (fora dele, 404). Bootstrap: Diretoria (com `conversations.reply`), Gerente (grupo `atendimento`) e Supervisor; o Vendedor não. Migração `conversation-reply-others-permission` (uma vez, auditada) liga a chave (e o requisito) nos cargos `diretoria`, `gerente` e `supervisor` já salvos. Ver `conversations.md`, "Responder conversa de outra pessoa" |
| Agente Atendente | `sales_agent.view` (no grupo **Dashboard**, escopos `filial` e `carteira`), `sales_agent.configure` (`sensitive`, grupo Agente Atendente, escopo `filial`), `conversations.contact_memories` | Aba "Agente Atendente" do dashboard (só se a empresa usa o agente) e `GET /api/{slug}/dashboard/sales-agent` e `.../sales-agent/sessions` (`sales_agent.view`; filial do atendimento; carteira pela regra configurada em Configurações → Dashboards: responsável do lead, destino da passagem ou só filial); bloco "Agente Atendente nesta campanha" (aba Por campanha) e colunas do agente (aba Campanhas) só com `sales_agent.view`. O endereço antigo `/[slug]/agente-vendedor` só redireciona. Aba "Agente Atendente" de `/[slug]/configuracoes` (o menu Configurações também aparece com `configure`) e `/api/{slug}/settings/sales-agent/**` (configuração, interruptor, fichas — inclusive `DELETE .../cards/{familia}` —, memórias da empresa, simulador; os atributos do produto e a "Nova família" da aba Conhecimento usam as rotas de Configurações › Produtos com `settings.products.manage`): `sales_agent.configure` **e** acesso a todas as filiais (escopo global; restrito → 403 `SALES_AGENT_SCOPE`). Conversa: `GET .../conversations/{id}/agent` e `GET .../contact-memories` (`conversations.view` + escopo da conversa); `PATCH/DELETE .../contact-memories/{id}` (`conversations.contact_memories`); "Devolver ao agente" `POST .../agent-return` (`conversations.take` + responsável da conversa, ou `conversations.reply_others` na conversa de outra pessoa). Bootstrap: `view` para Diretoria e Gerente; `contact_memories` para Gerente e Vendedor; `configure` só o Administrador. Migração `sales-agent-permissions` (uma vez, auditada) faz o mesmo nos perfis salvos e retira a antiga `integrations.agents.view`. Ver `sales-agent.md` |
| Tempo real | `COMPANY_RESOURCE_VIEW_KEYS` + escopo | `POST /api/pusher/auth` (`src/lib/pusher/channel-auth.ts`): `-all` exige filial global; `-branch-{id}` exige a filial no escopo; `-conversation-{id}` exige `conversations.view` + conversa no escopo (sem `conversations.bolsao`, conversa do Bolsão fica fora); durante "visualizar como" vale o contexto simulado. Desde a ZC-23, permissões e escopo de filial dos canais da empresa são os **de dentro da empresa** (`ctx.auth` do `buildCompanyContext`: perfis por empresa da ZC-17 e a concessão D24), não os globais |
| Visualizar como | coringa `*` real (sem chave no catálogo) | Seletor no cabeçalho (`realIsAdministrator`); `GET /api/view-as/roles`, `GET /api/view-as/branches?slug=` (empresa inexistente → 404), `GET /api/view-as/users?q=&limit=` (`PaginatedResponse`, máx. 20) e `POST /api/view-as/events` avaliam o usuário REAL (`withAuthRoute({ realAdministratorOnly })`) → 403 `VIEW_AS_FORBIDDEN` sem coringa |
| Visitas e check-in | `visits.view`, `visits.checkin`, `visits.team`; `settings.portfolio.visits` (sensível); `clients.edit` (localização) | Menu/RouteGuard `/[slug]/visitas` (`visits.view`, e Visitas ligado); `GET /api/{slug}/visits[/{id}]`, `GET .../visits/config` (`visits.view`; `visao=equipe` exige `visits.team` + carteira sem restrição, senão 403 `VISITS_TEAM_FORBIDDEN`), `GET .../visits/current`, `POST .../visits/checkin`, `POST .../visits/{id}/checkout`, `GET .../visits/{id}/proposals`, `POST .../visits/upload-url` (`visits.checkin`; "visualizar como" recusa); `GET/PUT /api/{slug}/settings/visits` (`settings.portfolio.view`/`settings.portfolio.visits`), `GET .../settings/visits/templates` (`settings.portfolio.visits`); `GET/PUT /api/{slug}/clients/{id}/location` (`clients.view`/`clients.edit`). Escopos `filial → filialId`, `carteira → vendedorId`. Ver `visits.md` |
| Aprender — painel de cursos | `learning.manage` ("Gerenciar cursos", `sensitive`, grupo **Cursos do Aprender** da Administração); o grupo Aprender da tela Perfis usa `roles.view`/`roles.edit` | Menu/RouteGuard `/administracao/cursos` (`learning.manage`); `/api/learning/**` (`learning.manage`, 403 sem ela; global, sem empresa); `GET/PUT /api/roles/{id}/learning-courses` (`roles.view` / `roles.edit` + hierarquia do perfil); canal Pusher `private-learning` (`learning.manage`). Bootstrap: só o Administrador (coringa); nenhum cargo salvo foi reescrito. Ver `learning.md` |
| Aprender — área dos alunos | **Sem folha nova**: abre para todo usuário logado; quem vê cada curso é decidido **por curso** (`canSeeCourse`: publicado + ao menos uma aula publicada + empresa ativa E perfil ativo liberados; o Administrador vê todos) | Menu/`RouteGuard` da área `learning` (`/aprender/**`, sem exigência de permissão); `/api/learning/me/**` (sessão, sem `permission`; curso/aula não visível → 404 igual); canal Pusher `private-learning-catalog` (qualquer usuário autenticado, payload `{ tipo, cursoId? }`, sem progresso). Ajuda da tela: a empresa de `?empresa=` repete a resolução do slug (ativa + acesso) e é ignorada em silêncio. Ver `learning.md` |
| Meu perfil | **Sem folha nova** para os dados da conta: só exige estar logado; sempre os dados de quem está logado (também no "visualizar como"). Aba MCP (ZC-19): `profile.api_token.view` e `profile.api_token.manage` (`sensitive`), grupo **Meu perfil** | Página `/perfil` (fora do `/[slug]`, item "Meu perfil" no menu do avatar; `getAuthEntry`, sem `RouteGuard` de permissão); `PUT /api/users/me/profile` e `POST/DELETE /api/users/me/photo` (`withAuthRoute` sem `permission`; chave da foto só do próprio usuário). A aba Segurança (senha) está "Em desenvolvimento". **Acesso por agentes (MCP)**: a aba `?aba=mcp` e `GET /api/users/me/api-tokens` exigem `view`, que também é exigida para o token funcionar em `POST /api/mcp` (sem ela, 403); gerar, gerar outro e revogar (`POST /api/users/me/api-tokens`, `DELETE .../{tokenId}`) exigem `manage` (403; no "visualizar como", 403 `VIEW_AS_READ_ONLY`). Bootstrap: só o Administrador (coringa), sem migração. Cada ferramenta do MCP reavalia a permissão da sua rota com o contexto do dono do token. Ver `users-access.md` e `mcp.md` |
| Cadastros da empresa (ZC-17) | `company.data.view`, `company.data.edit` (`sensitive`: nome, identificador e tema), `company.branches.edit`, `company.branches.import` (`sensitive`; subgrupo "Filiais e regionais da empresa", `viewKey` `company.data.view`), `company.users.view`, `company.users.edit` (`sensitive`), `company.roles.view`, `company.roles.edit` (`sensitive`; subgrupo "Perfis da empresa", `viewKey` `company.roles.view`), grupo **Cadastros da empresa**, sem escopo | Menu/RouteGuard `/[slug]/empresa` (qualquer de `company.data.view`, `company.branches.edit`, `company.branches.import`; abas Dados gerais/Tema com `company.data.view`, Regionais/Filiais com qualquer das três) e `/[slug]/usuarios` (`company.users.view`) e `/[slug]/perfis` (`company.roles.view`; `/perfis/novo` exige `company.roles.edit`); `GET`/`PATCH /api/{slug}/company` (`view`/`edit`: dados e tema; `ativa` é descartado), logo e capa (`company.data.edit`); leitura de regionais, filiais e uso de filiais (qualquer das três), escrita (`company.branches.edit`) e importação (`company.branches.import`) em `/api/{slug}/company/**` (as chaves da empresa **não** autorizam o canal `-all`; gravar filial/regional invalida também os filtros e seletores `["company", slug, ...]`); `GET /api/{slug}/users` (`company.users.view`); `GET .../users/options`, `GET .../users/lookup`, `POST .../users`, `POST .../users/links`, `PATCH`/`DELETE .../users/{id}` (`company.users.edit`). `GET`/`PATCH`/`DELETE /api/{slug}/roles/{id}`, `PUT .../roles/reorder` e `POST .../roles/{id}/restore` (`company.roles.view`/`company.roles.edit`) e as ferramentas `empresa_perfis_listar`/`empresa_perfis_detalhar` do MCP (`company.roles.view`). As chaves globais `companies.*`/`users.*` **não** abrem estas telas. Nenhum perfil inicial recebe (o Administrador, pelo coringa); a migração `company-roles-permissions` deu `company.roles.*` a quem já tinha `company.users.*`. Ver `company-users.md` |

## Exceções autenticadas deliberadas

| Rota | Justificativa |
|---|---|
| `GET /api/users/me` | Dados do próprio usuário autenticado (cargos, permissões efetivas, empresas vinculadas) |
| `/[slug]/*` (layout) | Exige só vínculo com a empresa; cada tela aplica a sua permissão |

---

**Mantido por**: Equipe Zaturno
**Última atualização**: 2026-11-22

## Agente Assistente (ZC-20)

- Usar o assistente não tem permissão própria: qualquer pessoa logada usa o chat (`/api/assistant/**`, só a
  própria pessoa e as próprias conversas — a de outra pessoa é 404).
- As **ferramentas seguem o perfil**: a lista do turno é `personCanUse` sobre `MCP_TOOLS` (perfil da empresa aberta
  quando houver) e cada chamada passa pela rota espelhada, que aplica empresa (404), termos, empresa pendente,
  permissão (403) e escopos. O botão de configuração do chat exige `integrations.ai.edit`. Ver `assistant.md`.

## Relatórios em PDF e planilhas (ZC-30, ZC-89)

- **Sem folha nova.** As ferramentas `relatorio_pdf_gerar` e `relatorio_planilha_gerar` (XLSX/CSV, ZC-89) não têm
  permissão fixa; as rotas `POST /api/{slug}/reports/pdf` e `POST /api/{slug}/reports/spreadsheet` exigem a permissão da
  área de onde os dados vêm (403 sem ela), e os serviços aplicam os mesmos escopos da tela:

| Tipo | Permissão |
|---|---|
| `meu_dia`, `meus_resultados` | `dashboard.view` |
| `time` | `dashboard.team` |
| `resultados` | `dashboard.results` |
| `base` | `dashboard.base` |
| `campanhas` | `dashboard.campaigns` |
| `relatorio_campanha` | `dashboard.campaign_report` (ranking só com `dashboard.ranking`) |
| `agente_vendedor` | `sales_agent.view` |
| `classificador_oportunidades` | `classificador.opportunities` |
| `classificador_resultados` | `classificador.results` |
| `personalizado` | só o acesso à empresa (os dados vieram de ferramentas que já exigiram as suas permissões) |

- **Download só por quem gerou**: `GET /api/{slug}/reports/{id}/download` (comum aos formatos) busca por empresa e dono (de outra pessoa ou de
  outra empresa: 404) e repete a permissão do tipo e as extras gravadas no registro (`dashboard.ranking` quando o
  arquivo leva a tabela do ranking — um CSV de outra tabela não a exige; quem perdeu qualquer uma: 403). Ver `reports.md`.

## Marketing (ZC-93)

Folhas `marketing.view`, `marketing.configure`, `marketing.manage_sends` (ZC-100: comprovar conversões e testar, ativar, pausar e reprocessar os envios, também os do Google Ads, ZC-98, cuja ativação exige todas as filiais e carteiras; ver `marketing-meta-web.md`, `marketing-meta-whatsapp.md` e `marketing-google-ads.md`), `marketing.consent` e `marketing.privacy`, mais `integrations.marketing.view`/`edit`. São independentes entre si e nenhuma foi concedida aos perfis existentes. Consultar a jornada exige também alcançar o lead ou o contato (filial e carteira); configurar exige todas as filiais. Os eventos e o histórico de conversões (ZC-95) reaproveitam `marketing.view` e `marketing.configure`; o valor exige também `quotes.view` sobre o lead. Sites, formulários e links (ZC-94) também usam `marketing.view` e `marketing.configure`; abrir ou resolver um recebimento com pendência exige ainda as permissões de clientes e do funil (`marketing-sites.md`).

Formulários da Meta (ZC-96) reaproveitam `marketing.view` (consultar) e `marketing.configure` (conectar, configurar, ativar, simular e recuperar; exige todas as filiais e carteiras). Com escopo de filial ou carteira, os recebimentos mostram só os que viraram leads ao alcance da pessoa.

## Painel de Marketing (ZC-102)

O painel exige conjuntamente `marketing.view` e `funnel.view` no menu, nas rotas e nas ferramentas. Ver [matriz de acesso do painel](marketing-dashboard.md).
