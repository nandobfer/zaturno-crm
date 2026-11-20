import { z } from "zod"
import { LIST_TYPES, type CustomFieldType } from "./constants"
import type { CustomFieldDto } from "./types"

/**
 * Filtro por campo personalizado na lista de clientes (ADR 0002, fase 4): formato da URL e
 * consulta no Mongo. Módulo puro.
 * - `opcoes`: lista/lista múltipla — o cliente tem alguma das opções;
 * - `sim_nao`: sim (`true`) ou não (`false`: tudo que não é sim);
 * - `faixa`: número/moeda (`min`/`max` numéricos) ou data (`yyyy-MM-dd`), inclusivos;
 * - `preenchido`: texto — preenchido (`true`) ou vazio (`false`).
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
const bound = z.union([z.number().finite(), day]).nullable().optional()

export const customFieldFilterSchema = z.discriminatedUnion("tipo", [
    z.object({ chave: z.string().min(1), tipo: z.literal("opcoes"), valores: z.array(z.string().trim().min(1)).min(1).max(100) }),
    z.object({ chave: z.string().min(1), tipo: z.literal("sim_nao"), valor: z.boolean() }),
    z.object({ chave: z.string().min(1), tipo: z.literal("faixa"), min: bound, max: bound }),
    z.object({ chave: z.string().min(1), tipo: z.literal("preenchido"), valor: z.boolean() }),
])
export type CustomFieldFilter = z.infer<typeof customFieldFilterSchema>
export type CustomFieldFilterKind = CustomFieldFilter["tipo"]

export function filterKindFor(tipo: CustomFieldType): CustomFieldFilterKind {
    if (LIST_TYPES.includes(tipo)) return "opcoes"
    if (tipo === "sim_nao") return "sim_nao"
    if (tipo === "texto") return "preenchido"
    return "faixa"
}

/** O filtro serve para o campo (tipo certo, faixa com algum limite)? Filtro vazio não restringe nada. */
export function isActiveFilter(def: Pick<CustomFieldDto, "tipo">, filter: CustomFieldFilter): boolean {
    if (filter.tipo !== filterKindFor(def.tipo)) return false
    if (filter.tipo === "faixa") return filter.min != null || filter.max != null
    return true
}

// ---------------------------------------------------------------------------------------------
// URL: `campos=chave~in~A|B,chave~sn~1,chave~fx~10~20,chave~pr~0` (valores com encodeURIComponent)
// ---------------------------------------------------------------------------------------------

// `~` é o separador do formato: `encodeURIComponent` não o codifica.
const enc = (value: string | number) => encodeURIComponent(String(value)).replace(/~/g, "%7E")
const dec = (value: string): string | null => {
    try {
        return decodeURIComponent(value)
    } catch {
        return null
    }
}

export function encodeFieldFilter(filter: CustomFieldFilter): string {
    switch (filter.tipo) {
        case "opcoes":
            return `${filter.chave}~in~${filter.valores.map(enc).join("|")}`
        case "sim_nao":
            return `${filter.chave}~sn~${filter.valor ? 1 : 0}`
        case "preenchido":
            return `${filter.chave}~pr~${filter.valor ? 1 : 0}`
        case "faixa":
            return `${filter.chave}~fx~${filter.min ?? ""}~${filter.max ?? ""}`
    }
}

const parseBound = (raw: string | undefined) => (!raw ? null : /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : Number.isFinite(Number(raw)) ? Number(raw) : null)

export function decodeFieldFilter(text: string): CustomFieldFilter | null {
    const [chave, kind, ...rest] = text.split("~")
    if (!chave) return null
    if (kind === "in") {
        const decoded = (rest[0] ?? "").split("|").map(dec)
        // `%` malformado = filtro inválido (não erro do servidor).
        if (decoded.some((item) => item === null)) return null
        const valores = (decoded as string[]).filter(Boolean)
        return valores.length ? { chave, tipo: "opcoes", valores } : null
    }
    if (kind === "sn") return { chave, tipo: "sim_nao", valor: rest[0] === "1" }
    if (kind === "pr") return { chave, tipo: "preenchido", valor: rest[0] === "1" }
    if (kind === "fx") return { chave, tipo: "faixa", min: parseBound(rest[0]), max: parseBound(rest[1]) }
    return null
}

// ---------------------------------------------------------------------------------------------
// Aplicação
// ---------------------------------------------------------------------------------------------

/** Condição do Mongo para a lista de clientes (`campos.{chave}`). */
export function fieldFilterQuery(filter: CustomFieldFilter): Record<string, unknown> {
    const path = `campos.${filter.chave}`
    switch (filter.tipo) {
        case "opcoes":
            return { [path]: { $in: filter.valores } }
        case "sim_nao":
            return filter.valor ? { [path]: true } : { [path]: { $ne: true } }
        case "preenchido":
            return filter.valor ? { [path]: { $nin: [null, ""] } } : { [path]: { $in: [null, ""] } }
        case "faixa": {
            const range: Record<string, unknown> = {}
            if (filter.min != null) range.$gte = filter.min
            if (filter.max != null) range.$lte = filter.max
            return { [path]: range }
        }
    }
}

/**
 * Filtros da URL que ainda valem para quem vê a lista: campo visível, marcado "Filtro na lista" e filtro
 * do tipo certo. Um filtro antigo (campo arquivado, desmarcado ou sem permissão) sai, sem derrubar a lista.
 */
export function validFieldFilters(raw: readonly string[], defs: readonly Pick<CustomFieldDto, "chave" | "tipo" | "usos">[]): string[] {
    return raw.filter((text) => {
        const filter = decodeFieldFilter(text)
        const def = filter ? defs.find((item) => item.chave === filter.chave && item.usos.filtro) : undefined
        return Boolean(filter && def && isActiveFilter(def, filter))
    })
}
