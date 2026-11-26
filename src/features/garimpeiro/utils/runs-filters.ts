import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/url-filters"
import { RUN_STATUSES, type GarimpeiroRunStatus } from "../constants"

/** Filtros do histórico de execuções na URL (`?status=&empresa=&pagina=`, padrões omitidos). Módulo PURO. */
export interface RunsFilters {
    status: GarimpeiroRunStatus | ""
    empresa: string
    pagina: string
}

export const DEFAULT_RUNS_FILTERS: RunsFilters = { status: "", empresa: "", pagina: "" }

export const RUNS_FILTER_SCHEMA: UrlFilterSchema<RunsFilters> = {
    status: urlFilterCodecs.string<GarimpeiroRunStatus | "">(["", ...RUN_STATUSES]),
    empresa: urlFilterCodecs.string(),
    pagina: urlFilterCodecs.string(),
}

export const pageOf = (filters: RunsFilters) => Math.max(1, Number(filters.pagina) || 1)
