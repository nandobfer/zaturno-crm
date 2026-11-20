/**
 * Tradução do escopo resolvido (`@nandobfer/perfix`) em filtro MongoDB.
 *
 * Cada recurso informa qual campo representa cada escopo (ex.: `carteira` é `responsavelId`
 * em leads/conversas e `vendedorId` em clientes). Escopo vazio ⇒ filtro impossível.
 */

import { Types } from "mongoose"
import type { ScopeResult, ScopeValue } from "@nandobfer/perfix"
import type { ScopeName } from "./scopes"

export type ScopeFieldMap = Partial<Record<ScopeName, string>>

/** Filtro que nunca casa (escopo vazio ou sem permissão). */
export const IMPOSSIBLE_FILTER = { _id: { $in: [] as Types.ObjectId[] } } as const

function toObjectIdOrNull(value: ScopeValue): Types.ObjectId | null {
    if (value === null) return null
    return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null
}

/**
 * Filtro Mongo para o escopo. Dimensões `global` não geram condição; dimensões `values`
 * geram `{ campo: { $in: [...] } }` (inclui `null` quando o valor é "sem responsável").
 */
export function scopeToMongoFilter(
    scope: ScopeResult<ScopeName>,
    fields: ScopeFieldMap,
): Record<string, unknown> {
    if (!scope.allowed) return { ...IMPOSSIBLE_FILTER }

    const filter: Record<string, unknown> = {}
    for (const [name, dim] of Object.entries(scope.dimensions) as [ScopeName, NonNullable<(typeof scope.dimensions)[ScopeName]>][]) {
        if (dim.kind === "global") continue
        const field = fields[name]
        if (!field) continue
        if (dim.values.length === 0) return { ...IMPOSSIBLE_FILTER }
        const values = dim.values
            .map(toObjectIdOrNull)
            .filter((value, index) => value !== null || dim.values[index] === null)
        filter[field] = { $in: values }
    }
    return filter
}
