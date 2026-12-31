# Módulo: Usuários e acesso às empresas

## Onde fica cada dado

| Dado | Onde | Observação |
|---|---|---|
| Autenticação | **Auth.js v5** (sessão JWT, sem adapter) | Conta = perfil `users`: `authId = String(_id)`, senha em `users.senhaHash` (bcryptjs, `select: false`). Ver "Autenticação" abaixo e `docs/todo-auth.md` |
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

### Perfis por empresa (ZC-17)

- Cada vínculo pode ter `cargos` (perfis NESTA empresa; gravado só quando há perfil). Dentro da empresa eles
  substituem os perfis globais; vínculo sem perfil usa os globais. Regra completa em `permissions.md`, "Cargos
  globais e empresas"; telas em `company-users.md`.
- `GET /api/users/me?slug={slug}` devolve `cargos`, `permissoes` e `escoposRestritos` válidos nessa empresa (sem o
  parâmetro, os globais); `empresas`, `realIsAdministrator` e a simulação continuam globais. O hub calcula o alcance
  de cada empresa com os escopos dos perfis dela.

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

1. `getSessionAuthId()` (`src/lib/auth/session.ts`) → `session.user.id` do Auth.js (= `users.authId`)
   ou `null` sem sessão.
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

No navegador, `src/features/auth/session-client.ts` expõe `useSessionStatus()` (`useSession().status`
do Auth.js; o `AuthSessionProvider` do layout raiz recebe a sessão do servidor) e `signOut()` (encerra
a sessão do Auth.js e recarrega em `/sign-in`), usados pelo menu do usuário ("Sair") e pelas telas de
bloqueio.

## Autenticação (Auth.js v5)

Arquivos: `src/auth.ts` (NextAuth com configuração montada por requisição), `src/features/auth/server/auth-config.ts`
(providers e callbacks), `src/app/api/auth/[...nextauth]/route.ts`, `src/middleware.ts`.

- **Entrada** (`/sign-in`, `SignInForm`), no layout da referência da ZC-3 (moldura sempre escura,
  `AuthLayout`): título **"Acesse seu CRM"** ("CRM" no destaque), subtítulo **"Gerencie seus leads, vendas e
  oportunidades em um só lugar."**, campo **"E-mail"** (ícone de pessoa; só e-mail, sem nome de usuário),
  **"Senha"** (cadeado e olho "Mostrar senha"/"Ocultar senha"), na mesma linha **"Lembrar meu acesso"** e o link
  **"Esqueci minha senha"** (`/forgot-password`), e o botão **"Entrar →"** neon de largura total; abaixo, quando
  habilitados, o divisor "ou", "Entrar com Google" e "Ainda não tem conta? Criar conta" (desligados, nem o
  divisor aparece). Rótulos acessíveis em todos os campos, foco na ordem da tela. `useSignIn` chama o `signIn` do cliente do Auth.js (`next-auth/react`, como no
  dndicas: `redirect: false`, mensagem pelo `code` do erro em `credentialsResultMessage`); depois de
  entrar, recarrega no destino (`callbackUrl` só relativo — `safeCallbackUrl`; sem destino, ou com a raiz `/`, que é
  a página pública de apresentação, vai ao **início do app `/inicio`** — `APP_HOME_PATH`, `src/lib/auth/paths.ts` —,
  que leva ao CRM ou ao hub de empresas).
  - Campos vazios → **"Informe o e-mail e a senha."** (sem chamar o servidor).
  - E-mail desconhecido, senha errada ou perfil sem senha (criado pelo Google) → **"E-mail ou senha
    inválidos."**, com os campos mantidos.
  - Perfil desativado → **"Usuário sem acesso. Fale com o administrador."** — só depois de a senha
    conferir (a tela nunca revela se o e-mail existe). Nem pelo tempo: e-mail desconhecido ou perfil sem
    senha também passam por um `compare` do bcrypt contra um hash descartável (`rejectWithEqualTiming`).
  - O login atualiza `users.ultimoAcesso`.
  - **Métodos de entrada (ZC-71)**: a integração **Autenticação** liga/desliga "E-mail e senha" e "Google"; o
    formulário de e-mail e senha some quando desligado (`passwordEnabled`), mas nunca fica sem nenhum método
    (`effectiveSignInMethods`).
  - **"Entrar com Google"** aparece só com a integração **Autenticação** configurada (Client ID +
    secret) e o Google ligado; o Google sempre pede a conta (`prompt: select_account`); **"Criar conta"** aparece só com o cadastro aberto (perfil padrão válido **e** termos publicados).
  - Erros do Google voltam em `?error=`: `UserInactive` (desativado), `SignupUnavailable` (sem perfil
    padrão), `GoogleSignInFailed` (falha; o log leva só metadados) — mensagens em `sign-in-errors.ts`.
  - **"Lembrar meu acesso"** (`useRememberedEmail`, localStorage `zaturno:lembrar-acesso`): marcado numa entrada
    que deu certo, guarda **só o e-mail** neste navegador — na próxima visita o campo vem preenchido e a opção
    marcada; desmarcado numa entrada que deu certo, apaga o guardado. Entrada que falha não mexe no guardado
    (e-mail guardado que não existe mais mostra o erro genérico de sempre). A senha nunca é guardada e a duração
    da sessão não muda.
- **"Esqueci minha senha" (ZC-78)**: o fluxo inteiro e a configuração vêm do módulo Autenticação da biblioteca
  (`@nandobfer/integracoes/auth`, aba **Esqueci minha senha** da integração; ver `integrations.md`). O CRM só injeta a
  conta (`src/features/auth/services/password-reset-module.ts`) e monta as telas com as peças do DS
  (`PasswordResetScreens.tsx` + `password-reset-slots.tsx`).
  - **Disponível** só com a recuperação ligada, "E-mail e senha" efetivamente ligado, o SMTP com host
    (`getPasswordResetSettings`, lido a cada requisição) e a URL pública do CRM: em produção, `NEXT_PUBLIC_APP_URL` é
    **obrigatória** (ou o domínio de produção da Vercel). Sem ela, o módulo nem recebe a conta
    (`passwordResetModuleOptions` devolve `null`, com aviso no log), as rotas do fluxo não existem e nenhum link sai
    para `localhost`; só em desenvolvimento o link cai em `http://localhost:3000`. Falha ao ler a configuração também
    vira indisponível. Indisponível: o link some da entrada
    (`passwordResetEnabled` do `SignInForm`) e as duas páginas mostram só "A recuperação de senha não está
    disponível. Peça a um administrador para redefinir a sua senha." com "Voltar para a entrada".
  - **`/forgot-password`** (pública, abre com ou sem sessão): título e instrução da integração, campo E-mail e
    "Enviar link". Depois do pedido, sempre a mesma mensagem (cadastrado, desconhecido, inativo ou acima do limite).
  - **E-mail**: assunto e corpo da integração, remetente do SMTP, link para `NEXT_PUBLIC_APP_URL/reset-password?token=…`
    (nunca o `Host` da requisição), válido pela validade configurada (padrão 60 min) e de uso único; um pedido novo
    invalida o anterior. Limites padrão: 3 pedidos por e-mail e 20 por IP a cada hora.
  - **`/reset-password`** (pública, `noindex`, `no-referrer`): confere o link ("Conferindo o link…"); inválido,
    expirado ou usado mostra a mensagem da integração com "Pedir um novo link"; válido, "Nova senha" e "Confirme a nova
    senha" (mínimo de 8, as duas iguais) e "Redefinir senha"; no fim, a mensagem de sucesso com "Ir para a entrada".
  - **Conta**: a senha vai em bcrypt para `users.senhaHash`; perfil só do Google (sem senha) também recebe o link e
    passa a entrar por senha; conta desativada não recebe link e o link dela deixa de valer. Com "Encerrar as sessões
    abertas" (padrão ligado) a `sessionVersion` sobe e as sessões abertas caem.
  - **Auditoria** (`Usuario`): `SOLICITAR_REDEFINICAO_SENHA` (`depois: { validadeMin }`) e `REDEFINIR_SENHA`
    (`antes: { senhaDefinida }`, `depois: { senhaDefinida: true, sessoesEncerradas }`), sem token, hash, senha ou
    e-mail. Os pedidos ficam em `auth_password_resets` (só hashes, apagados em 2 dias).
- **Convite por e-mail (ZC-82)**: o envio, o token, a página e a auditoria são do módulo Autenticação (lib `v0.22.0`,
  aba **Convite por e-mail**; ver `integrations.md`); o CRM injeta a conta e decide quando convidar
  (`src/features/auth/services/account-emails-module.ts` e `account-invites.ts`).
  - **Quando sai**: no cadastro pela administração com o acesso "Enviar convite por e-mail" (Administração › Usuários,
    Usuários da empresa e o cadastro em lote) e no "Reenviar convite" das listas. A conta nasce **sem senha**.
  - **Disponível** só com o convite ligado na integração, "E-mail e senha" ligado, o SMTP com host e o endereço
    público do CRM (`NEXT_PUBLIC_APP_URL`, a mesma regra da recuperação). Indisponível: a opção fica desabilitada nos
    formulários com o motivo e a API recusa com 409 `INVITE_UNAVAILABLE` antes de criar a conta.
  - **E-mail**: assunto e corpo da integração com o nome de quem convidou, a marca ("Zaturno CRM", primária do Tema e
    logo PNG para fundo claro) e o link `NEXT_PUBLIC_APP_URL/accept-invite?token=…`, válido pela validade configurada e
    de uso único; reenviar invalida o anterior. Falha no envio não desfaz o cadastro (a tela avisa e oferece reenviar).
  - **`/accept-invite`** (pública, `noindex`, `no-referrer`; slug reservado): confere o link
    (`/api/integrations/auth/invite/verify`) e pede "Senha" e "Confirme a senha" (mínimo de 8), gravadas em bcrypt
    no `senhaHash` (`/api/integrations/auth/invite/accept`); no fim, "Ir para a entrada". Link inválido, vencido ou
    usado mostra a mensagem da integração; convite indisponível mostra só "O convite por e-mail não está disponível.
    Peça a quem administra o acesso um novo convite ou uma senha inicial." com a volta para a entrada.
  - Enquanto a senha não é definida (sem `senhaHash` e sem `googleSub`), as listas mostram "Aguardando definir senha".
    Entrar pelo Google com o mesmo e-mail também resolve (a conta passa a ter `googleSub`).
  - **Auditoria** (`Usuario`, pelo módulo): `ENVIAR_CONVITE` e `ACEITAR_CONVITE`, sem token nem senha; os convites ficam
    em `auth_invites` (só o hash do token, com TTL).
  - Sem ferramenta MCP: convite cria acesso (regra do `AGENTS.md`).
- **Confirmação de cadastro (ZC-82)**: e-mail do módulo Autenticação (aba **Confirmação de cadastro**: liga/desliga,
  assunto e corpo; marca e remetente como no convite) avisando que a conta foi criada, com o link para
  `NEXT_PUBLIC_APP_URL/sign-in`. Nunca leva senha.
  - **Quando sai**: a cada conta nova do autocadastro (`/sign-up`, com ou sem empresa), do primeiro login com Google
    que **cria** a conta e das contas criadas pela administração **com senha** (senha inicial no individual e na
    empresa, ativo; senha temporária no lote). Não sai no convite (o convite é o e-mail dessa conta), no login Google
    de conta que já existia nem quando o cadastro falha.
  - **Em segundo plano** (`notifyAccountCreated`, `src/features/auth/services/account-invites.ts`): disparada depois da
    conta e da auditoria, sem esperar o SMTP (no lote com senha temporária, todas depois de criar as contas, 3 envios
    por vez, `notifyAccountsCreatedInBackground`, como os convites do lote); falha ou confirmação desligada/indisponível (SMTP sem host, sem
    endereço público) só vai para o log, o cadastro nunca falha por ela. Auditoria `ENVIAR_CONFIRMACAO_CADASTRO`
    pelo módulo, com quem criou quando foi a administração.
- **Autocadastro com a empresa** (`/sign-up`, `SignUpForm`, `POST /api/auth/register` público, ZC-11), na mesma
  moldura, com o título **"Crie sua conta"** e o subtítulo da entrada. Abas do DS (sempre montadas: trocar de aba
  não perde o que foi digitado; ponto vermelho na aba com erro):
  - **Empresa**: "Nome da empresa" e "Identificador na URL" (prefixo `/`, ajuda "Endereço do seu CRM: letras
    minúsculas, números e hífen."), os mesmos campos do cadastro da administração (`CompanyDataFields`), sem
    "Empresa ativa" (nasce ativa). O identificador é sugerido pelo nome (`suggestCompanySlug`: minúsculas, sem
    acento, hífen, até 40; curto ou reservado → vazio) até a pessoa editá-lo à mão.
  - **Usuário**: Nome, E-mail, Senha e Confirmar senha (mín. 8; "As senhas não conferem.") e a caixa obrigatória
    **"Li e aceito os termos de uso e a política de privacidade."** (links para `/termos` e `/privacidade` em nova
    aba; sem marcar: "Aceite os termos de uso e a política de privacidade para criar a conta.").
  - Um único **"Criar conta"** fora das abas valida as duas (`signUpWithCompanySchema`: `empresa { nome, slug }` +
    os campos da conta) e abre a aba com erro (Empresa primeiro). Do servidor: `EMAIL_TAKEN` → erro no E-mail e aba
    Usuário; `SLUG_TAKEN` → erro no identificador e aba Empresa; o resto aparece acima do botão.
  - Servidor (`registerAccountWithCompany`): perfil padrão e termos vigentes (outra versão → 409
    `LEGAL_VERSION_OUTDATED`; 503 `SIGNUP_UNAVAILABLE`); e-mail livre (409 "Já existe uma conta com este e-mail.")
    e slug livre (409 `SLUG_TAKEN`) conferidos **antes** de gravar; cria a empresa (ativa, sem filiais, auditoria
    `Empresa`/`CRIAR` já com o autor — os ids da conta são gerados antes; `companies.criadaPor` = a conta nova, que
    sempre gerencia o plano da empresa, D24 da ZC-23) e a conta com o **perfil padrão**, o
    **aceite gravado** (`users.aceiteTermos { versao, aceitoEm }`) e `extra.empresas` = **só** a empresa criada
    (`filiais: []`, `regionais: []`). Falha na conta depois da empresa (inclusive a corrida do índice do e-mail) →
    a empresa é removida (`removeCompanyAfterFailedSetup`, auditoria `EXCLUIR` com o motivo): nunca sobra empresa
    nem conta órfã. Sem transação no Mongo: a garantia é a compensação. 201 `{ id, email, companyId, slug }` e já
    entra em `/inicio`, que leva ao CRM criado. Celular fica para o "Meu perfil". Auditoria `CRIAR` do usuário
    com `origem: autocadastro`, `empresas` e o `aceiteTermos`, nunca a senha.
- **Sair encerra todas as sessões (ZC-71)**: a sessão leva a `sessionVersion` do perfil; sair a incrementa (só se a
  versão do token ainda vale) e as sessões antigas deixam de valer na próxima requisição. Cada login leva também uma
  identidade própria (`sid` no JWT, `session.user.loginId`), que distingue dois navegadores da mesma conta.
- **Primeiro login com Google** (`findOrCreateGoogleAccount`): só com `email_verified` do Google
  (senão `GoogleSignInFailed`, sem procurar nem criar conta); e-mail já cadastrado e ativo entra na
  conta existente; desativado não entra; e-mail novo cria a conta **sem senha** com o perfil padrão, sem empresa e
  com a marca **`users.empresaPendente: true`** (auditoria `origem: google`, `empresaPendente`). Sem termos publicados,
  não cria (`SignupUnavailable`). Depois de entrar, essa conta passa pelo aceite dos termos e depois por
  **"Crie sua empresa"** (ver "Empresa pendente do Google").
- **Perfil padrão** (integração **Perfix** › Geral › "Cadastro de novos usuários", `AuthSettings`; saiu da Autenticação na ZC-71): perfil ativo que não
  seja o Administrador, não tenha `*` e **restrinja o escopo `empresa`** (ZC-11, decisão do dono; mesma regra de
  `resolveCompanyAccess`): quem se cadastra sozinho só alcança as empresas vinculadas — a própria. Perfil sem a
  restrição não aparece nas opções, salvar responde 400 `INVALID_ROLE` e, se já estava salvo, o cadastro fecha (503).
  Sem perfil = cadastro fechado. **Sem termos de uso publicados na integração "Termos e privacidade" o cadastro
  também fica fechado** (falha fechado, ZC-9; o card avisa).
- **Sessão**: JWT; duração e renovação da integração (padrão 7300 dias / 30 dias). O JWT leva só o
  `authId`; perfil ativo, cargos e empresas são lidos a cada requisição — desativar bloqueia na hora
  (as sessões abertas não são encerradas; ver `docs/todo-auth.md`).
- **Middleware**: sem sessão, página → `/sign-in?callbackUrl=…` (o início do app, `/inicio`, vai sem destino) e
  `/api/**` → 401 JSON; com sessão, `/sign-in` e `/sign-up` vão para o `callbackUrl` seguro, se houver (ex.:
  `/assinar`, ZC-23), ou para `/inicio`. "Criar conta" (entrada) e "Entrar" (cadastro) levam o mesmo destino, e o
  cadastro segue para ele depois de entrar (`src/lib/auth/callback-url.ts`, módulo puro). Públicas (`PUBLIC_ROUTE_PATTERNS`):
  a raiz `/` (página de apresentação, padrão exato — não abre outras rotas por prefixo), `/termos`, `/privacidade`,
  `/exclusao-de-dados` (ZC-80),
  `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password` e as três rotas do "Esqueci minha senha"
  (`/api/integrations/auth/password-reset/{request,verify,confirm}`, ZC-78), `/accept-invite` e as duas rotas do convite
  (`/api/integrations/auth/invite/{verify,accept}`, ZC-82; o resto da integração exige sessão), `/api/auth/*`, `/api/platform-theme/*` (logos e favicon do Tema), `/api/entrada/*`,
  `/api/routines/*`, `/api/webhooks/payments/abacatepay` (ZC-23), `/api/openapi.json`, `/api/docs`. O manifest, o
  service worker e a página offline do app instalável (`/manifest.webmanifest`, `/sw.js`, `/offline.html`, ZC-49) abrem
  sem sessão por ficarem fora do `matcher` (extensão), sem padrão público novo. O middleware só
  confere o JWT (`getToken`) e não importa banco nem `src/auth.ts`.
- **Ambiente**: `AUTH_SECRET` (obrigatório) e `AUTH_TRUST_HOST=true` atrás de proxy/Docker. `AUTH_URL` fica
  **vazia**: preenchida, ela fixa todo redirecionamento (pós-login, "Sair", callback do Google) num único
  endereço, e quem testa a prévia por `ip:porta` seria levado ao domínio publicado. Só preencha quando o
  endereço público não chegar na requisição de jeito nenhum. Vazia, a mesma `.env` atende prévia em HTTP e
  produção em HTTPS (cookies `Secure` só em HTTPS, o que o `MissingCSRF` da prévia em HTTP exigia).
- **Origem pública das URLs do Auth.js** (`src/auth.ts` + `src/lib/http/public-origin.ts`): no container o
  Next escuta em `0.0.0.0:PORT` e entrega `req.url` com esse bind (`https://0.0.0.0:4012/...`); sem
  `AUTH_URL`, o Auth.js montaria com ele o `redirect_uri` do Google (400 `invalid_request`) e o destino do
  "Sair". Por isso `GET`/`POST` de `/api/auth/*` recebem a requisição reescrita na origem pública:
  `X-Forwarded-Host` (o Next o preenche com o `Host`) ou `Host`, com `X-Forwarded-Proto` (`http`/`https`;
  senão, o da requisição). Host de bind (`0.0.0.0`, `[::]`) ou header malformado é descartado e vale
  `NEXT_PUBLIC_APP_URL`; `localhost` vale (dev local). O mesmo helper monta o redirecionamento de fábrica
  de `/api/platform-theme/assets/*` e a origem do endereço do webhook da Meta. No Google Cloud, cadastre
  `https://<host público>/api/auth/callback/google` de **cada** ambiente usado (dev, prévia, produção).

## Aceite dos termos (ZC-9)

Termos de uso e política de privacidade versionados, publicados na integração **"Termos e privacidade"**
(`integrations.md`). Cópia das regras do Ciliar, com a decisão do dono: **o aceite fica no cadastro e no login, nunca
ao abrir a página de apresentação.**

- **Versão vigente**: a maior de `legal_versions` (`currentLegalVersion`, `src/lib/auth/terms.ts`, lida no máximo uma vez
  a cada 10 s por processo; publicar neste processo esquece a guardada). `fresh` (banco) só ao gravar: criar conta e
  aceitar. A exibição — `isSignupAvailable`, que a página pública `/` e as telas de entrada consultam — usa a guardada. Sem versão,
  ninguém é barrado.
- **Aceite**: `users.aceiteTermos { versao, aceitoEm }`, do usuário **real** (a simulação não muda; `AuthUserRow.aceiteTermosVersao`).
  No cadastro com senha, a própria caixa do formulário grava o aceite, no mesmo insert do perfil
  (`createProfileWithAccount` com `aceiteTermos`): nunca fica conta criada sem ele. Conta nova pelo Google, ou nova versão publicada
  (inclusive para quem publicou), passa pela tela de aceite.
- **Telas**: `/inicio` e os layouts de `/[slug]` (depois da 404 genérica), `/administracao`, `/perfil` e `/aprender`
  mostram `TermsAcceptanceScreen` no lugar do conteúdo: moldura da entrada, "Termos de uso e privacidade" (primeiro
  aceite) ou "Os termos foram atualizados" (nova versão), "Versão N, publicada em …", os dois textos em abas, a caixa
  "Li e aceito os termos de uso e a política de privacidade (versão N)." e só **Sair** ou **Aceitar e continuar**
  (desabilitado até marcar). Aceito, toast "Termos aceitos" e a página é relida. Versão trocada no meio → toast, caixa
  desmarcada e a tela recarrega a vigente. Sessão sem perfil ativo continua em "Acesso não liberado".
- **APIs**: `withAuthRoute`, `withCompanyRoute` (depois da 404 da empresa), as guardas `requirePermission`/
  `requireAnyPermission`/`requireAdministrator` (rotas de integrações) e a autorização de canais do Pusher
  (`/api/pusher/auth`) respondem 403 `TERMS_ACCEPTANCE_REQUIRED` ("Aceite os termos de uso e a política de privacidade para continuar.") com o aceite
  pendente. Liberadas (`allowPendingTerms`; as três também têm `allowPendingCompany`, ZC-11): `GET /api/users/me`, `GET /api/users/me/terms` (vigente + aceite do
  usuário) e `POST /api/users/me/terms/accept` (`{ versao }`; outra versão → 409 `LEGAL_VERSION_OUTDATED`; auditoria
  `Usuario`/`ACEITAR`). No navegador, a primeira API barrada recarrega a página uma vez (no máximo a cada 30 s), para a
  tela de aceite aparecer quando uma versão nova sai com a tela aberta.
- **Livres do aceite**: a página de apresentação `/`, `/termos`, `/privacidade` e as telas de entrada.

## Empresa pendente do Google (ZC-11)

Quem entra pela primeira vez com o Google nasce com `users.empresaPendente: true` (lido para
`AuthUserRow.empresaPendente`, sempre do usuário **real**). É a marca — não a falta de empresas — que abre a criação:
conta criada pelo administrador sem vínculo nunca tem a marca e continua em "Nenhum CRM liberado".

- **Telas**: `/inicio` e os layouts de `/[slug]` (depois da 404 genérica), `/administracao`, `/perfil` e `/aprender`
  mostram, **depois** do aceite dos termos, `CompanySetupScreen` no lugar do conteúdo: moldura da entrada, "Crie sua
  empresa" / "Último passo: dê um nome e um endereço para o seu CRM.", os mesmos campos da aba Empresa do
  autocadastro (com a sugestão do identificador), **Sair** e **Criar empresa**. Criada, toast "Empresa criada" e vai a
  `/inicio`, que leva ao CRM criado. Slug em uso → erro no identificador; já criada em outra aba → relê a página.
- **APIs**: os mesmos pontos do aceite dos termos — `withAuthRoute`, `withCompanyRoute`, as guardas
  `requirePermission`/`requireAnyPermission`/`requireAdministrator` e `/api/pusher/auth` — respondem 403
  `COMPANY_SETUP_REQUIRED` ("Crie sua empresa para continuar.") enquanto a marca existir (`src/lib/auth/company-setup.ts`).
  Liberadas só por declaração (`allowPendingCompany`): `GET /api/users/me`, `GET /api/users/me/terms`,
  `POST /api/users/me/terms/accept` e a criação da empresa.
- **`POST /api/users/me/company`** (`{ nome, slug }`, `ownCompanySchema`; com sessão e termos aceitos, **sem**
  `companies.edit`): `completeCompanySetup` confere o slug (409 `SLUG_TAKEN`), reserva a pendência de forma atômica
  (`empresaPendente: true → false`; sem a marca, ou já criada em outra aba → 409 `COMPANY_SETUP_DONE`), cria a empresa
  (ativa, auditoria `Empresa`/`CRIAR`, `criadaPor` = quem criou, D24 da ZC-23) e acrescenta `{ companyId, filiais: [], regionais: [] }` aos cargos atuais
  (auditoria `Usuario`/`ATUALIZAR` com as empresas antes/depois). Falha depois da reserva → a empresa é removida e a
  marca volta. 201 `{ companyId, slug }`.

## Limite de usuários do plano (ZC-12)

Cadastrar usuário, incluir uma empresa no vínculo de quem já existe e o convite em lote passam pelo limite "Usuários
incluídos" do plano de cada empresa vinculada (contam todos os vinculados, ativos e inativos; quem alcança todas as
empresas pelo cargo sem vínculo não conta). O lote que passa do saldo é bloqueado inteiro, já na revisão. O autocadastro
com a empresa e o "Crie sua empresa" do Google **nunca** são bloqueados (primeiro usuário). Regras em
`modules/company-plan.md`.

## Primeiro administrador — `scripts/bootstrap-admin.ts`

Não existe "primeiro usuário vira admin" nem webhook. O admin inicial é criado por script
(sem entrada no `package.json`; roda com `tsx`):

```bash
npx tsx scripts/bootstrap-admin.ts --email admin@empresa.com --firstname Ana --lastname Souza \
  --celular 41999999999 [--senha 'S3nh@forte'] [--company acme] [--mongohost 127.0.0.1]
# Docker:
docker compose --profile dev run --rm app-dev npx tsx scripts/bootstrap-admin.ts ...
```

- Requer `MONGODB_URI`. O que faltar nos argumentos é perguntado (nome, celular e senha só para usuário
  novo; a senha com o eco desligado e confirmação).
- `--mongohost` (opcional) troca só o host do `MONGODB_URI` do `.env` — para rodar fora do Docker,
  onde o nome do container do Mongo não resolve. Mantém credenciais, porta, banco e opções e
  acrescenta `directConnection=true`; não se aplica a `mongodb+srv`.
- Conecta ao Mongo e roda as migrações (garante os cargos iniciais); faz upsert do perfil **pelo
  e-mail** (usuário novo recebe `_id`/`authId` iguais e o `senhaHash`, `$setOnInsert`; volta a ficar `ativo`), grava na
  atribuição o cargo Administrador e, se informada, a empresa; audita (`origem: bootstrap-admin`).
  O celular é obrigatório para usuário novo e validado com DDD.
- **Idempotente**: para um usuário existente, preserva cargos e vínculos e só acrescenta o
  Administrador (e a empresa). A senha só muda com `--senha` informado de propósito ("Senha
  redefinida"); a auditoria registra `senhaInicial`/`senhaRedefinida`, nunca o valor.
- A senha (mín. 8) é obrigatória para criar; ao terminar, o administrador entra com o e-mail e a senha.
- Lógica em `src/features/users/services/bootstrap-admin.ts` (`provisionUser`).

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

- **Cadastrar usuário**:
  - Campos: nome, e-mail, **celular (WhatsApp)** obrigatório (`celularSchema`: celular com DDD válido
    para WhatsApp, gravado em E.164), **Acesso** (ZC-82, `OptionTabs` do `AccessModeField`): "Enviar convite por
    e-mail" ou "Definir senha inicial" — com esta, **Senha inicial** e **Confirmar senha** (mín. 8, "As senhas não
    conferem.") —, ativo, perfis e vínculos. `userCreateSchema` (o mesmo da API) recebe `acesso: "convite" | "senha"`;
    ausente vale `senha` (o contrato de antes) e a senha só é exigida no modo `senha` (`accessFields` + `refineAccess`
    de `src/features/auth/schemas.ts`).
  - `createAccountWithProfile` → `createProfileWithAccount` (`src/features/users/services/account-admin.ts`,
    porta ÚNICA de criação de conta): `_id` gerado antes e `authId = String(_id)`, `senhaHash` (bcryptjs),
    perfil com `telefone` e depois a atribuição (`setAssignment`). E-mail já cadastrado → 409 (um e-mail
    nunca recebe segundo acesso).
  - **Senha inicial**: o usuário entra com o próprio e-mail e a senha (ou pelo Google); o admin entrega a senha.
    Auditoria `CRIAR` com o celular, cargos, vínculos e `senhaInicial: true` (nunca a senha nem o hash).
  - **Convite por e-mail** (ZC-82, padrão quando disponível): a conta nasce **sem senha** e, depois da conta e da
    auditoria (`CRIAR` com `convite: true`), sai o e-mail do módulo Autenticação com o link para a pessoa definir a
    própria senha em `/accept-invite` (ver "Convite por e-mail" abaixo). Convite indisponível → 409
    `INVITE_UNAVAILABLE` com o motivo, **antes** de criar a conta. Falha no envio (SMTP) não desfaz o cadastro: a
    resposta traz `convite: { enviado: false, motivo }`, o toast avisa e a pessoa fica "Aguardando definir senha".
    Usuário cadastrado inativo não recebe o convite (ative e reenvie).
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
- **Reenviar convite** (ZC-82): quem ainda não definiu a senha (`aguardandoSenha` no DTO: sem `senhaHash` e sem
  `googleSub`) tem o selo **"Aguardando definir senha"** (`AwaitingPasswordBadge`) na coluna Status e a ação
  **"Reenviar convite"** (`TableAction resend-invite`) na tabela e nos cards. `POST /api/users/{id}/invite`
  (`users.edit`, hierarquia da edição → 403 `HIERARCHY`): conta inativa → 409 `USER_INACTIVE`; senha já definida ou
  Google → 409 `PASSWORD_ALREADY_SET`; convite indisponível → 409 `INVITE_UNAVAILABLE`. Devolve `{ enviado, motivo }`
  e o link anterior deixa de valer (regra da biblioteca). A tela lê a disponibilidade em
  `GET /api/users/invite-availability` (`users.edit` ou `users.invite_batch`).
- **Resetar senha** pela administração: não existe; a própria pessoa usa o "Esqueci minha senha" (ZC-78).
  Desativar continua bloqueando o acesso (a entrada mostra "Usuário sem acesso. Fale com o administrador.").
- **Foto**: `GET /api/users` devolve `fotoUrl` (URL assinada do `fotoKey` do Meu perfil, vazia sem
  foto). A tabela mostra o `Avatar` do DS ao lado do nome (iniciais sem foto) e a edição abre a aba
  Geral com um cabeçalho de identidade (foto, nome, e-mail, último acesso). Só exibição: a foto é
  trocada pela própria pessoa no Meu perfil.
- **Tabela**: ações Editar e Excluir (`TableAction`) por linha. `GET /api/users` devolve
  `gerenciavel` (hierarquia calculada para quem lista); fora do alcance ou a própria conta, a ação
  fica desabilitada com o motivo no tooltip. A exclusão é otimista (`useDeleteUser`: a linha sai
  com animação e volta com toast se o servidor recusar), confirmada no `UserDeleteDialog`.
- **Celular (ZC-57)**: abaixo de 768 px (`WIDE_LIST_QUERY` + `useMediaQuery`) a lista vira cards (`list/UserCards`):
  foto, nome, e-mail e situação no topo, perfis, "Empresas: …" e Editar/Excluir com os mesmos bloqueios da tabela
  (peças comuns em `list/user-row-parts.tsx`; a tabela é `list/UserTable`). Na hidratação fica o esqueleto.
- **Formulário (`UserFormDialog`, padrão do Smart Desk)**: abas **Geral | Perfis | Empresas e
  filiais** com troca animada (`AnimatePresence mode="wait"` + `tabMotionProps`) e painel animado
  na entrada e na saída (`dialogPanelMotion`; o diálogo fica montado 250 ms ao fechar). Ao
  cadastrar é passo a passo — o rodapé mostra "Definir Perfis" → "Vincular Empresas" →
  "Cadastrar", validando a etapa ao avançar; erro de validação leva à aba correspondente.
  - Geral: status (switch), nome, e-mail, celular (`PhoneInput`, "Usado no WhatsApp"), o **Acesso** (só ao
    cadastrar: convite por e-mail ou senha inicial, com o aviso de cada um; convite indisponível fica desabilitado,
    com o motivo visível, e a escolha cai em senha), Senha inicial e Confirmar senha (só no modo senha) e os
    perfis marcados em leitura com atalho para a aba.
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
  (`getAssignment`, `setAssignment`, `listAssignments`, `countUsersByCompany`, `newAccountIds`, `createProfileWithAccount`).

## Cadastro em lote (`/administracao/usuarios/cadastrar-em-lote`)

Cadastra uma lista de pessoas com **os mesmos acessos**. Cada pessoa segue a regra do cadastro
individual (`createAccountWithProfile`: perfil com o celular e atribuição), com o **acesso** escolhido no passo
Acessos (ZC-82, `acesso` em `batchCreateSchema`/`batchRetrySchema`, ausente = `senha`):

- **Convite por e-mail** (padrão quando disponível): contas **sem senha**, auditoria `CRIAR` com `convite: true` e os
  convites saem **em segundo plano** depois da resposta (`inviteAccountsInBackground`, tarefa solta do processo, 3
  envios por vez; 200 envios não cabem nos 60 s de uma requisição). O resultado mostra "Convite por e-mail em envio
  para N pessoa(s)"; quem não receber fica "Aguardando definir senha" na lista, com "Reenviar convite". Convite
  indisponível → 409 `INVITE_UNAVAILABLE` na revisão e no envio, antes de criar qualquer conta. Se o processo cair no
  meio dos envios, os que faltaram ficam aguardando (reenviar pela lista).
- **Senha temporária**: uma senha aleatória por pessoa, exibida uma única vez no resultado.

Rotas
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

     No celular (ZC-57), cada linha da revisão empilha nome/e-mail e "×", o selo e o **motivo inteiro** (sem
     corte); a lista mede a altura de cada linha (`variableHeight`). No computador continua a linha de 56 px em 4
     colunas. Os botões "Baixar modelo"/"Importar planilha" descem para baixo do título do cartão (regra do `Card`).
- **Validação dos acessos antes das linhas**: `validateCompanyLinks` + `resolveRoles` (hierarquia
  e piso de chaves sensíveis) rodam **uma vez**, antes de ler qualquer e-mail. Um perfil acima do
  de quem cadastra recusa o lote inteiro (403 `ROLE_ESCALATION`).
- **Cadastrar** (`POST /api/users/batch-create`, com confirmação explícita): o servidor **classifica
  de novo** e cadastra cada pessoa com a regra do individual (`createAccountWithProfile`), **5 ao mesmo
  tempo** (`BATCH_CONCURRENCY`).
  - O e-mail cadastrado entre a revisão e o envio (chave duplicada) fica de fora.
  - Recusa ou falha de uma pessoa a põe em `falhos`, com o motivo em pt-BR, sem derrubar as outras.
- **Resultado** (`BatchResultPanel`, fica na tela): usuários cadastrados, com as **senhas temporárias**
  (`BatchPasswordsList`: e-mail + senha, copiar uma ou todas, aviso "exibidas uma única vez" — a senha
  só existe nesta resposta: não é guardada em texto puro, auditada, registrada no log nem enviada por
  e-mail; `generateTemporaryPassword`, 12 caracteres sem ambíguos), quem não foi cadastrado (e-mail e
  motivo) com **"Tentar de novo"** (que também devolve as senhas de quem entrou) e quem ficou de fora
  (linha e motivo). A API devolve `criados: { email, senhaTemporaria }[]`.
  `POST /api/users/batch-create/retry` recebe as pessoas que falharam (`nome`, `email`, `telefone`),
  revalida os acessos e cadastra de novo **só** quem ainda não está no CRM; quem entrou nesse
  meio-tempo volta em `jaCadastrados`.
- **Auditoria** `CRIAR` por usuário (com `email`, celular e o id do `lote`) e **log** Pino com o
  resumo (`[users] Cadastro em lote`, `warn` quando há falha).
- **Fora do escopo**: acessos diferentes por linha na planilha (faça um lote por grupo).

## Meu perfil (`/perfil`)

Tela GLOBAL, fora do `/[slug]` (`src/app/(profile)/perfil`, moldura do início `GlobalShell` com `area="hub"`): abre para
**todo usuário logado, sem folha de permissão**, sempre com os dados de **quem está logado** (também no
"visualizar como"). Item **"Meu perfil"** no menu do avatar (`UserMenu`), entre o seletor de tema (Claro/Escuro, ZC-79) e
"Administração". Título "Meu perfil", subtítulo "Gerencie seus dados" e um cartão com as abas
**Dados gerais | Segurança** e, com a permissão, **Acesso por agentes (MCP)** (`ProfileView`); a aba fica na URL (`?aba=seguranca`, a padrão é omitida,
`useUrlTab`) e a troca é animada (`AnimatePresence mode="wait"`). Carregando: skeleton; erro:
"Tentar novamente".

- **Dados gerais** (`ProfileGeneralTab`, `myProfileSchema` no formulário e na API):
  - **Foto** (`ImageDropzone`, JPG/PNG/WebP até 5 MB, conferido no navegador e no servidor), gravada na
    hora: `POST /api/users/me/photo` `acao: "presign"` → PUT direto ao bucket → `acao:
    "confirm"`. Chave `users/{userId}/foto-{ts}.{ext}` (`userPhotoKey`/`isUserPhotoKey` em
    `src/lib/storage/keys.ts`); chave de outro usuário ou fora do prefixo → 400 `INVALID_KEY`; tipo ou
    tamanho errado no storage → 422 e o arquivo é apagado. O Mongo guarda `fotoKey`, a anterior é
    apagada e `GET /api/users/me` devolve a URL assinada em `fotoUrl`. `DELETE` remove (volta às iniciais).
  - **Nome** (obrigatório), **E-mail** só leitura ("O e-mail é o seu login") e **Celular (WhatsApp)**,
    gravados só no Mongo por `PUT /api/users/me/profile` (`updateMyProfile`). Cancelar/Salvar só com
    alteração; nome e foto atualizam a barra superior na hora (cache do `current-user`).
  - Auditoria `Usuario`/`ATUALIZAR` com antes e depois (nome, telefone, foto "enviada/trocada/sem foto").
- **Segurança** (`ProfileSecurityTab`): "Senha e acesso" como "Em desenvolvimento" (`InDevelopment`), sem controles. A troca
  de senha pelo próprio usuário ainda não existe (fora do escopo da entrada com Auth.js, `docs/todo-auth.md`).
  Abaixo, **Excluir conta** (ZC-80, `DeleteAccountSection` variante `perfil`, alvo de guia `perfil.excluir-conta`): o
  que é excluído, o que é preservado por obrigação legal, aviso de irreversível, os passos do pedido, a orientação
  para quem criou uma empresa, o botão "Solicitar exclusão por e-mail" (`mailto:contato@zaturno.com.br` com assunto e
  o e-mail da conta no corpo) e o link "Ver instruções completas" (`/exclusao-de-dados`, `modules/landing.md`). **Nada
  é apagado pelo app**: não há rota, serviço nem ferramenta MCP de autoexclusão; o pedido é atendido pela equipe do
  Zaturno em até 15 dias. Sem permissão nova. O e-mail do corpo é sempre o do usuário real (`buildCurrentUser` não
  simula dados pessoais), então o "visualizar como" nunca prepara pedido em nome do visualizado.
- **Acesso por agentes (MCP)** (`ProfileMcpTab`, `?aba=mcp`, ZC-19): só existe com `profile.api_token.view` (sem a
  permissão, `?aba=mcp` cai em Dados gerais). "Como conectar" (endereço `/api/mcp` e exemplo de configuração) e a lista
  dos tokens pessoais vigentes (nome, prefixo, acesso, domínios, criado em, último uso, validade). Com
  `profile.api_token.manage`: gerar (valor completo mostrado **uma única vez**), gerar outro e revogar, com
  confirmação. Tokens sempre do usuário real; "visualizar como" não gera nem revoga. Detalhes em `mcp.md`.

## `GET /api/users/me`

Usuário autenticado, cargos ativos, permissões efetivas, escopos restritos e empresas ativas
que ele acessa (com cor e logo): as vinculadas ou, se nenhum cargo ativo restringir o escopo
`empresa`, todas as ativas (`listUserCompanies`; filiais continuam vindo do vínculo). Cada empresa
traz `ultimoAcesso` (ISO ou `null`) deste usuário, lido de `company_accesses`. Alimenta
`usePermissions`, sidebar, `CompanySwitcher` e a entrada pelo `/` (tela de seleção de empresa —
ver `companies.md`). Traz também `fotoUrl` (URL assinada de `fotoKey`, vazia = iniciais) e `telefone` (usados pelo "Meu
perfil").

Durante "visualizar como", cargos, permissões, escopos e empresas são os **simulados**; nome,
e-mail e foto continuam os de quem está logado. Campos extras: `realIsAdministrator` (monta o
seletor) e `simulacao` (`{ tipo, alvoId, alvoNome, filial, restringeFilial }` ou `null`). Entrar
numa empresa simulando não grava `company_accesses` nem `ultimaEmpresaId` (`touchLastCompany`).

---

**Última atualização**: 2026-11-20

## Abas com caminho próprio (ZC-27)

Meu perfil tem as abas **Dados gerais, Segurança e Acesso por agentes (MCP)** no caminho (`/perfil/<aba>`, ZC-27); a aba do MCP exige `profile.api_token.view`, a base e o endereço antigo `?aba=mcp` redirecionam. As abas do formulário de perfil da administração (Geral, Permissões, Membros, Log de auditoria) ficam em `/administracao/perfis/{id}/<aba>` (perfil novo só em Geral e Permissões). Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
