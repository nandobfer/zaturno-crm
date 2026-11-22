/**
 * Formato das ATRIBUIÇÕES do CRM guardadas no perfil (`users.atribuicao`, store do
 * `@nandobfer/perfix`): `{ roles: string[]; extra: { empresas: [{ companyId, filiais, regionais, cargos }] } }`.
 *
 * Módulo PURO (sem Mongo): usado pelo servidor, pelo script de bootstrap e pelos testes.
 */

import { parseAssignment, type Assignment } from "@nandobfer/perfix"

export interface CompanyLink {
    companyId: string
    filiais: string[]
    /** Regionais vinculadas: dão acesso a todas as filiais delas (expandidas no servidor). */
    regionais: string[]
    /**
     * Perfis NESTA empresa (ZC-17). Com algum perfil, eles SUBSTITUEM os perfis globais dentro da
     * empresa (permissões e escopos); ausente/vazio = valem os perfis globais. Só é gravado quando há perfil (os
     * vínculos sem perfil próprio continuam no formato de sempre).
     */
    cargos?: string[]
}

/** Vínculo como entra nos construtores (`regionais` opcional para vínculos antigos). */
export type CompanyLinkInput = Omit<CompanyLink, "regionais"> & { regionais?: string[] }

export interface CrmAssignmentExtra {
    empresas: CompanyLink[]
}

export type CrmAssignment = Assignment<CrmAssignmentExtra>

const OBJECT_ID = /^[a-f0-9]{24}$/

/** Valida o `extra`: ids inválidos e empresas repetidas são descartados (tira acesso, nunca dá). */
export function parseCrmExtra(value: unknown): CrmAssignmentExtra {
    const list = value && typeof value === "object" && Array.isArray((value as { empresas?: unknown }).empresas)
        ? ((value as { empresas: unknown[] }).empresas)
        : []
    const seen = new Set<string>()
    const empresas: CompanyLink[] = []
    for (const item of list) {
        if (!item || typeof item !== "object") continue
        const companyId = (item as { companyId?: unknown }).companyId
        if (typeof companyId !== "string" || !OBJECT_ID.test(companyId) || seen.has(companyId)) continue
        seen.add(companyId)
        const cargos = objectIds(item, "cargos")
        empresas.push({ companyId, filiais: objectIds(item, "filiais"), regionais: objectIds(item, "regionais"), ...(cargos.length ? { cargos } : {}) })
    }
    return { empresas }
}

function objectIds(item: object, key: "filiais" | "regionais" | "cargos"): string[] {
    const list = (item as Record<string, unknown>)[key]
    return Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === "string" && OBJECT_ID.test(id)))] : []
}

export function parseCrmAssignment(value: unknown): CrmAssignment {
    const parsed = parseAssignment<CrmAssignmentExtra>(value, parseCrmExtra)
    return { roles: parsed.roles, extra: parsed.extra ?? { empresas: [] } }
}

export function companyLinksOf(assignment: CrmAssignment | null | undefined): CompanyLink[] {
    return assignment?.extra?.empresas ?? []
}

export function buildCrmAssignment(roles: readonly string[], empresas: readonly CompanyLinkInput[]): CrmAssignment {
    return { roles: [...new Set(roles)], extra: parseCrmExtra({ empresas }) }
}
