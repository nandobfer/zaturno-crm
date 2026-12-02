# Módulo: Cadastros da empresa — Empresa, Usuários e Perfis (ZC-17, ZC-26)

Dentro do CRM (`/[slug]/...`), a área **Cadastros** do menu tem, além de Produtos, Estoque e Clientes:

- **Empresa** (`/[slug]/empresa`; menu com `company.data.view`, `company.branches.edit` ou `company.branches.import`):
  a própria empresa cuida do cadastro, do tema, das regionais e das filiais.
- **Usuários** (`/[slug]/usuarios`, `company.users.view`): as pessoas vinculadas à empresa, com convite por e-mail.
- **Perfis** (`/[slug]/perfis`, `company.roles.view`): os perfis que valem **só nesta empresa** (ZC-26).

Nada disso passa pela Administração global: as chaves `companies.*`/`users.*` não abrem estas telas e as chaves da
empresa não abrem a Administração. Chaves e guardas em `permissions.md` (matriz, "Cadastros da empresa").

## Empresa (`CompanyDataPage`)

As **mesmas quatro abas** da Administração (`CompanySectionTabs`, aba na URL `?aba=`, painéis montados e animados com
Framer Motion):

| Aba | Quem vê | Conteúdo |
|---|---|---|
| Dados gerais | `company.data.view` | `CompanyForm variant="own"`: só **nome** e **identificador**; abaixo, com `company_plan.view`, o card do plano (`PlanSummaryCard`, "Alterar plano" leva ao Meu plano com `company_plan.manage`) |
| Tema | `company.data.view` | `CompanyThemeForm`: cores, fundo do menu, descrição, ícone, logo e capa |
| Regionais | `company.data.view`, `company.branches.edit` ou `company.branches.import` | `RegionsPanel` (criar/editar com `company.branches.edit`) |
| Filiais | idem | indicador "Filiais" do plano (usadas / limite, barra pelos limiares, tempo real) + `BranchesPanel` (editar com `company.branches.edit`, importar planilha com `company.branches.import`) |

- Aba fora das permitidas cai na primeira visível; sem `company.data.view` o cadastro da empresa nem é lido.
- "Empresa ativa" e a troca manual de plano continuam só em `/administracao/empresas/{id}`.
- A empresa é sempre a do slug (`withCompanyRoute`), nunca um id na query ou no corpo:

| Rota | Permissão |
|---|---|
| `GET /api/{slug}/company` | `company.data.view` |
| `PATCH /api/{slug}/company` (dados ou tema; `ownCompanyUpdateSchema`, `ativa` descartado) | `company.data.edit` |
| `POST /api/{slug}/company/logo`; `POST`/`PATCH`/`DELETE .../company/cover` | `company.data.edit` |
| `GET .../company/regions`, `GET .../company/branches`, `GET .../company/branches/usage` | qualquer de `company.data.view`, `company.branches.edit`, `company.branches.import` |
| `POST .../company/regions`, `PATCH .../company/regions/{id}`, `POST .../company/branches`, `PATCH .../company/branches/{id}` | `company.branches.edit` |
| `GET .../company/branches/import/template`, `POST .../import/validate`, `POST .../import` | `company.branches.import` |

- Os serviços são os da Administração (`company-service`, `region-service`, `branch-service`, `branch-import`), sem
  regra nova: filial/regional de outra empresa → 404 (busca por `{ _id, companyId }`); criar ou reativar filial ativa
  e importar em lote passam por `assertCanAdd("filiais")` → 409 `PLAN_LIMIT_REACHED` (o aviso global abre sozinho);
  auditoria `Empresa`/`Filial`/`Regional` com a empresa.
- `GET .../company/branches/usage` responde `getTotalFeatureUsage(companyId, "filiais")`: a mesma contagem da guarda
  (`countTotalFeature`, só filiais ativas) e o mesmo limite — indicador e bloqueio nunca divergem.
- Trocar o identificador pede confirmação ("Trocar o endereço do CRM?") e leva para `/{novo}/empresa`, mantendo a aba;
  o cache do endereço antigo não é removido na hora (a tela ainda o observa até navegar) e expira sozinho.
- Gravar ou importar filial/regional invalida também os filtros e seletores do CRM (`companyDirectoryKeys`: filiais,
  resumo "possui filiais" e membros), para Clientes, Funil etc. não ficarem com a lista antiga.
- Tempo real do indicador de filiais: só para quem também tem uma chave de recurso da empresa (ex.: `company_plan.view`);
  as chaves de Cadastros da empresa não abrem o canal `-all`, que leva eventos de outros módulos.
- Sem `company.data.edit`: Dados gerais e Tema em leitura; sem `company.branches.edit`, regionais e filiais em
  leitura.

## Usuários (`CompanyUserList`)

Serviço `src/features/company-users/services/company-user-service.ts`; schemas `src/features/company-users/schemas.ts`
(os mesmos na API e nos formulários).

### Lista

- Só quem tem vínculo com esta empresa (`users.atribuicao.extra.empresas[].companyId`), ativos e inativos (vínculo por
  regional conta: o vínculo é da empresa). Colunas: usuário, **perfis nesta empresa** (sem perfil próprio, os que
  valem nela — os globais, sem rótulo), filiais/regionais, status e ações.
- Aviso "Acessa todas as empresas pelo perfil global" quando os perfis globais não restringem `empresa`.
- Busca por nome/e-mail na URL (`?search=`). Tempo real: evento `company-users-changed` (`{ userId }`) no canal
  `private-company-{companyId}-all`; a lista refaz.

### Adicionar usuário (convite por e-mail)

1. E-mail → `GET /api/{slug}/users/lookup?email=` devolve só `{ existe, nome, jaVinculado, gerenciavel, id }`.
2. Conforme a resposta:
   - **existe** → confirma o nome e escolhe perfis (≥ 1) e, opcionalmente, regionais/filiais desta empresa;
     `POST /api/{slug}/users/links` acrescenta **só o vínculo** (dados e outras empresas intactos). Repetir é
     idempotente (200 `already-linked`, nada gravado). E-mail sem conta → 404 `USER_NOT_FOUND`;
   - **já vinculado** → aviso e "Editar vínculo";
   - **acima na hierarquia** → aviso, sem ação (o servidor também responde 403 `HIERARCHY`);
   - **não existe** → cadastro com o e-mail preenchido e travado ("Trocar e-mail" volta ao passo 1): nome, celular,
     o **acesso** (ZC-82: "Enviar convite por e-mail", padrão quando disponível, ou "Definir senha inicial" com senha
     e confirmação), perfis e filiais. `POST /api/{slug}/users` cria a conta pela porta única
     `createProfileWithAccount`, já vinculada **só a esta empresa** e **sem perfil global** (409 `EMAIL_TAKEN`). No
     convite, a conta nasce sem senha, a auditoria leva `convite: true` e o e-mail sai depois da conta (falha no envio
     devolve `convite: { enviado: false, motivo }` sem desfazer o cadastro); convite indisponível → 409
     `INVITE_UNAVAILABLE` antes de criar. `GET /api/{slug}/users/options` traz `convite: { disponivel, motivo }`.

### Reenviar convite (ZC-82)

- Quem foi cadastrado por convite e ainda não definiu a senha aparece com o selo **"Aguardando definir senha"**
  (`aguardandoSenha` no DTO) e a ação **"Reenviar convite"**.
- `POST /api/{slug}/users/{id}/invite` (`company.users.edit`): empresa pelo slug (404 genérica), usuário sem vínculo
  com esta empresa → 404, acima na hierarquia → 403 `HIERARCHY`, o próprio → 409 `SELF_INVITE`, inativo → 409
  `USER_INACTIVE`, senha já definida ou Google → 409 `PASSWORD_ALREADY_SET`, convite indisponível → 409
  `INVITE_UNAVAILABLE`. Devolve `{ enviado, motivo }`; o envio é auditado pelo módulo Autenticação (`ENVIAR_CONVITE`).

### Editar vínculo e remover vínculo

- `PATCH /api/{slug}/users/{id}`: perfis, regionais e filiais **desta** empresa; os demais vínculos e os perfis
  globais não mudam. Sem alteração, nada é gravado nem auditado.
- `DELETE /api/{slug}/users/{id}` (excluir da lista): remove **só o vínculo** com esta empresa — a conta, os perfis
  globais e as outras empresas continuam. Confirmação diz o que acontece; com perfil global sem restrição de
  empresa, avisa (e o toast repete, `continuaComAcesso: true`) que a pessoa continua acessando a empresa.
- Remoção otimista: a linha sai na hora e volta com toast se o servidor recusar.

### Regras

- Perfis que uma empresa dá: **os perfis da própria empresa abaixo do perfil de referência do dono mais o próprio
  perfil do dono** (D3), ativos; qualquer outro global nos perfis **acrescentados** → 400 `INVALID_ROLE` (o que o
  vínculo já tinha continua aceito), além da regra de concessão do perfix (`resolveRoles` com o `companyId` do
  vínculo → 403 `ROLE_ESCALATION`).
  `GET /api/{slug}/users/options` lista esse conjunto (com o bloqueio do perfix), mais regionais e filiais da empresa.
- Filiais/regionais só desta empresa (`validateCompanyLinks` com o `companyId` da rota).
- Ninguém altera nem remove o **próprio** vínculo (409 `SELF_LINK`/`SELF_UNLINK`) e ninguém mexe em quem tem perfil
  acima — globais **mais** os desta empresa (403 `HIERARCHY`). Usuário sem vínculo com a empresa → 404.
- Os perfis escolhidos aqui são **perfis por empresa** e substituem os globais dentro desta empresa (regra em
  `permissions.md`, "Cargos globais e empresas"). Como só valem no vínculo, **nenhum deles abre outra empresa** —
  inclusive o perfil do dono (D1, ZC-26).
- Auditoria `Usuario`, com `companyId`: `CRIAR` (`origem: "empresa"`, `senhaInicial: true`, nunca a senha) e
  `ATUALIZAR` com o vínculo antes/depois (`{ empresa: null }` ao vincular; `depois: { empresa: null }` ao remover).
- Depois de gravar: `forgetCompanyMembersCache()` (seletores de responsável) e o evento de tempo real.
- **Limite de usuários do plano (ZC-23, R1):** cadastrar conta nova e vincular conta existente conferem o limite da
  empresa (`assertUsersFit`: incluídos no plano + vagas adicionais ativas) **antes** de gravar; sem espaço, 409
  `PLAN_LIMIT_REACHED` (o aviso mostra "Contratar vagas" quando dá para comprar) e nada é gravado. Gravado, avisa o
  indicador de usuários do Meu plano (`notifyTotalChanged("usuarios")`). Editar e remover vínculo não conferem.

## Perfis da empresa (`CompanyRoleList`, ZC-26)

Tela `/[slug]/perfis` (Cadastros, logo depois de Usuários) e APIs `/[slug]/roles/**`: a empresa cria e edita os
**próprios perfis**, que valem **só dentro dela**. Componentes, hooks e serviços em `src/features/company-roles/`,
moldados nos de `src/features/roles/` (que continuam sendo os perfis globais da Administração).

| Rota | Permissão |
|---|---|
| `GET /api/{slug}/roles` (`?search=`, `?ativo=`) | `company.roles.view` |
| `GET /api/{slug}/roles/{id}` | `company.roles.view` |
| `POST /api/{slug}/roles` | `company.roles.edit` |
| `PATCH`/`DELETE /api/{slug}/roles/{id}` | `company.roles.edit` |
| `PUT /api/{slug}/roles/reorder` (nova ordem da empresa) | `company.roles.edit` |
| `POST /api/{slug}/roles/{id}/restore` ("Restaurar do global") | `company.roles.edit` |

### Modelo e isolamento

- `roles.companyId` ausente/`null` = perfil **global** (Administração); com a empresa = perfil **da empresa**, sempre
  restrito ao escopo `empresa`, sem `*` e sem chaves de Administração/Integrações (o `pre("validate")` do modelo
  garante isso também fora da API).
- `posicaoHierarquia` é a ordem **e** a hierarquia da empresa: a lista é arrastável e a ordem vale para quem pode
  conceder o quê. `origemRoleId` + `sincronizado` dizem se o perfil é um clone que ainda segue o global.
- **Limitação conhecida — duas escalas:** a posição de um perfil da empresa é o índice que o global tinha no
  nascimento (ou o fim da lista, para os criados nela) e **não** acompanha a hierarquia global depois disso (a ordem da
  empresa é dela, por decisão do plano). Os perfis da empresa entre si sempre comparam certo; mas a comparação de um
  perfil da empresa com um perfil **global** (ex.: quem tem perfil da empresa gerindo um usuário que só tem global, ou
  o perfil do dono) usa índices de escalas diferentes. Excluir ou reordenar globais desloca os índices globais e pode
  deixar um perfil da empresa no mesmo nível (ou acima/abaixo) de um global de que antes estava longe — `canManageUser`
  usa `<=`, então "mesmo nível" bloqueia. Para reajustar, reordene os perfis na tela da empresa.
- **Escopo de dados só se concede o que se tem:** ninguém tira de um perfil da empresa uma restrição (`filial`,
  `carteira`) que ele mesmo tem nesta empresa (403 `SCOPE_ESCALATION`, ao criar, editar e restaurar). Ao criar, o
  perfil já nasce com as restrições de quem cria (marcadas e travadas na tela); ao editar, a restrição que o perfil
  não tinha pode continuar de fora (não é elevação).
- `slug` é único por `{ companyId, slug }` (global no par `null`), por índice composto — o índice antigo `slug_1` sai
  na migração `company-roles-indexes`.
- Toda leitura/edição/exclusão é por `{ _id, companyId }`: perfil de outra empresa → 404. Pela API **global**, perfil
  da empresa também dá 404 (as rotas globais leem só `companyId: null`).
- Perfis da empresa nunca contam como perfil global: `getRolesByIds` devolve a empresa dona, a atribuição
  (`getGlobalRolesByIds`) e o vínculo (`withCompanyRoles`) descartam o que não é da empresa, e a Administração
  recusa perfil da empresa em `cargos` globais (400 `INVALID_ROLES`). Ver `permissions.md`, D1.

### Nascimento (bootstrap, D2/D3)

- **Teto = perfil de referência do dono**: o perfil ativo mais alto de `Company.criadaPor` **dentro da empresa** —
  os perfis com `companyId` dela no vínculo (`users.atribuicao.extra.empresas[].cargos`), carregados por
  `withCompanyRoles` (que já descarta inativo e perfil de outra empresa). Sem perfil da empresa no vínculo, o global
  ativo mais alto dele; sem `criadaPor` (empresa criada pela Administração) ou sem perfil ativo, o Administrador
  (`*` de `BOOTSTRAP_ROLES`).
- Cada global ativo **abaixo do teto** vira um perfil da empresa (`origemRoleId`, `sincronizado: true`,
  `posicaoHierarquia` = posição do global), com permissões sem Administração/Integrações e escopo `empresa` forçado.
  O perfil do próprio dono **não** é clonado: quando ele é global, aparece na lista em **leitura**; quando é um perfil
  da empresa, aparece uma única vez como o próprio topo, sem clone duplicado.
- Depois de criar os clones, os vínculos **desta** empresa que apontavam para um global clonado passam a apontar para
  o clone (P4); cada troca é auditada. Vínculo que falhar fica no global (que continua valendo) e vai para o log.
- `companies.perfisIniciadosEm` ("pronto") só é gravado ao concluir. O trabalho roda sob uma trava com prazo
  (`companies.perfisIniciandoEm`, 60 s, renovada entre as etapas): se o processo cair no meio (função da Vercel
  expirada), a trava vence e a próxima chamada assume, reaproveitando os clones já criados (índice único
  `{ companyId, origemRoleId }` contra duplicata). Quem perde a corrida espera a conclusão por alguns instantes e,
  sem ela, responde 503 `COMPANY_ROLES_BOOTSTRAP_IN_PROGRESS` ("tente novamente em instantes") — nunca devolve a
  lista como se estivesse pronta. Se criar os clones falhar, a trava é solta e a próxima chamada tenta de novo.
- Slug do clone: o do global; se a empresa já tiver um perfil próprio com esse slug (imutável), o clone ganha
  `-global` (`-global-2`, ...). Vale no nascimento e no global novo sincronizado; uma corrida de chave única no
  global novo não conta como falha da sincronização (só log).
- Gatilhos: criação da empresa (autocadastro com senha, primeiro login com Google e Administração) e, como garantia,
  `GET /api/{slug}/roles`, `GET /api/{slug}/users/options` e a validação dos perfis do vínculo. Na criação o
  nascimento não bloqueia o cadastro (falha só no log); na garantia, falha responde 503
  `COMPANY_ROLES_BOOTSTRAP_FAILED` ("Não foi possível preparar os perfis da empresa") em vez de lista vazia.

### Sincronização e destaque

- `createRole`/`updateRole`/`deleteRole` **globais** chamam `company-role-sync`: clone `sincronizado` recebe nome,
  descrição, cor, permissões (mesmo filtro de módulos), escopos (sempre com `empresa`) e ativo; global novo abaixo do
  teto vira clone nas empresas que já nasceram (fora de `perfisIgnorados`); global excluído **destaca** o clone em vez
  de apagá-lo. A posição não acompanha o global depois do nascimento (a ordem é da empresa).
- A sincronização é do sistema: não depende de quem está logado, nunca falha por permissão e **nunca** vai do clone
  para o global. Audita `Perfil` com `companyId` e `origem: "sincronizacao"` e avisa cada empresa em tempo real. Se
  falhar depois da gravação global, a resposta global traz `sincronizacao: { falhas }` e a tela global mostra um
  aviso (`useRoles`) — o detalhe fica no log.
- A primeira alteração pela empresa **destaca** o clone (`sincronizado: false`, `origemRoleId` como histórico).
  "Restaurar do global" copia o original de novo e volta a sincronizar (409 `ORIGIN_MISSING` sem original). Como o
  PATCH, não acrescenta por tabela o que quem restaura não tem: chave nova do global fora das dele → 403
  `UNGRANTABLE`; restrição de dados dele que o global não tem → 403 `SCOPE_ESCALATION`.

### Lista, formulário e regras

- Lista: o **perfil de referência do dono** no topo (selo "Do dono", só "Visualizar"), depois **só os perfis
  estritamente abaixo dele**, na ordem da empresa; selos "Sincronizado" x "Da empresa"; coluna de membros conta só
  os vínculos **desta** empresa; busca e status na URL. Perfil no mesmo nível ou acima do dono não aparece na lista,
  não abre no detalhe (`GET /api/{slug}/roles/{id}` → 404 `ROLE_NOT_FOUND`) e não entra nas opções de Usuários;
  `total` é o que foi exibido. Arrastar é otimista, com reversão e toast em falha. Estados de carregando, erro
  ("Tentar novamente") e vazio (com "Novo perfil" só para quem edita).
- Formulário: abas Geral, Permissões e Log; "Restringir por empresa" marcado e travado; árvore de permissões sem
  Administração/Integrações e, ao criar/editar, só as chaves que quem edita tem (`companyRoleTree`).
- **Quem edita só os perfis abaixo do seu** perfil mais alto nesta empresa (P2); o próprio nível, os de cima e o
  perfil do dono ficam em leitura (403 `HIERARCHY` / `OWNER_ROLE_READ_ONLY`).
- Só se **acrescenta** o que se tem (403 `UNGRANTABLE`); Administração/Integrações e `*` são recusados pela API
  (400 `FORBIDDEN_PERMISSION_MODULE`); chaves do perfil que quem edita não tem são **mantidas** e a árvore avisa (P3).
- Excluir com membros **desta** empresa → 409 `ROLE_HAS_MEMBERS` (D4); o clone excluído entra em
  `companies.perfisIgnorados` para o global não voltar pela sincronização.
- Tempo real: evento `company-roles-changed` (`{ roleId }`) no canal `private-company-{companyId}-all`; a lista, o
  detalhe e as opções de Usuários refazem.

## Perfis por empresa na Administração

Em Administração › Usuários, cada empresa marcada na aba "Empresas e filiais" tem "Perfis nesta empresa" (vazio =
usa os perfis globais). O payload aceita `empresas[].cargos`; ausente mantém os perfis atuais do vínculo; o próprio
usuário não altera os próprios perfis por empresa. A lista mostra "Empresa: perfis" para os vínculos com perfil
próprio. A lista de perfis oferecida ali continua sendo a **global** (ZC-26: oferecer os perfis da empresa nessa tela
ficou fora da entrega), mas gravar aceita o perfil daquela mesma empresa que já estiver no vínculo.
