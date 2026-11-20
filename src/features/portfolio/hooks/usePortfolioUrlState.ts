"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { CLIENT_BOLSAO_MOTIVOS, type ClientBolsaoMotivo } from "@/features/clients/utils/client-bolsao"
import { PORTFOLIO_ALERTS, PORTFOLIO_ORDERS, PORTFOLIO_TABS, PORTFOLIO_VIEWS, type PortfolioTab } from "../constants"
import type { PortfolioFilters } from "./usePortfolio"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"

/**
 * Estado da Minha carteira na URL (padrões omitidos): a aba e os filtros de cada aba. Os filtros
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

const TAB_DEFAULTS = { aba: "carteira" as PortfolioTab }
const TAB_SCHEMA: UrlFilterSchema<typeof TAB_DEFAULTS> = { aba: urlFilterCodecs.string(PORTFOLIO_TABS) }

/** Aba ativa; sem "Ver o Bolsão", um link com `aba=bolsao` abre na carteira. */
export function usePortfolioTab(canBolsao: boolean) {
    const [values, setValues] = useUrlFilters(TAB_DEFAULTS, TAB_SCHEMA)
    const tab: PortfolioTab = canBolsao ? values.aba : "carteira"
    return { tab, setTab: (aba: PortfolioTab) => setValues({ aba }) }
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
