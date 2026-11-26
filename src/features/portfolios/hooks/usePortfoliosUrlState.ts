"use client"

import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PURCHASE_RULE_PERIODS } from "@/features/purchase-history/utils/purchase-rules"
import { visibleScreenTabs } from "@/features/layout/tabs/screen-tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { PORTFOLIOS_SCREEN_TABS, type PortfoliosTab } from "../constants"
import type { PortfoliosClientsFilters } from "./usePortfolios"

/**
 * Estado da tela Carteiras na URL (padrões omitidos): a aba (no caminho) e os filtros da aba Clientes. A aba Bolsão
 * usa as chaves próprias do Bolsão (`busca_bolsao`, `cidade`, `filial_bolsao`, `pedido`…).
 */

export const DEFAULT_PORTFOLIOS_FILTERS: PortfoliosClientsFilters = { busca: "", vendedor: [], filial: [], cidade: [], compras: [], alerta: [], produtos: [], meses: "12" }

const FILTERS_SCHEMA: UrlFilterSchema<PortfoliosClientsFilters> = {
    busca: urlFilterCodecs.string(),
    vendedor: urlFilterCodecs.strings(),
    filial: urlFilterCodecs.strings(),
    cidade: urlFilterCodecs.strings(),
    compras: urlFilterCodecs.strings(),
    alerta: urlFilterCodecs.strings<string>(["perto_bolsao"] as const),
    produtos: urlFilterCodecs.strings(),
    meses: urlFilterCodecs.string(PURCHASE_RULE_PERIODS.map(String)),
}

/**
 * Aba ativa pelo caminho (`/{empresa}/carteiras/<aba>`, ZC-27): a base e o endereço antigo `?aba=` redirecionam
 * (mantendo os filtros); sem "Ver o Bolsão", o Bolsão cai em Clientes.
 */
export function usePortfoliosTab(slug: string) {
    const { canAny, isLoading } = usePermissions()
    const visible = isLoading ? null : visibleScreenTabs(PORTFOLIOS_SCREEN_TABS, canAny)
    return useTabRoute<PortfoliosTab>(portfoliosPath(slug), visible, { legacyParam: "aba" })
}

export const portfoliosPath = (slug: string, tab?: PortfoliosTab) => `/${slug}/carteiras${tab ? `/${tab}` : ""}`

export function usePortfoliosFilters() {
    const [filters, setFilters, reset] = useUrlFilters(DEFAULT_PORTFOLIOS_FILTERS, FILTERS_SCHEMA)
    return { filters, setFilters, reset }
}
