/**
 * Middleware de autenticação (Auth.js v5, sessão JWT).
 *
 * Toda rota fora de `PUBLIC_ROUTE_PATTERNS` exige sessão: página sem sessão vai para
 * `/sign-in?callbackUrl=…` e `/api/**` responde 401 em JSON. Quem já tem sessão e abre `/sign-in` ou
 * `/sign-up` vai para `/`. Aqui só se confere o JWT (`getToken`, sem banco, roda no edge e não reemite o
 * cookie): perfil ativo, permissões e a resolução da EMPRESA pelo slug (com a 404 genérica) acontecem
 * no servidor, nos layouts e nas rotas de API — nunca aqui.
 *
 * Nova rota pública por token para terceiros? Documente em
 * `src/features/public-api/openapi/spec.ts` (AGENTS.md).
 */
import { NextResponse, type NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"

export const PUBLIC_ROUTE_PATTERNS = [
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/forgot-password",
    "/api/auth/(.*)",
    "/api/platform-theme/(.*)",
    "/api/entrada/(.*)",
    "/api/routines/(.*)",
    "/api/webhooks/meta",
    "/api/engramind/webhook",
    "/api/openapi.json",
    "/api/docs",
] as const

const PUBLIC_ROUTES = PUBLIC_ROUTE_PATTERNS.map((pattern) => new RegExp(`^${pattern}$`))
const AUTH_PAGES = /^\/sign-(in|up)(\/.*)?$/

export function isPublicRoute(pathname: string): boolean {
    return PUBLIC_ROUTES.some((route) => route.test(pathname))
}

/** Há sessão válida? Tenta o cookie seguro (`__Secure-authjs.session-token`, HTTPS) e o comum. */
async function hasSession(req: NextRequest): Promise<boolean> {
    const secret = process.env.AUTH_SECRET
    if (!secret) return false
    for (const secureCookie of [true, false]) {
        const token = await getToken({ req, secret, secureCookie, cookieName: secureCookie ? "__Secure-authjs.session-token" : "authjs.session-token" })
        if (token && typeof token.id === "string") return true
    }
    return false
}

export default async function middleware(req: NextRequest) {
    const { pathname, search } = req.nextUrl
    const signedIn = await hasSession(req)

    if (AUTH_PAGES.test(pathname) && signedIn) return NextResponse.redirect(new URL("/", req.url))
    if (isPublicRoute(pathname) || signedIn) return NextResponse.next()

    if (pathname.startsWith("/api/")) {
        return NextResponse.json({ success: false, error: "Não autenticado", code: "UNAUTHENTICATED" }, { status: 401 })
    }
    const signIn = new URL("/sign-in", req.url)
    if (pathname !== "/") signIn.searchParams.set("callbackUrl", `${pathname}${search}`)
    return NextResponse.redirect(signIn)
}

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
}
