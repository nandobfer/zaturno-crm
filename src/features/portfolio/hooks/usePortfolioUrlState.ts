"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { CLIENT_BOLSAO_MOTIVOS, type ClientBolsaoMotivo } from "@/features/clients/utils/client-bolsao"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { visibleScreenTabs } from "@/features/layout/tabs/screen-tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { PORTFOLIO_ALERTS, PORTFOLIO_ORDERS, PORTFOLIO_SCREEN_TABS, PORTFOLIO_VIEWS, type PortfolioTab } from "../constants"
import type { PortfolioFilters } from "./usePortfolio"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"

/**
 * Estado da Minha carteira na URL (padrões omitidos): a aba (no caminho) e os filtros de cada aba. Os filtros
 * do Bolsão têm chaves próprias, para cada aba guardar os seus.
 */

export const DEFAULT_PORTFOLIO_FILTERS: PortfolioFilters = { visao: "minha", busca: "", compras: [], vendedor: [], ordem: "prioridade", classe: [], recompra: [], alerta: [], importancia: [] }

const PORTFOLIO_SCHEMA: UrlFilterSchema<PortfolioFilters> = {
    visao: urlFilterCodecs.string(PORTFOLIO_VIEWS),
    busca: urlFilterCodecs.string(),
    compras: urlFilterCodecs.strings(),
    vendedor: urlFilterCodecs.strings(),
    ordem: urlFilterCodecs.string(PORTFOLIO_ORDERS),
    classe: urlFilterCodecs.strings(),
    recompra: urlFilterCodecs.strings(),
    alerta: urlFilterCodecs.strings<string>(PORTFOLIO_ALERTS),
    importancia: urlFilterCodecs.strings<string>(IMPORTANCE_LEVELS),
}

export interface BolsaoTabFilters {
    busca_bolsao: string
    cidade: string[]
    motivo: ClientBolsaoMotivo[]
    /** "Com conversa esperando" (`1`). */
    esperando: "" | "1"
    /** Filial (só na tela Carteiras, issue #88). */
    filial_bolsao: string[]
    /** Atendendo um "Pedir mais clientes" (tela Carteiras): o id do pedido. */
    pedido: string
}

export const DEFAULT_BOLSAO_TAB_FILTERS: BolsaoTabFilters = { busca_bolsao: "", cidade: [], motivo: [], esperando: "", filial_bolsao: [], pedido: "" }

const BOLSAO_SCHEMA: UrlFilterSchema<BolsaoTabFilters> = {
    busca_bolsao: urlFilterCodecs.string(),
    cidade: urlFilterCodecs.strings(),
    motivo: urlFilterCodecs.strings(CLIENT_BOLSAO_MOTIVOS),
    esperando: urlFilterCodecs.string(["", "1"] as const),
    filial_bolsao: urlFilterCodecs.strings(),
    pedido: urlFilterCodecs.string(),
}

/**
 * Aba ativa pelo caminho (`/{empresa}/carteira/<aba>`, ZC-27): a base e o endereço antigo `?aba=` redirecionam; sem
 * "Ver o Bolsão", o Bolsão cai na carteira.
 */
export function usePortfolioTab(slug: string, requested: string | null) {
    const { canAny, isLoading } = usePermissions()
    const visible = isLoading ? null : visibleScreenTabs(PORTFOLIO_SCREEN_TABS, canAny)
    return useTabRoute<PortfolioTab>(`/${slug}/carteira`, visible, requested, { legacyParam: "aba" })
}

/**
 * Filtros da aba Minha carteira. "Da equipe" só para quem pode (senão volta para "Minha") e o
 * vendedor só vale na equipe.
 */
export function usePortfolioFilters(canSeeTeam: boolean, garimpeiro = false) {
    const [values, setValues, reset] = useUrlFilters(DEFAULT_PORTFOLIO_FILTERS, PORTFOLIO_SCHEMA)
    const filters = useMemo<PortfolioFilters>(() => {
        const visao = canSeeTeam ? values.visao : "minha"
        // Classe e recompra só valem com o Agente Garimpeiro ligado.
        return { ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [], classe: garimpeiro ? values.classe : [], recompra: garimpeiro ? values.recompra : [] }
    }, [canSeeTeam, values, garimpeiro])
    return { filters, setFilters: setValues, reset }
}

export function useBolsaoTabFilters() {
    const [filters, setFilters, reset] = useUrlFilters(DEFAULT_BOLSAO_TAB_FILTERS, BOLSAO_SCHEMA)
    return { filters, setFilters, reset }
}
