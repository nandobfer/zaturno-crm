/**
 * Middleware de autenticação.
 *
 * TODO(Auth.js): hoje é só uma passagem (não há autenticação). Com o Auth.js, todas as rotas fora de
 * `PUBLIC_ROUTE_PATTERNS` passam a exigir sessão; ver `docs/todo-auth.md`. A resolução da EMPRESA pelo
 * slug (e a 404 genérica) acontece no servidor, nos layouts e nas rotas de API — nunca aqui.
 *
 * Nova rota pública por token para terceiros? Documente em
 * `src/features/public-api/openapi/spec.ts` (AGENTS.md).
 */
import { NextResponse } from "next/server"

export const PUBLIC_ROUTE_PATTERNS = [
    "/sign-in(.*)",
    "/api/entrada/(.*)",
    "/api/routines/(.*)",
    "/api/openapi.json",
    "/api/docs",
] as const

export default function middleware() {
    return NextResponse.next()
}

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
}
