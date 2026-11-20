"use client"

import { isUnauthenticatedError, useCurrentUser } from "@/features/users/hooks/useCurrentUser"

export type SessionStatus = "loading" | "authenticated" | "unauthenticated"

/**
 * Encerra a sessão e volta para a tela de entrada.
 *
 * TODO(Auth.js): chamar o `signOut` do Auth.js; hoje não há sessão e só navega. Ver `docs/todo-auth.md`.
 */
export async function signOut(): Promise<void> {
    window.location.assign("/sign-in")
}

/**
 * Estado da sessão no navegador, deduzido do usuário atual (`/users/me`): 401 = sem sessão; qualquer
 * outra resposta (inclusive perfil sem acesso) = há sessão.
 *
 * TODO(Auth.js): trocar pelo estado de sessão do Auth.js. Ver `docs/todo-auth.md`.
 */
export function useSessionStatus(): SessionStatus {
    const { isPending, isError, error } = useCurrentUser()
    if (isPending) return "loading"
    return isError && isUnauthenticatedError(error) ? "unauthenticated" : "authenticated"
}
