# Módulo: Empresas, filiais e acesso por slug

O CRM é um multiplicador: cada **empresa** é um CRM com identidade visual própria, servido pelo
mesmo app, no mesmo domínio e banco. A empresa é resolvida pelo `slug` da URL.

## Resolução da empresa (`/[slug]/...`)

- `src/app/[slug]/layout.tsx` chama `getCompanyContext(slug)` (`src/lib/auth/server.ts`,
  memoizado por requisição). Resultado `null` → `notFound()`.
- **404 genérica** (`src/app/not-found.tsx`) para: slug inexistente, empresa inativa, usuário sem
  vínculo e slug reservado. Nunca revela se a empresa existe.
- APIs de empresa usam `withCompanyRoute` (`src/lib/auth/company-route.ts`): 401 → 404 → 403; o
  `companyId` vem sempre da empresa resolvida, nunca do corpo.
- Slugs reservados (`src/lib/companies/reserved-slugs.ts`) cobrem todo segmento estático de
  primeiro nível de `src/app` e `src/app/api` — há teste que falha se faltar algum.
- Ao entrar numa empresa, `touchLastCompany` grava data e hora em `company_accesses` (modelo
  `CompanyAccess`, uma linha por usuário + empresa, upsert, sem auditoria por ser preferência de
  navegação; falha só vai ao log e nunca impede o acesso) e atualiza `User.ultimaEmpresaId` e
  `User.ultimoAcesso` (o "Último acesso" da edição de usuário) em **toda** entrada, inclusive na mesma
  empresa.
- Trocar de empresa = navegar para outro slug.

## Entrada pelo `/` e hub de CRMs

- `src/app/page.tsx` (regra em `resolveHomeDestination`, `features/auth/utils/home-destination.ts`):
  - **administrador** — acessa alguma tela da administração (`hasAdminAccess`: o mesmo critério do atalho
    "Administração", qualquer item de `ADMIN_NAV`) — cai **sempre no hub**, com qualquer número de CRMs,
    inclusive um só ou nenhum (#12);
  - demais pessoas: **dois ou mais CRMs** → hub; **um** → direto para a primeira tela permitida dele
    (`companyHomeHref`: o Dashboard se liberado, senão o primeiro item do menu, com as telas que dependem de
    recurso ligado por último; sem nenhuma tela, o mesmo bloqueio de "nenhum"); **nenhum** → "Nenhum CRM
    liberado" / "Você ainda não tem acesso a nenhum CRM. Fale com o administrador do grupo."
    (`NoCompanyAccess`), com o cabeçalho padrão (menu do usuário com Administração para quem acessa alguma
    tela dela, e "Visualizar como") e só o aviso e Sair no corpo. Sem sessão, login.
- Links para um CRM (hub, recentes, seletor de CRM, cadastro da empresa, 404 interna) apontam para a raiz
  `/{slug}`, que redireciona à primeira tela permitida ou, sem nenhuma, mostra o aviso "Acesso negado"
  ali mesmo, sem redirecionar.
- **Menu único** (#12, `GlobalShell` + `buildGlobalNav`): o hub (`/`), o "Meu perfil" e a administração usam a
  mesma casca e o mesmo menu — **Início** (`/`), **Empresas** (ZC-22, antes "Meus CRMs"; um item por CRM acessível,
  com o logo da empresa ou, sem logo, o ícone do cadastro, inclusive no menu recolhido; some sem CRMs; a seção
  mantém o id `crms`, chave da preferência aberta/fechada) e **Administração** (os itens de `ADMIN_NAV`, filtrados pela permissão; some sem
  acesso a nenhuma tela dela). As preferências do menu (seções abertas/fechadas) são as mesmas nas áreas. Muda só
  o nome do menu para leitor de tela ("Menu do início" / "Menu da administração") e, na administração, o caminho
  do topo "Administração". O layout da administração lê os CRMs da pessoa (`listUserCompanies`) no servidor.
- O hub é **um só componente** (`features/companies/components/hub/CompanyHub`), usado no `/` (`mode="home"`) e
  no cadastro de empresas (`mode="admin"`, seção abaixo). Na tela do início, o termo é **"CRM"**:
  - cabeçalho **"Seus CRMs"** / "Cada empresa com a própria identidade. Escolha uma para começar." (sem
    saudação nem indicadores); com `companies.edit`, **"Nova empresa"** à direita (→ `/administracao/empresas/nova`);
  - **Vistos recentemente**: até 3 CRMs já acessados, do mais recente ao mais antigo, em cartões compactos lado
    a lado (1 coluna no celular, 3 a partir do tablet) com selo (logo, ou ícone na cor da marca), nome e último acesso ("hoje, 09:12", "ontem, 17:40", "28 set";
    `utils/company-hub.ts`); some se nunca acessou nenhum e durante a busca;
  - **Todos os CRMs**: um **cartão de marca** por CRM (`CompanyBrandCard`), em ordem alfabética: capa 3:1
    com o enquadramento salvo (sem capa, tom claro chapado: 20% da marca sobre o fundo do cartão), selo sobre a borda, cargo de
    quem vê no canto direito (o cargo ativo mais alto, `senderRoleName`), **selo do plano** em vigor no canto esquerdo
    ("Plano {nome}", ZC-12, com `companies.view` ou `company_plan.view` na empresa — `modules/company-plan.md`), nome, descrição (duas linhas
    reservadas), **alcance** (ícone de carteira ou de local) e "Entrar" com a seta. O cartão inteiro leva ao Dashboard; todos com a mesma altura; a cor
    da empresa (whitelabel, `data-brand`) só na capa, no selo, no cargo e no botão; a capa aproxima no
    hover (sem animação com movimento reduzido); 1/2/3 colunas;
  - **recorte administrativo** (#12): quem tem `companies.view` vê também, no cartão, o identificador (`/slug`),
    "N filiais", "N usuários" e o status (Ativa/Inativa, `StatusPill`) — o hub busca o cadastro
    (`GET /api/companies`) só para essas pessoas e os dados aparecem quando chegam. Com `companies.edit`, o
    cartão ganha **"Editar"** (→ `/administracao/empresas/{id}`); só com `companies.view`, Editar fica oculto.
    Nesse cartão, "Entrar" é um link esticado sobre o cartão inteiro e "Editar" fica por cima (sem link dentro
    de link). Quem não tem `companies.view` vê o hub sem nenhum dado nem botão administrativo;
  - **alcance** (`companyReach`, calculado em `listUserCompanies`): "Minha carteira" (cargo restringe
    carteira); com restrição de filial, pelas filiais **ativas** do vínculo: "Filial Londrina", "3 de 5
    filiais", "Todas as filiais" ou "Nenhuma filial"; sem restrição, "Todas as filiais";
  - **busca** "Buscar CRM" à direita do título (abaixo no celular), pelo nome sem acento, maiúsculas,
    espaços e hífens, na URL (`?busca=`). Durante a busca o título vira "Resultado da busca" e o leitor de
    tela ouve "N CRMs encontrados"; sem resultado, "Nenhum CRM encontrado" / "Confira a grafia ou limpe a
    busca para ver todos os CRMs." com "Limpar busca";
  - **vazio do administrador** (`HubEmptyState`, animado): sem nenhuma empresa cadastrada, "Nenhuma empresa
    cadastrada" com **"Criar a primeira empresa"** (com `companies.edit`; sem ela, a orientação de pedir a quem
    cadastra); com empresas cadastradas mas nenhum CRM ativo acessível, "Nenhum CRM ativo liberado para você"
    com **"Ver empresas"** (→ `/administracao/empresas`); sem `companies.view` (o cadastro não é lido, então não
    se afirma que não há empresas), "Nenhum CRM liberado" / "Você ainda não tem acesso a nenhum CRM. Fale com o
    administrador do grupo.", sem ação.
- **Tempo real** (`useCompanyIdentityRealtime`): mudar capa, logo, cor, nome, descrição, ícone ou fundo do
  menu publica `company-identity-updated` (`{ companyId }`; o plano em vigor, `company-plan-changed`) no canal da empresa e no de cada filial
  (`company-events.ts`); o hub assina o de cada CRM acessível conforme o escopo e recarrega os cartões
  (`router.refresh()`), o seletor de CRM e a lista do cadastro. Empresas inativas ou fora do acesso não têm canal
  liberado; as mudanças do próprio administrador recarregam a lista pela mutação.
- No início, os CRMs vêm com a página (Server Component): não há estado de carregamento no navegador; erro do
  servidor cai na página de erro do app.

## Seletor de CRM na barra superior (`CompanySwitcher`)

- Dentro de um CRM, depois do selo. "Início do hub" (ícone de grade) e os CRMs da pessoa, do último
  acessado ao mais antigo, cada um com o **ícone na cor da empresa** (o logo não entra na lista), o nome e
  a **descrição** abaixo; o atual em destaque (fundo claro da marca e ✓). Busca a partir de 8 CRMs; com um
  CRM só, o nome como texto. Detalhes em `use-para-atualizar-tema-e-componentes-ui.md`, "Moldura".
- Endereço desconhecido numa empresa válida mostra `ShellNotFound` dentro do shell
  (`src/app/[slug]/[...rest]/page.tsx`); slug inválido segue na 404 genérica.

## Identidade visual (aba Tema)

- Vem do cadastro: cor (`Company.cores.primaria`), logo (`Company.logo`), **ícone** (`icone`: prédio —
  padrão —, loja, carro, caminhão, trator, broto, trigo, armazém, fábrica, carrinho; `src/lib/companies/identity.ts`,
  ícones do registro do DS), **descrição** (`descricao`, até 80), **fundo do menu** (`menu`: marca, escuro,
  claro) e **capa** (`capa`: chave S3 + `focoX`/`focoY` em %).
- A cor vira a marca do CRM pelo **whitelabel do Design System** (`src/lib/companies/theme.ts` sobre
  `src/lib/zaturno/whitelabel.ts`, com os utilitários de cor do módulo `/tema` da lib desde a ZC-79): mesmo tom, só a
  luminosidade ajustada para contraste AA. A prévia avisa
  "Ajustada para #XXXXXX no tema claro"; cor inválida usa a paleta da plataforma (o tema da integração Tema;
  os neutros de todos os CRMs também saem dele).
- **Selo** (`CompanySeal`): com logo, o logo em fundo branco (barra superior, cartão do hub, lista de
  empresas e vínculos do usuário); sem logo, o ícone na cor da empresa. O seletor de CRM segue a mesma regra
  (ZC-22, decisão do dono no planejamento: "Sim, também o seletor"; antes o logo não entrava na lista). O logo tem
  prioridade sobre o ícone também no menu (decisão do dono: "Logo, senão ícone"). Na seção Empresas do menu lateral, o logo em miniatura de 20px ou, sem logo, o ícone na cor do texto
  do menu (`SidebarCompanyGlyph`).
- **Ícone** (ZC-22): qualquer ícone do lucide instalado (2.176 no 1.62), gravado pelo nome em kebab-case
  (`building-2`, `tractor`). Os 10 ids anteriores (`predio`, `loja`, `carro`, `caminhao`, `trator`, `broto`,
  `trigo`, `armazem`, `fabrica`, `carrinho`) continuam aceitos como apelidos (`LEGACY_COMPANY_ICONS`), sem
  migração; o padrão segue `predio`. Valor desconhecido é desenhado como prédio (`resolveCompanyIconName`).
  A lista de nomes é gerada em `src/lib/companies/lucide-icon-names.ts` por
  `npx tsx scripts/generate-lucide-icon-names.ts` (rodar de novo ao atualizar o lucide; um teste acusa a lista
  desatualizada). A validação contra a lista (`isCompanyIconId`, `resolveCompanyIconName`) fica em
  `src/lib/companies/icon-catalog.ts`, e os apelidos em `icon-aliases.ts`. O desenho é o `CompanyIconGlyph`
  (`src/components/crm/company-icon-glyph.tsx`): os 10 dos apelidos estáticos; os demais num pedaço carregado sob
  demanda (`next/dynamic` → `company-dynamic-icon.tsx`, com o `DynamicIcon`). Assim a casca (menu e selo, em toda
  tela) não leva a lista dos 2 mil nomes nem o mapa de `import()` do lucide; só o formulário da aba Tema e o
  pedaço sob demanda levam. Um teste confere os imports da casca (`__tests__/components/company-icon-glyph.test.tsx`).
- **Seletor de ícone** (`CompanyIconPicker`, aba Tema): a escolha atual ("Escolhido: Prédio") sempre visível,
  campo "Buscar ícone" e grade virtualizada de 4 linhas (TanStack Virtual; colunas pela largura). A busca
  (fuse.js, sem acento) olha o nome em pt-BR (apelidos e termos do registro do DS), os termos e o nome do lucide;
  os demais ícones têm o nome do lucide legível ("Shopping bag"): cerca de 150 têm nome em pt-BR e o resto fica
  em inglês, limitação aceita pelo dono ao escolher o lucide inteiro (opção "nomes em inglês na busca") no lugar
  do registro do DS. Sem resultado, "Nenhum ícone encontrado.".
  Os 10 de antes vêm primeiro, o resto em ordem alfabética. Setas trocam a escolha dentro do resultado da busca
  (rolando até o ícone); o escolhido fica `aria-checked`. Ao abrir, a grade já rola até o ícone gravado; uma busca
  nova volta ao topo. Há sempre uma parada de Tab montada: o escolhido, se a linha dele está na tela, senão o
  primeiro botão visível. Um apelido gravado marca o ícone dele (`predio` →
  `building-2`); salvar sem mexer mantém o apelido.
- **Fundo do menu** vale para quem usa o tema Claro (`data-menu` no layout da empresa, `.crm-sidebar` em
  `crm.css`; até a ZC-79, o tema "Padrão"): Marca (tom escuro da cor), Escuro (neutro escuro) ou Claro (neutro
  claro, item ativo em tom claro da marca com texto na cor dela). A barra superior é sempre neutra. A prévia da
  moldura (`CompanyFramePreview`) mostra os dois temas, Claro (com o fundo escolhido) e Escuro.
- Logo: PNG/JPG/SVG/WEBP até 1 MB, `companies/{companyId}/logo-{timestamp}.{ext}`. Capa: JPG/PNG/WebP até
  2 MB, `companies/{companyId}/capa-{timestamp}.{ext}`; ambos por URL assinada.
- Neutros, cores de feedback e cores de dado (etapas do funil, SLA, janela de 24h, WhatsApp) não mudam por
  empresa.

## Cadastro da própria empresa (`/[slug]/empresa`, ZC-17)

A própria empresa tem as **mesmas abas** da Administração — Dados gerais, Tema, Regionais e Filiais
(`CompanySectionTabs`, aba em `?aba=`) —, com a empresa sempre a do slug e as rotas em `/api/{slug}/company/**`
(`withCompanyRoute`). "Empresa ativa" e a troca manual de plano ficam só na Administração. Os painéis e hooks
(`BranchesPanel`, `RegionsPanel`, `BranchImportControls`, `CompanyThemeForm`, logo e capa) recebem um
`CompanyApiTarget` (`adminCompanyTarget(id)` → `/companies/{id}`; `ownCompanyTarget(slug)` → `/{slug}/company`) em vez
de montar o endereço. Regras, rotas e permissões em `company-users.md`.

Guia de primeiros passos de fábrica nesta tela (ZC-24, `modules/guides.md`): elementos `empresa.abas` e
`empresa.aba.{dados,tema,regionais,filiais}` (marcados pela definição de cada aba em `CompanySectionTabs`); o último
passo realça Produtos e Configurações no menu e leva a Produtos, Configurações › WhatsApp e Configurações › Agente.

## Cadastro de empresas (global, `/administracao/empresas`)

Serviço `src/features/companies/services/company-service.ts`; schemas compartilhados em
`src/features/companies/schemas.ts`.

| Campo | Regra |
|---|---|
| `nome` | 2–120 caracteres |
| `slug` | 3–40, `a-z0-9-`, sem hífen nas pontas, único, não reservado; troca auditada e avisada na tela |
| `ativa` | Inativa → 404 genérica para todos |
| `corPrimaria`/`corSecundaria` | `#RRGGBB` |
| `descricao` | Até 80 caracteres (opcional) |
| `icone` | Nome de ícone do lucide ou um dos 10 apelidos antigos (`isCompanyIconId`, no Zod e no Mongoose; inválido → 400 "Ícone inválido"); padrão `predio` |
| `menu` | `marca` (padrão), `escuro` ou `claro` |

Toda criação/alteração grava auditoria (`Empresa`, `CRIAR`/`ATUALIZAR`, só campos alterados).

**Abas** (`CompanyDetailPage`, `?aba=`): **Dados gerais** (nome, identificador e ativa;
`companyDataSchema`; nome e identificador vêm de `CompanyDataFields`, os mesmos campos da aba Empresa do autocadastro
e de "Crie sua empresa"), **Tema** (`companyThemeSchema`),
**Regionais** e **Filiais** (com a importação por planilha). Empresa nova só tem Dados gerais até ser salva; as
abas ficam montadas, então trocar de aba não perde o que foi digitado.
**Plano (ZC-12)**: na aba Dados gerais de uma empresa salva, o card **Plano** mostra o plano em vigor e desde quando;
com `companies.plan` escolhe "Plano padrão" ou um plano ativo + Cobrança Mensal/Anual, com confirmação (o ciclo
recomeça) e auditoria `PlanoEmpresa`. Empresa nova nasce seguindo o plano padrão (`createCompany`). Regras em
`modules/company-plan.md`.
Na Tema, quem pode editar o cadastro (`companies.edit`, sem permissão nova):
- cor da marca (seletor + hexadecimal), fundo do menu (Marca/Escuro/Claro), descrição (contador 0/80) e
  ícone (sempre escolhível: aparece no menu lateral e no seletor de CRM; no selo da barra e no cartão do
  hub, vale o logo) salvam juntos em `PATCH /api/companies/{id}`;
- logo (`POST /api/companies/{id}/logo`; com logo, a imagem aparece no campo com "Trocar", no mesmo
  estilo da capa) e capa salvam na hora. **Capa** (`CompanyCoverField`):
  `POST /api/companies/{id}/cover` (multipart `file` + `focoX`/`focoY`), `PATCH` (reenquadrar) e
  `DELETE`. No navegador, antes de enviar: formato/tamanho ("Envie uma imagem JPG, PNG ou WebP de até
  2 MB") e mínimo 1200 × 400 ("A capa precisa ter pelo menos 1200 × 400 px"); fora de 3:1 (2% de folga),
  abre **"Ajustar enquadramento"** (arrastar ou setas na moldura 3:1; o ponto vira `object-position`).
  Com capa: "Ajustar enquadramento", "Trocar" e "Remover" (confirmação "Remover a capa?" / "O cartão
  passa a usar a cor da marca.");
- **prévia ao vivo**: o cartão do hub (cargo de quem edita e alcance de exemplo) e a moldura nos três
  temas.
Cor, logo, nome, descrição, ícone, fundo do menu e capa são auditados e avisam o hub em tempo real.

**Empresa criada pela própria pessoa** (ZC-11, `users-access.md`): o autocadastro (`/sign-up`) e o "Crie sua
empresa" do primeiro login com Google criam a empresa **ativa**, sem filiais e com a identidade padrão
(`ownCompanySchema` = `companyDataSchema` sem `ativa`), pela mesma `createCompany` (slug livre e auditoria), sem
`companies.edit`, e vinculam só quem a criou. Se a conta ou o vínculo falham depois, `removeCompanyAfterFailedSetup`
apaga a empresa (auditoria `EXCLUIR` com o motivo).

Não existe "empresa de entrada" nem "filial de entrada" (#12): o formulário não tem esses campos, o schema os
descarta e a migração `remove-company-entry` apaga `entrada`/`filialEntradaId` e o índice `entrada_1` das empresas
já gravadas. O WhatsApp entrega a mensagem a toda empresa que cadastrou o número, e o contato não identificado
nasce **sem filial** (`modules/conversations.md`).

**Lista = o hub** (#12): `/administracao/empresas` renderiza o mesmo `CompanyHub` do início em `mode="admin"`
(sem tabela). Título "Empresas" / "Cada empresa é um CRM com identidade visual própria, acessado pelo seu
identificador na URL" e **"Nova empresa"** no topo (com `companies.edit`).
- Lista **todas as empresas** do cadastro (`GET /api/companies`, `useCompanies`), inclusive inativas e sem vínculo
  com quem vê, cruzadas com os CRMs acessíveis do usuário atual (`buildHubEntries`): a identidade vem do
  cadastro; cargo, alcance e último acesso, do acesso da pessoa. "Vistos recentemente" aparece fora da busca e
  dos filtros, como no início.
- Cada cartão traz o recorte administrativo (identificador, filiais, usuários e status) e, com `companies.edit`,
  "Editar". Nada da antiga tabela se perdeu: Empresa → nome e selo; Endereço → `/slug`; Filiais, Usuários e
  Status → linha do cadastro no cartão; Ações → Editar (oculto só com `companies.view`).
- **Sem CRM para abrir** (empresa inativa, ou ativa fora do acesso de quem vê): "Entrar" desabilitado, com o
  motivo "Empresa inativa" ou "Sem acesso" abaixo (`aria-describedby`); sem cargo nem alcance. "Editar" continua.
- Filtros (`CompanyFilters` sobre o `ListFilters`, estado na URL `?busca=&status=&plano=`): busca "Nome ou
  identificador" (Fuse, sem acento, também pelo `/slug`), Status (ativa/inativa) e Plano (os planos em vigor nas
  empresas listadas, ZC-12). Título "Todas as empresas", ou
  "Resultado da busca" com o anúncio "N empresas encontradas"; sem resultado, "Nenhuma empresa encontrada" /
  "Ajuste ou limpe os filtros." com "Limpar filtros".
- Carregando: grade de esqueletos de cartão (`CompanyHubSkeleton`); erro: `ErrorState` com "Tentar novamente";
  cadastro vazio: "Nenhuma empresa cadastrada" com "Criar a primeira empresa".
- Tempo real de identidade vale também aqui (recarrega a lista do cadastro).

## Filiais

- `Branch` com `companyId`; `codigo` normalizado para maiúsculas e único por empresa (409);
  `uf` validada; `regionalId` opcional; `ativa`.
- `regionalId` precisa ser regional **ativa da mesma empresa** (400 `INVALID_REGION`); a
  validação só roda quando a regional muda, então filial de regional já desativada segue editável.
- DTO devolve `regionalId` e `regional` (nome, para exibição) — também em `GET /api/{slug}/branches`.
- Painel de filiais na página da empresa (`BranchesPanel` + `BranchFormDialog`, com coluna e
  seletor de regional: ativas + a atual, mesmo inativa).
- **Endereço e coordenadas** (opcionais): `endereco` (até 300) e `latitude`/`longitude`, sempre
  juntas (`Informe latitude e longitude juntas`). No formulário, o campo "Coordenadas"
  (`CoordinatesInput`) aceita "lat, lng" ou um link do Google Maps colado (`parseCoordinates`,
  `src/lib/geo/maps-link.ts`; links encurtados não servem). O schema não tem `.default()`: no
  PATCH parcial um campo ausente não apaga o gravado. Entram no DTO, na auditoria e em
  `GET /api/{slug}/branches`, e alimentam o atalho "Enviar localização" do atendimento (filiais
  com coordenadas no escopo do usuário).

## Importação de filiais e regionais por planilha

Regionais e filiais são do cadastro do CRM (não vêm de fonte de dados, `modules/data-sources.md`);
a planilha é o jeito de carregar muitas de uma vez. Serviço `branch-import.ts`
(`planBranchImport` → `applyBranchImport`), no padrão da importação de planilha
(`ImportMenu` + prévia), pelos mesmos serviços da tela (mesmas validações e auditoria por filial).

- **Tela**: botão **Importar ▾** no painel de filiais (Administração › Empresas), com "Filiais e
  regionais" e "Baixar modelo de filiais" (`BranchImportControls`). Permissão própria
  **`branches.import`** (403 mesmo com `branches.edit`).
- **Rotas** (globais): `GET /api/companies/{id}/branches/import/template`,
  `POST .../import/validate` (prévia) e `POST .../import` (revalida, grava só as novas e as que
  mudam, devolve criadas/atualizadas/recusadas e audita os totais em `ImportacaoFiliais`/`IMPORTAR`,
  com regionais criadas/renomeadas). Empresa inexistente → 404.
- **Colunas**: Código · Nome · Cidade · UF · Regional (código; regional inativa → erro) · Nome da
  regional · Endereço · Coordenadas ("lat, lng" ou link do Google Maps, lidos por `parseCoordinates`
  como no formulário; link encurtado ou valor inválido → erro).
- **Nome da regional** (opcional): regional que não existe é criada com ele (sem nome, "Regional
  {código}"); regional que existe com outro nome é **renomeada** (`updateRegion`, auditada) uma vez,
  pela primeira linha válida que a traz. Mesmo código com nomes diferentes na planilha, ou nome que
  já é de outra regional (nome é único na empresa) → erro.
- **Prévia comparada com o cadastro** (como a da tabela de preços): numa filial que já existe, cada
  campo que muda mostra o valor atual riscado embaixo (`dados.antes`); a linha que não muda nada é
  **"Sem alteração"** (`sem_alteracao`, contador próprio, não é reenviada nem gravada). Avisos em
  amarelo (`aviso`) nas linhas válidas: UF muda (muda o preço dos produtos vendidos pela filial e as
  UFs das campanhas), regional muda (muda o acesso de quem está vinculado pela regional), regional criada ou renomeada e
  filial inativa atualizada. O status `sem_alteracao` é opcional no contrato genérico
  (`spreadsheet-import/types.ts`): as outras importações não o usam.
- **Reimportar** atualiza pelo código e **não mexe na situação** (filial inativada continua
  inativa; nova entra ativa). Regional, endereço ou coordenadas vazios não mexem no que já
  existe.
- Uma linha recusada ao gravar (ex.: regional inativada entre a prévia e a confirmação) entra nas
  recusadas e não interrompe as demais. A regional que essa linha criou ou renomeou antes de gravar
  a filial fica gravada (com a própria auditoria).

## Regionais

Agrupam filiais da empresa. Não são um nível acima da empresa nem um escopo novo: servem para
organizar filiais e para **vincular usuários a todas as filiais de uma regional**
(`modules/users-access.md`).

- Coleção `regions` (`src/lib/db/models/Region.ts`): `companyId`, `codigo` (maiúsculo, único na
  empresa), `nome` (único na empresa), `ativa`. Serviço `region-service.ts`; duplicado → 409
  (`REGION_CODE_TAKEN`/`REGION_NAME_TAKEN`); auditoria `Regional` (`CRIAR`/`ATUALIZAR`).
- **Sem exclusão**: desativar. Regional inativa sai dos seletores e deixa de dar acesso a quem
  está vinculado por ela.
- Rotas globais: `GET/POST /api/companies/{id}/regions`, `PATCH /api/companies/{id}/regions/{regionId}`;
  a lista traz `filiaisCount`. Empresa inexistente → 404.
- Tela: `RegionsPanel` + `RegionFormDialog` na página da empresa, acima das filiais.
- Dashboard (aba Resultados da Diretoria) agrupa o convertido pelo nome da regional da filial.

## Permissões

`companies.view`, `companies.edit`, `branches.edit` (filiais **e regionais**), `branches.import`
(planilha de filiais e regionais) — ver matriz em `modules/permissions.md`. No hub (início e cadastro, #12), os
dados administrativos dos cartões exigem `companies.view`; "Nova empresa" e "Editar", `companies.edit`. A rota
`/administracao/empresas` continua exigindo `companies.view`. A lista de regionais também abre com `users.view` (vínculo de usuários).

---

**Última atualização**: 2026-11-21

## Abas com caminho próprio (ZC-27)

O cadastro da empresa tem as abas **Dados gerais, Tema, Regionais e Filiais** no caminho, tanto na empresa (`/{empresa}/empresa/<aba>`) quanto na administração (`/administracao/empresas/{id}/<aba>`, ZC-27); a empresa nova só tem Dados gerais, sem abas, e a base redireciona para a primeira aba visível. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
