import { COMPANY_NAV_ITEMS, isActiveHref } from "@/features/layout/navigation"
import { CRM_SCREENS, type CrmScreen } from "./crm-screens"

/** Origem do botão "Ajuda e treinamentos": que tela do CRM a pessoa estava vendo e como voltar a ela (módulo PURO). */

export const HELP_PATH = "/aprender"
const BASE = "http://origem.invalid"

/** Caminho do CRM sem o slug e sem query/hash: `/acme/funil/abc?x=1` → `/funil/abc`. */
function companyRelativePath(pathname: string, slug: string): string | null {
    const prefix = `/${slug}`
    const [path = ""] = pathname.split(/[?#]/)
    if (path === prefix) return "/"
    return path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null
}

/**
 * Tela do menu a que o caminho pertence: o prefixo de href mais longo em `COMPANY_NAV_ITEMS`. Telas de detalhe
 * contam como a principal (o detalhe de um negócio do funil conta como Funil). `null` quando não há tela conhecida.
 */
export function screenForCompanyPath(pathname: string, slug: string): CrmScreen | null {
    const relative = companyRelativePath(pathname, slug)
    if (!relative) return null
    let best: CrmScreen | null = null
    for (const item of COMPANY_NAV_ITEMS) {
        if (isActiveHref(relative, item.href) && (!best || item.href.length > best.href.length)) best = { href: item.href, label: item.label }
    }
    return best
}

/** Tela pelo href do menu (`/funil`), ou `null` se não for uma tela conhecida. */
export function screenByHref(href: string | null | undefined): CrmScreen | null {
    return CRM_SCREENS.find((screen) => screen.href === href) ?? null
}

/**
 * `voltar` só vale se for um caminho interno que comece por `/<slug>/` (ou seja `/<slug>`). Devolve o caminho
 * normalizado com a query string; qualquer outro valor (externo, de outra empresa, `//host`, `\`) dá `null`.
 */
export function safeReturnPath(voltar: string | null | undefined, slug: string): string | null {
    if (!voltar || !slug || !voltar.startsWith("/") || voltar.startsWith("//")) return null
    if (/[\\\u0000-\u001f]/.test(voltar)) return null
    let url: URL
    try {
        url = new URL(voltar, BASE)
    } catch {
        return null
    }
    if (url.origin !== BASE) return null
    const prefix = `/${slug}`
    if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return null
    return `${url.pathname}${url.search}`
}

/** Destino do botão de ajuda dentro de um CRM: o Início do Aprender lembrando a empresa e a tela de origem. */
export function buildHelpHref(slug: string, pathWithSearch: string): string {
    return `${HELP_PATH}?empresa=${encodeURIComponent(slug)}&voltar=${encodeURIComponent(pathWithSearch)}`
}
