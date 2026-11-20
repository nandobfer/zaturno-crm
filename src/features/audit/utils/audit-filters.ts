import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { AUDIT_ACTIONS } from "../constants"

export interface AuditLogFiltersValues {
    de: string
    ate: string
    usuarios: string[]
    acoes: AcaoAuditoria[]
    entidades: string[]
    empresas: string[]
}

export const DEFAULT_AUDIT_LOG_FILTERS: AuditLogFiltersValues = { de: "", ate: "", usuarios: [], acoes: [], entidades: [], empresas: [] }

export const AUDIT_LOG_FILTER_SCHEMA: UrlFilterSchema<AuditLogFiltersValues> = {
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
    usuarios: urlFilterCodecs.strings(),
    acoes: urlFilterCodecs.strings(AUDIT_ACTIONS),
    entidades: urlFilterCodecs.strings(),
    empresas: urlFilterCodecs.strings(),
}

export function hasAuditFilters(filters: AuditLogFiltersValues): boolean {
    return Boolean(filters.de || filters.ate) || filters.usuarios.length + filters.acoes.length + filters.entidades.length + filters.empresas.length > 0
}
