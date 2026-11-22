import { CustomField } from "@/lib/db/models/CustomField"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { normalizeText } from "@/lib/constants/ufs"
import { CUSTOM_FIELDS_EVENT, CUSTOM_FIELD_LIMITS, LIST_TYPES } from "@/features/custom-fields/constants"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { CustomFieldDto, CustomFieldValue, CustomFieldValues } from "@/features/custom-fields/types"

/**
 * Campos personalizados que chegam pela FONTE dona dos clientes: só os campos
 * "preenchidos pela fonte" da empresa. Lista da fonte ganha sozinha as opções novas que chegam
 * (opções só crescem); valor fora do tipo vira item ignorado com o motivo.
 */

/** Campos ativos "da fonte" do cliente. */
export async function sourceCustomFields(companyId: string): Promise<CustomFieldDto[]> {
    return (await getActiveCustomFields(companyId, "clientes")).filter((def) => def.preenchidoPor === "fonte")
}

const asStrings = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim())

/** Acrescenta às listas da fonte as opções novas do lote (até o limite); devolve as definições atualizadas. */
export interface SourceListOptionsPlan {
    /** Definições já com as opções novas (para validar o lote). */
    defs: CustomFieldDto[]
    /** Opções novas por campo, ainda não gravadas. */
    added: Array<{ def: CustomFieldDto; opcoes: string[] }>
}

/** Calcula as opções novas das listas do lote, sem gravar nada (a gravação é `saveSourceListOptions`). */
export function planSourceListOptions(defs: CustomFieldDto[], batch: ReadonlyArray<Record<string, unknown>>): SourceListOptionsPlan {
    const next: CustomFieldDto[] = []
    const added: SourceListOptionsPlan["added"] = []
    for (const def of defs) {
        if (!LIST_TYPES.includes(def.tipo)) {
            next.push(def)
            continue
        }
        const known = new Set(def.opcoes.map(normalizeText))
        const opcoes: string[] = []
        for (const values of batch) {
            for (const option of asStrings(values[def.chave])) {
                const key = normalizeText(option)
                if (known.has(key) || def.opcoes.length + opcoes.length >= CUSTOM_FIELD_LIMITS.opcoes) continue
                known.add(key)
                opcoes.push(option)
            }
        }
        if (opcoes.length) added.push({ def, opcoes })
        next.push({ ...def, opcoes: [...def.opcoes, ...opcoes] })
    }
    return { defs: next, added }
}

/** Grava as opções novas calculadas por `planSourceListOptions` e avisa as telas. */
export async function saveSourceListOptions(companyId: string, plan: SourceListOptionsPlan): Promise<void> {
    for (const { def, opcoes } of plan.added) {
        await CustomField.updateOne({ _id: def.id, companyId }, { $push: { opcoes: { $each: opcoes } } })
        loggerFor({ companyId }).info({ campo: def.chave, opcoes: opcoes.length }, "[fontes] Opções novas no campo da fonte")
    }
    if (plan.added.length) await publishCompanyEvent({ companyId, filialId: null, event: CUSTOM_FIELDS_EVENT, payload: { entidade: "clientes" } })
}

/**
 * Valida os campos de UM item da fonte: `{ values }` normalizados ou `{ motivo }` (item ignorado).
 * Segue mínimo 0, teto e casas decimais.
 */
export function sourceFieldValues(defs: readonly CustomFieldDto[], raw: unknown): { values: CustomFieldValues } | { motivo: string } {
    if (raw === undefined) return { values: {} }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { motivo: "campos inválidos" }
    const parsed = buildCustomFieldValuesSchema(defs).safeParse(raw)
    if (parsed.success) return { values: parsed.data }
    const [chave, mensagem] = Object.entries(customFieldIssues(parsed.error))[0] ?? ["campos", "campos inválidos"]
    // Chave que existe mas é das pessoas não é "desconhecida": a fonte não preenche esse campo.
    return { motivo: mensagem.startsWith("Campo desconhecido") ? `campo ${chave} não é preenchido pela fonte` : mensagem }
}

/** `$set` dos campos que mudaram (`campos.{chave}`), comparando com o gravado. */
export function changedCustomFields(current: CustomFieldValues | null | undefined, values: CustomFieldValues): Record<string, CustomFieldValue> {
    const set: Record<string, CustomFieldValue> = {}
    for (const [chave, value] of Object.entries(values)) {
        if (JSON.stringify(current?.[chave] ?? null) !== JSON.stringify(value)) set[`campos.${chave}`] = value
    }
    return set
}
