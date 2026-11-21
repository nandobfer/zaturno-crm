"use client"

import { signOut as authSignOut, useSession } from "next-auth/react"

export type SessionStatus = "loading" | "authenticated" | "unauthenticated"

/**
 * Encerra a sessão do Auth.js e volta para a tela de entrada (recarga completa: nenhum dado da sessão
 * anterior fica no cache do navegador).
 */
export async function signOut(): Promise<void> {
    await authSignOut({ redirectTo: "/sign-in" })
}

/** Estado da sessão no navegador (Auth.js, `AuthSessionProvider` no layout raiz). */
export function useSessionStatus(): SessionStatus {
    return useSession().status
}
