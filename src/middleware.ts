/**
 * Middleware de autenticação (Auth.js v5, sessão JWT).
 *
 * Toda rota fora de `PUBLIC_ROUTE_PATTERNS` exige sessão: página sem sessão vai para
 * `/sign-in?callbackUrl=…` (o início do app, `/inicio`, vai sem destino) e `/api/**` responde 401 em JSON. A raiz
 * (`/`, página de apresentação), `/termos`, `/privacidade` e `/exclusao-de-dados` (ZC-80) são públicas, com padrão exato (ZC-9). Quem já tem sessão e
 * abre `/sign-in` ou `/sign-up` vai para o `callbackUrl` seguro, se houver (ex.: `/assinar`, ZC-23), ou para `/inicio`.
 * `/llms.txt` e o manifesto ARD (`/.well-known/ard.json` e `/.well-known/ai-catalog.json`, ZC-73) também são públicos:
 * sem isso, o redirect para `/sign-in` entregava HTML aos auditores de agentes.
 * Aqui só se confere o JWT (`getToken`, sem banco, roda no edge e não reemite o
 * cookie): perfil ativo, permissões e a resolução da EMPRESA pelo slug (com a 404 genérica) acontecem
 * no servidor, nos layouts e nas rotas de API — nunca aqui.
 *
 * Nova rota pública por token para terceiros? Documente em
 * `src/features/public-api/openapi/spec.ts` (AGENTS.md).
 */
import { NextResponse, type NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"
import { APP_HOME_PATH } from "@/lib/auth/paths"
import { safeCallbackUrl } from "@/lib/auth/callback-url"

export const PUBLIC_ROUTE_PATTERNS = [
    "/",
    "/termos",
    "/privacidade",
    // Instruções de exclusão de conta e de dados (ZC-80, URL informada à Meta), por padrão exato.
    "/exclusao-de-dados",
    // Páginas dos agentes (ZC-58), sitemap e robots: públicas, por padrão exato.
    "/agente-atendente",
    "/agente-classificador",
    "/agente-assistente",
    "/agente-garimpeiro",
    "/sitemap.xml",
    "/robots.txt",
    // Descoberta por agentes de IA (ZC-73): llms.txt e o manifesto ARD (nome atual e antigo), por padrão exato.
    "/llms.txt",
    "/.well-known/ard.json",
    "/.well-known/ai-catalog.json",
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/forgot-password",
    // "Esqueci minha senha" (ZC-78): a página do link e as rotas públicas do módulo Autenticação (o link é a autenticação).
    "/reset-password",
    "/api/integrations/auth/password-reset/(request|verify|confirm)",
    // Convite por e-mail (ZC-82): a página do link e as rotas públicas do módulo Autenticação (o link é a autenticação).
    "/accept-invite",
    "/api/integrations/auth/invite/(verify|accept)",
    "/api/auth/(.*)",
    "/api/platform-theme/(.*)",
    "/api/entrada/(.*)",
    "/api/mcp",
    "/api/routines/(.*)",
    "/api/webhooks/meta",
    // Formulários instantâneos da Meta (ZC-96): webhook de Página, autenticado pela assinatura do app.
    "/api/webhooks/meta-lead-ads",
    // WhatsApp Web (ZC-47): um webhook por instância, autenticado pelo segredo da instância (id = ObjectId).
    "/api/webhooks/whatsapp-web/[a-f0-9]{24}",
    "/api/engramind/webhook",
    "/api/webhooks/payments/abacatepay",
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

    if (AUTH_PAGES.test(pathname) && signedIn) return NextResponse.redirect(new URL(safeCallbackUrl(req.nextUrl.searchParams.get("callbackUrl")), req.url))
    if (isPublicRoute(pathname) || signedIn) return NextResponse.next()

    if (pathname.startsWith("/api/")) {
        return NextResponse.json({ success: false, error: "Não autenticado", code: "UNAUTHENTICATED" }, { status: 401 })
    }
    const signIn = new URL("/sign-in", req.url)
    if (pathname !== APP_HOME_PATH) signIn.searchParams.set("callbackUrl", `${pathname}${search}`)
    return NextResponse.redirect(signIn)
}

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
}
