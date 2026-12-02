# Autenticação (Auth.js) — o que existe e o que falta

A autenticação do CRM é o **Auth.js v5** (`next-auth@5.0.0-beta.32`), com sessão JWT e sem adapter: a
conta é o próprio perfil (`users`). Entrou na ZC-1 (#1). Detalhes de comportamento em
`aicontext/modules/users-access.md` ("Autenticação") e `aicontext/modules/integrations.md` ("Autenticação").

## Pronto

- **Entrada** (`/sign-in`): e-mail e senha; "Entrar com Google" quando a integração **Autenticação** tem
  Client ID + Client secret; "Criar conta" quando há perfil padrão válido. Mensagens: "E-mail ou senha
  inválidos.", "Informe o e-mail e a senha.", "Usuário sem acesso. Fale com o administrador.".
- **Autocadastro** (`/sign-up`, `POST /api/auth/register`) e **primeiro login com Google** criam a conta
  com o **perfil padrão** da integração Autenticação (sem perfil = cadastro fechado, `SIGNUP_UNAVAILABLE`).
- **Sessão no servidor**: `getSessionAuthId()` (`src/lib/auth/session.ts`) = `session.user.id` = `users.authId`
  = `String(_id)` do perfil. `src/lib/auth/server.ts` segue lendo o perfil/cargos a cada requisição.
- **Middleware** (`src/middleware.ts`): sem sessão, página → `/sign-in?callbackUrl=…`, API → 401; rotas
  públicas em `PUBLIC_ROUTE_PATTERNS` (bloco literal lido por teste).
- **Cliente**: `AuthSessionProvider` no layout raiz; `signOut()`/`useSessionStatus()` do Auth.js
  (`src/features/auth/session-client.ts`).
- **Senha**: `users.senhaHash` (bcryptjs, custo 12, `select: false`). No cadastro pela administração, convite por
  e-mail (a pessoa define a senha em `/accept-invite`, ZC-82) ou senha inicial no individual e senha temporária
  (exibida uma vez) no lote; `--senha` nos scripts
  `bootstrap-admin` e `cadastrar-usuario` (perguntada com o eco desligado; rodar de novo não troca a senha).
- **Duração da sessão** configurável na integração (padrão 7300 dias, renovação a cada 30).
- **Ambiente**: `AUTH_SECRET` (obrigatório), `AUTH_TRUST_HOST` (Docker/proxy) — `AUTH_URL` fica vazia
  (preenchida, fixa todos os redirecionamentos num endereço só); as rotas `/api/auth/*` usam a origem
  pública da requisição (`X-Forwarded-Host`/`Host`, nunca o bind `0.0.0.0:PORT` do container; reserva
  `NEXT_PUBLIC_APP_URL`), e a mesma `.env` atende prévia em HTTP e produção em HTTPS — e o fallback
  `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` no `.env.example`. No Google Cloud, autorize o redirecionamento
  `<URL do app>/api/auth/callback/google` de cada ambiente usado (dev, prévia, produção).

## Fora do escopo (pendente)

1. Link de primeiro acesso / convite por e-mail (o SMTP continua em `src/lib/email/mailer.ts`).
2. "Esqueci minha senha".
3. Troca de senha em **Meu perfil › Segurança** (`ProfileSecurityTab`, "Em desenvolvimento").
4. Redefinição de senha pelo administrador (rota e ação na tabela de usuários).
5. Entrada por Microsoft/Entra ID e duplo fator.
6. Encerrar as sessões abertas quando o usuário é desativado (hoje a autorização do servidor já bloqueia o
   perfil inativo em toda requisição; o JWT continua válido até expirar).
7. Limite de tentativas no login e no autocadastro (o projeto ainda não tem limitador de requisições).
8. Celular no autocadastro/Google: fica vazio até a pessoa preencher em "Meu perfil".

## Nomes

- `authId` (nunca `clerkId`) para o id da conta; vocabulário: `getSessionAuthId`, `signOut`,
  `useSessionStatus`, `newAccountIds`, `createProfileWithAccount`.
