"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { VISIBLE_VISIT_STATUSES, VISIT_RESULTS, VISIT_VIEWS, type VisibleVisitStatus, type VisitResult, type VisitView } from "../constants"
import type { VisitFilters } from "./useVisits"

/** Filtros da tela Visitas na URL (padrões omitidos). "Da equipe" só para quem pode; vendedor só na equipe. */
export interface VisitUrlFilters {
    visao: VisitView
    vendedor: string[]
    de: string
    ate: string
    resultado: VisitResult[]
    status: VisibleVisitStatus[]
}

export const DEFAULT_VISIT_FILTERS: VisitUrlFilters = { visao: "minha", vendedor: [], de: "", ate: "", resultado: [], status: [] }

const SCHEMA: UrlFilterSchema<VisitUrlFilters> = {
    visao: urlFilterCodecs.string(VISIT_VIEWS),
    vendedor: urlFilterCodecs.strings(),
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
    resultado: urlFilterCodecs.strings(VISIT_RESULTS),
    status: urlFilterCodecs.strings(VISIBLE_VISIT_STATUSES),
}

export function useVisitFilters(canSeeTeam: boolean) {
    const [values, setValues, reset] = useUrlFilters(DEFAULT_VISIT_FILTERS, SCHEMA)
    const filters = useMemo<VisitFilters>(() => {
        const visao = canSeeTeam ? values.visao : "minha"
        return { visao, vendedor: visao === "equipe" ? values.vendedor : [], de: values.de || undefined, ate: values.ate || undefined, resultado: values.resultado, status: values.status }
    }, [canSeeTeam, values])
    return { values, filters, setFilters: setValues, reset }
}
