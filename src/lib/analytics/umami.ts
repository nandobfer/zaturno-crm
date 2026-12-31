import type { ProductOperation } from "./operations"

export const UMAMI_SCRIPT_URL = "https://analytics.nandoburgos.dev/script.js"
export const UMAMI_WEBSITE_ID = "eb0c21ff-ce84-4452-9a51-08bb6d3bb8c0"
export const UMAMI_DOMAIN = "zaturno.com.br"

export function umamiScriptAttributes() {
    return {
        src: UMAMI_SCRIPT_URL,
        "data-website-id": UMAMI_WEBSITE_ID,
        "data-domains": UMAMI_DOMAIN,
        "data-auto-track": "false",
        "data-auto-pageview": "false",
        "data-exclude-search": "true",
        "data-exclude-hash": "true",
        "data-do-not-track": "true",
        referrerPolicy: "no-referrer",
    } as const
}

const PUBLIC_PAGES = ["/", "/sign-in", "/sign-up", "/inicio", "/assinar", "/termos", "/privacidade",
    "/agente-assistente", "/agente-atendente", "/agente-classificador", "/agente-garimpeiro"]
const GLOBAL_AREAS = ["administracao", "perfil", "aprender"]
const CRM_AREAS = ["meu-dia", "marketing", "dashboard", "alertas", "carteira", "tarefas", "agenda", "funil", "visitas", "atendimento",
    "campanhas", "ofertas", "classificador", "carteiras", "produtos", "estoque", "clientes", "empresa", "usuarios",
    "perfis", "configuracoes", "meu-plano"]

/** Reconstrói a página só com nomes do catálogo local. Rotas desconhecidas e links de recuperação ficam de fora. */
export function analyticsPage(pathname: string): string | undefined {
    const path = pathname.split(/[?#]/, 1)[0]
    const page = PUBLIC_PAGES.find((item) => item === path)
    if (page) return page
    const [, first, second, detail] = path.split("/")
    const globalArea = GLOBAL_AREAS.find((item) => item === first)
    if (globalArea) return `/${globalArea}`
    const area = CRM_AREAS.find((item) => item === second)
    if (first && area) return `/crm/${area}${detail ? "/detalhe" : ""}`
}

declare global {
    interface Window {
        umami?: { track: (payload: { website: string; hostname: string; url: string; name?: ProductOperation }) => Promise<unknown> }
    }
}

export async function trackUmami(pathname: string, name?: ProductOperation): Promise<void> {
    if (window.location.hostname !== UMAMI_DOMAIN) return
    const url = analyticsPage(pathname)
    if (!url) return
    try {
        // A assinatura com objeto substitui todo o payload padrão, inclusive título, URL e referrer.
        await window.umami?.track({ website: UMAMI_WEBSITE_ID, hostname: UMAMI_DOMAIN, url, ...(name && { name }) })
    } catch {
        // Bloqueadores e falhas do coletor não podem interferir em uma operação do CRM.
    }
}
