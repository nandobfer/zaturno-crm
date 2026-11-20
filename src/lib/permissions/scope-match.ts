/**
 * Escopo resolvido avaliado em memória — o par de `scopeToMongoFilter` para dados já carregados
 * (ex.: linhas por cliente do relatório da campanha). Mesmas regras: dimensão `global` não
 * restringe; lista vazia não casa nada; `null` casa "sem responsável" quando o escopo o inclui.
 */

import type { ScopeResult } from "@nandobfer/perfix"
import type { ScopeName } from "./scopes"
import type { ScopeFieldMap } from "./scope-query"

export function scopeMatcher<T extends object>(scope: ScopeResult<ScopeName>, fields: ScopeFieldMap): (item: T) => boolean {
    if (!scope.allowed) return () => false
    const checks: Array<(item: T) => boolean> = []
    for (const [name, dim] of Object.entries(scope.dimensions) as [ScopeName, NonNullable<(typeof scope.dimensions)[ScopeName]>][]) {
        if (dim.kind === "global") continue
        const field = fields[name]
        if (!field) continue
        const allowed = new Set(dim.values.map((value) => (value === null ? null : String(value))))
        checks.push((item) => {
            const value = (item as Record<string, unknown>)[field]
            return allowed.has(value === null || value === undefined ? null : String(value))
        })
    }
    return (item) => checks.every((check) => check(item))
}

/** Valores da dimensão quando restrita; `null` quando global (sem restrição). */
export function restrictedValues(scope: ScopeResult<ScopeName>, name: ScopeName): string[] | null {
    if (!scope.allowed) return []
    const dim = scope.dimensions[name]
    if (!dim || dim.kind === "global") return null
    return dim.values.filter((value): value is string => typeof value === "string")
}
