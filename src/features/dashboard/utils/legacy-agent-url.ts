import { AGENT_DESTINATIONS, AGENT_GROUPS, AGENT_QUOTE_FILTERS } from "../schemas"
import { HANDOFF_REASONS, SEGMENTS } from "@/features/sales-agent/constants"

/** Parâmetro antigo que abria o dashboard numa aba: hoje redireciona para o caminho da aba (ZC-27) e sai da URL. */
export const DASHBOARD_TAB_PARAM = "aba"

/** Caminho do dashboard ou de uma aba dele (`/{empresa}/dashboard/resultados`). */
export const dashboardPath = (slug: string, tab?: string) => `/${encodeURIComponent(slug)}/dashboard${tab ? `/${tab}` : ""}`

const DAY_MS = 86_400_000
const brDay = (date: Date) => new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)

const AGENT_FILTERS: ReadonlyArray<[string, readonly string[]]> = [
    ["motivo", HANDOFF_REASONS],
    ["destino", AGENT_DESTINATIONS],
    ["cotacao", AGENT_QUOTE_FILTERS],
    ["segmento", SEGMENTS],
    ["grupo", AGENT_GROUPS],
]

/**
 * Endereço antigo `/{slug}/agente-vendedor` (favorito ou link de aviso) → dashboard na aba
 * "Agente Vendedor" (`/{slug}/dashboard/agente-vendedor`), levando os filtros. Os períodos antigos (7, 30 e 90 dias) viram os do
 * dashboard: 7 → "7 dias", 30 → "30 dias" (padrão, omitido), 90 → personalizado dos últimos 90 dias.
 */
export function legacyAgentUrl(slug: string, search: Record<string, string | string[] | undefined>, now = new Date()): string {
    const first = (key: string) => {
        const value = search[key]
        return Array.isArray(value) ? value[0] : value
    }
    const params = new URLSearchParams()
    const periodo = first("periodo")
    if (periodo === "7") params.set("periodo", "7d")
    if (periodo === "90") {
        params.set("periodo", "personalizado")
        params.set("de", brDay(new Date(now.getTime() - 89 * DAY_MS)))
        params.set("ate", brDay(now))
    }
    for (const [key, allowed] of AGENT_FILTERS) {
        const value = first(key)
        if (value && allowed.includes(value)) params.set(key, value)
    }
    const query = params.toString()
    return `${dashboardPath(slug, "agente-vendedor")}${query ? `?${query}` : ""}`
}
