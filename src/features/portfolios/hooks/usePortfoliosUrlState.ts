"use client"

import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { PORTFOLIOS_TABS, type PortfoliosTab } from "../constants"
import type { PortfoliosClientsFilters } from "./usePortfolios"

/**
 * Estado da tela Carteiras na URL (padrões omitidos): a aba e os filtros da aba Clientes. A aba Bolsão
 * usa as chaves próprias do Bolsão (`busca_bolsao`, `cidade`, `filial_bolsao`, `pedido`…).
 */

export const DEFAULT_PORTFOLIOS_FILTERS: PortfoliosClientsFilters = { busca: "", vendedor: [], filial: [], cidade: [], compras: [], alerta: [] }

const FILTERS_SCHEMA: UrlFilterSchema<PortfoliosClientsFilters> = {
    busca: urlFilterCodecs.string(),
    vendedor: urlFilterCodecs.strings(),
    filial: urlFilterCodecs.strings(),
    cidade: urlFilterCodecs.strings(),
    compras: urlFilterCodecs.strings(),
    alerta: urlFilterCodecs.strings<string>(["perto_bolsao"] as const),
}

const TAB_DEFAULTS = { aba: "clientes" as PortfoliosTab }
const TAB_SCHEMA: UrlFilterSchema<typeof TAB_DEFAULTS> = { aba: urlFilterCodecs.string(PORTFOLIOS_TABS) }

/** Aba ativa; sem "Ver o Bolsão", um link com `aba=bolsao` abre em Clientes. */
export function usePortfoliosTab(canBolsao: boolean) {
    const [values, setValues] = useUrlFilters(TAB_DEFAULTS, TAB_SCHEMA)
    const tab: PortfoliosTab = !canBolsao && values.aba === "bolsao" ? "clientes" : values.aba
    return { tab, setTab: (aba: PortfoliosTab) => setValues({ aba }) }
}

export function usePortfoliosFilters() {
    const [filters, setFilters, reset] = useUrlFilters(DEFAULT_PORTFOLIOS_FILTERS, FILTERS_SCHEMA)
    return { filters, setFilters, reset }
}
