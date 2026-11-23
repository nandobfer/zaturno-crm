# Módulo: Cadastros da empresa — Empresa e Usuários (ZC-17)

Dentro do CRM (`/[slug]/...`), a área **Cadastros** do menu tem, além de Produtos, Estoque e Clientes:

- **Empresa** (`/[slug]/empresa`; menu com `company.data.view`, `company.branches.edit` ou `company.branches.import`):
  a própria empresa cuida do cadastro, do tema, das regionais e das filiais.
- **Usuários** (`/[slug]/usuarios`, `company.users.view`): as pessoas vinculadas à empresa, com convite por e-mail.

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
  regional conta: o vínculo é da empresa). Colunas: usuário, **perfis nesta empresa** (sem perfil próprio, os
  globais com "(perfis globais)"), filiais/regionais, status e ações.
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
     senha inicial e confirmação, perfis e filiais. `POST /api/{slug}/users` cria a conta pela porta única
     `createProfileWithAccount`, já vinculada **só a esta empresa** e **sem perfil global** (409 `EMAIL_TAKEN`).

### Editar vínculo e remover vínculo

- `PATCH /api/{slug}/users/{id}`: perfis, regionais e filiais **desta** empresa; os demais vínculos e os perfis
  globais não mudam. Sem alteração, nada é gravado nem auditado.
- `DELETE /api/{slug}/users/{id}` (excluir da lista): remove **só o vínculo** com esta empresa — a conta, os perfis
  globais e as outras empresas continuam. Confirmação diz o que acontece; com perfil global sem restrição de
  empresa, avisa (e o toast repete, `continuaComAcesso: true`) que a pessoa continua acessando a empresa.
- Remoção otimista: a linha sai na hora e volta com toast se o servidor recusar.

### Regras

- Perfis que uma empresa dá: ativos e que restringem `empresa` (`isCompanyAssignableRole`; senão 400
  `INVALID_ROLE`), além da regra de concessão do perfix (`resolveRoles` → 403 `ROLE_ESCALATION`).
  `GET /api/{slug}/users/options` só lista esses (com o bloqueio do perfix), mais regionais e filiais da empresa.
- Filiais/regionais só desta empresa (`validateCompanyLinks` com o `companyId` da rota).
- Ninguém altera nem remove o **próprio** vínculo (409 `SELF_LINK`/`SELF_UNLINK`) e ninguém mexe em quem tem perfil
  acima — globais **mais** os desta empresa (403 `HIERARCHY`). Usuário sem vínculo com a empresa → 404.
- Os perfis escolhidos aqui são **perfis por empresa** e substituem os globais dentro desta empresa (regra em
  `permissions.md`, "Cargos globais e empresas").
- Auditoria `Usuario`, com `companyId`: `CRIAR` (`origem: "empresa"`, `senhaInicial: true`, nunca a senha) e
  `ATUALIZAR` com o vínculo antes/depois (`{ empresa: null }` ao vincular; `depois: { empresa: null }` ao remover).
- Depois de gravar: `forgetCompanyMembersCache()` (seletores de responsável) e o evento de tempo real.
- **Limite de usuários do plano (ZC-23, R1):** cadastrar conta nova e vincular conta existente conferem o limite da
  empresa (`assertUsersFit`: incluídos no plano + vagas adicionais ativas) **antes** de gravar; sem espaço, 409
  `PLAN_LIMIT_REACHED` (o aviso mostra "Contratar vagas" quando dá para comprar) e nada é gravado. Gravado, avisa o
  indicador de usuários do Meu plano (`notifyTotalChanged("usuarios")`). Editar e remover vínculo não conferem.

## Perfis por empresa na Administração

Em Administração › Usuários, cada empresa marcada na aba "Empresas e filiais" tem "Perfis nesta empresa" (vazio =
usa os perfis globais). O payload aceita `empresas[].cargos`; ausente mantém os perfis atuais do vínculo; o próprio
usuário não altera os próprios perfis por empresa. A lista mostra "Empresa: perfis" para os vínculos com perfil
próprio.
