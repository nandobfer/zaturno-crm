/**
 * Identidade da sessão: id da conta autenticada (`users.authId`) ou `null` sem sessão.
 *
 * TODO(Auth.js): o app ainda não tem autenticação (o provedor anterior foi removido). Enquanto o Auth.js não
 * entra, não há sessão e todo acesso cai em "sem sessão". Ver `docs/todo-auth.md`.
 */
export async function getSessionAuthId(): Promise<string | null> {
    return null
}
