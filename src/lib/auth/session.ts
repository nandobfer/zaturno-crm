import { auth } from "@/auth"

/**
 * Identidade da sessão: id da conta autenticada no Auth.js (`session.user.id`, o mesmo valor de
 * `users.authId`) ou `null` sem sessão. O perfil (ativo, cargos, empresas) é lido no servidor a cada
 * requisição em `src/lib/auth/server.ts`: desativar o usuário bloqueia o acesso na hora.
 */
export async function getSessionAuthId(): Promise<string | null> {
    const session = await auth()
    const id = session?.user?.id
    return typeof id === "string" && id ? id : null
}

/** Identidade deste login: distingue duas sessões abertas da mesma conta. `null` em sessões de antes da ZC-100. */
export async function getSessionLoginId(): Promise<string | null> {
    return (await auth())?.user?.loginId ?? null
}
