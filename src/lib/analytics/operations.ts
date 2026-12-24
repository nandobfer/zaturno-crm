/** Caminhos relativos à base /api. Só os nomes constantes saem daqui, nunca os segmentos capturados. */
const PRODUCT_OPERATIONS = [
    [/^\/auth\/register$/, "account_register"],
    [/^\/users\/me\/company$/, "company_setup"],
    [/^\/[^/]+\/clients$/, "client_create"],
    [/^\/[^/]+\/leads$/, "lead_create"],
    [/^\/[^/]+\/leads\/[^/]+\/proposals$/, "proposal_issue"],
    [/^\/[^/]+\/campaigns$/, "campaign_create"],
    [/^\/[^/]+\/campaigns\/[^/]+\/start$/, "campaign_start"],
    [/^\/[^/]+\/tasks\/[^/]+\/complete$/, "task_complete"],
    [/^\/[^/]+\/plan\/checkout$/, "checkout_start"],
] as const

export type ProductOperation = (typeof PRODUCT_OPERATIONS)[number][1]

export function productOperation(method: string | undefined, url: string | undefined): ProductOperation | undefined {
    if (method?.toUpperCase() !== "POST" || !url) return
    const path = url.split(/[?#]/, 1)[0]
    return PRODUCT_OPERATIONS.find(([pattern]) => pattern.test(path))?.[1]
}
