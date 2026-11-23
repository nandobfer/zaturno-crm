import { isReservedSlug } from "@/lib/companies/reserved-slugs"
import { COMPANY_SEGMENT, DYNAMIC_SEGMENT, GUIDE_ROUTES } from "../catalog/routes"
import { guideRouteChain } from "../catalog/tab-routes"

export interface GuideRouteMatch {
    padrao: string
    /** Slug da empresa, quando a rota é de empresa. */
    slug: string | null
}

function segmentsOf(path: string): string[] {
    return path.split("?")[0]!.split("#")[0]!.split("/").filter(Boolean)
}

/** Pontuação do padrão: cada segmento estático vale mais que um dinâmico, para `/campanhas/nova` vencer `/campanhas/{id}`. */
function score(pattern: string[]): number {
    return pattern.reduce((total, segment) => total + (segment === DYNAMIC_SEGMENT || segment === COMPANY_SEGMENT ? 1 : 2), 0)
}

const PATTERNS = GUIDE_ROUTES.map((route) => ({ padrao: route.padrao, segments: segmentsOf(route.padrao), escopo: route.escopo }))

/**
 * Padrão de guia de um caminho real (`/acme/dashboard` → `/{empresa}/dashboard`), ou `null` para caminho fora do
 * catálogo (telas públicas, entrada, `/aprender`). O primeiro segmento só vira empresa quando não é reservado.
 */
export function matchGuideRoute(pathname: string): GuideRouteMatch | null {
    const segments = segmentsOf(pathname)
    if (segments.length === 0) return null
    const companySlug = isReservedSlug(segments[0]!) ? null : segments[0]!
    let best: { padrao: string; score: number; slug: string | null } | null = null
    for (const pattern of PATTERNS) {
        if (pattern.segments.length !== segments.length) continue
        if (pattern.escopo === "empresa" && !companySlug) continue
        const ok = pattern.segments.every((segment, index) => {
            if (segment === COMPANY_SEGMENT) return index === 0
            if (segment === DYNAMIC_SEGMENT) return true
            return segment === segments[index]
        })
        if (!ok) continue
        const value = score(pattern.segments)
        if (!best || value > best.score) best = { padrao: pattern.padrao, score: value, slug: pattern.escopo === "empresa" ? companySlug : null }
    }
    return best ? { padrao: best.padrao, slug: best.slug } : null
}

/**
 * Chave da tela do caminho: sem os segmentos de aba (ZC-27), para a moldura não remontar a página ao trocar de aba
 * (`/acme/configuracoes/whatsapp/templates` → `/acme/configuracoes`). Caminho fora do catálogo fica como está.
 */
export function screenKeyOf(pathname: string): string {
    const match = matchGuideRoute(pathname)
    if (!match) return pathname
    const chain = guideRouteChain(match.padrao)
    const depth = segmentsOf(chain[chain.length - 1]!).length
    return `/${segmentsOf(pathname).slice(0, depth).join("/")}`
}

/** O caminho real é a tela do guia: a própria rota ou uma aba dela, quando o guia é da tela (reserva, ZC-27). */
export function isOnGuideRoute(pathname: string, rota: string): boolean {
    const match = matchGuideRoute(pathname)
    return Boolean(match) && guideRouteChain(match!.padrao).includes(rota)
}
