# TODO — Autenticação com Auth.js

O Clerk foi removido do CRM. A autenticação será feita com **Auth.js** numa entrega separada. Até
lá **não há login nem sessão**: toda página protegida manda para `/sign-in` e toda API protegida
responde 401. Os pontos pendentes estão marcados no código com `TODO(Auth.js)`
(`grep -rn "TODO(Auth.js)" src scripts`).

## O que já está pronto (não depende do provedor)

- **Atribuições** (cargos + vínculos empresa/filial/regional) no perfil: `users.atribuicao`, pelo
  `AssignmentStore` do `@nandobfer/perfix` em `src/lib/auth/assignment-store.ts`
  (`createMongoAssignmentStore`), usado por `src/lib/auth/access.ts`.
- **Perfil** em `users`, ligado à conta de login pelo `authId` (antigo `clerkId`).
- **Autorização** (`src/lib/auth/server.ts`): lê `authId` da sessão → perfil ativo → atribuição →
  cargos → contexto. Só falta a sessão.

## Pendências

1. **Sessão no servidor** — `src/lib/auth/session.ts`: `getSessionAuthId()` hoje devolve `null`.
   Deve devolver o id da conta autenticada (o mesmo valor gravado em `users.authId`).
2. **Middleware** — `src/middleware.ts`: hoje é uma passagem (`NextResponse.next()`). Proteger toda
   rota fora de `PUBLIC_ROUTE_PATTERNS` (manter o bloco literal `export const PUBLIC_ROUTE_PATTERNS =
   [...] as const`: há teste que lê o texto). Páginas sem sessão → `/sign-in`; APIs → 401.
3. **Tela de entrada** — `src/app/(auth)/sign-in/[[...sign-in]]/page.tsx` usa
   `src/features/auth/components/SignInPending.tsx` ("Em desenvolvimento"). Trocar pelo formulário do
   Auth.js dentro do `AuthLayout` (sem título próprio, sem link de cadastro; SSO Microsoft/Entra ID
   planejado para produção).
4. **Cliente** — `src/features/auth/session-client.ts`:
   - `signOut()` hoje só navega para `/sign-in`; chamar o `signOut` do Auth.js;
   - `useSessionStatus()` hoje deduz a sessão do `/api/users/me` (401 = sem sessão); trocar pelo
     estado de sessão do Auth.js. Usados por `UserMenu`, `AccessSessionActions` e
     `AccessBlockedScreen`. `useCurrentUser` (`src/features/users/hooks/useCurrentUser.ts`) pode
     voltar a esperar a sessão antes de consultar.
5. **Criação de conta** — `createAccountId()` em `src/features/users/services/account-admin.ts` gera
   um id local (ObjectId) para `users.authId` no cadastro individual e em lote
   (`createAccountWithProfile` em `user-admin-service.ts`); `provisionUser` em
   `src/features/users/services/bootstrap-admin.ts` (scripts `bootstrap-admin` e `cadastrar-usuario`)
   gera o id com `$setOnInsert`. Com o Auth.js, criar/ligar a conta de login e usar o id real.
   Definir também como ligar os perfis já existentes (ids gerados) às contas do Auth.js.
6. **Senha e telefone** (removidos com o Clerk; recriar se o produto pedir):
   - troca de senha no "Meu perfil" (aba Segurança está "Em desenvolvimento":
     `src/features/users/components/profile/ProfileSecurityTab.tsx`);
   - reset de senha pelo admin (rota `POST /api/users/[id]/password-reset` e ação da tabela removidas);
   - senha inicial/troca obrigatória no primeiro acesso (`DEFAULT_USER_PASSWORD` removido);
   - login por celular com confirmação SMS no "Meu perfil" (removido; o celular fica só em
     `users.telefone`, para o WhatsApp).
7. **E-mail de boas-vindas** — removido (enviava a senha padrão). Recriar, se necessário, com o fluxo
   de acesso do Auth.js (link de primeiro acesso, sem senha no e-mail). O SMTP continua em
   `src/lib/email/mailer.ts`.
8. **Desativar usuário** — hoje `ativo=false` bloqueia o acesso na autorização; com o Auth.js,
   avaliar também encerrar as sessões ativas da conta.
9. **Documentação** — ao concluir, atualizar `aicontext/modules/users-access.md`,
   `aicontext/modules/permissions.md`, `aicontext/use-diretrizes-do-projeto.md` (decisão 2),
   `AGENTS.md` (stack e APIs) e `.specify/memory/constitution.md`.

## Nomes

- Use `authId` (nunca `clerkId`) para o id da conta de login.
- Vocabulário de auth no código: `getSessionAuthId`, `signOut`, `useSessionStatus`, `createAccountId`.
