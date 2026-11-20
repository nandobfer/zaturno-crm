import type { NextRequest } from "next/server"
import { withAuthRoute, type AuthRouteArgs } from "@/lib/auth/route"
import type { Actor } from "./shared"

/** Rota global do painel de cursos: exige `learning.manage` (403 sem a permissão). */
export function learningRoute<P extends Record<string, string> = Record<string, never>>(handler: (args: AuthRouteArgs<P>) => Promise<Response>) {
    return withAuthRoute<P>(handler, { permission: "learning.manage" })
}

export type { Actor, NextRequest }
