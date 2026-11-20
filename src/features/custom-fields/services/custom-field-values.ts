import { DomainError } from "@/lib/auth/company-route"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { CustomFieldEntity } from "../constants"
import { buildCustomFieldValuesSchema, customFieldIssues } from "../schemas"
import type { CustomFieldValue, CustomFieldValues } from "../types"
import { getActiveCustomFields } from "./custom-field-service"

export interface PreparedCustomFieldValues {
    /** `$set` pronto para o Mongo (`campos.{chave}`), só com o que mudou. */
    set: Record<string, CustomFieldValue>
    antes: Record<string, unknown>
    depois: Record<string, unknown>
}

interface PrepareInput {
    companyId: string
    entidade: CustomFieldEntity
    /** Valores gravados hoje (`registro.campos`); `null` no cadastro. */
    current: CustomFieldValues | null | undefined
    /** O que a pessoa mandou: só as chaves enviadas mudam; vazio limpa. */
    input: Record<string, unknown>
    /** Nome da fonte dona quando o registro veio dela: os campos "da fonte" ficam travados. */
    lockedSource: string | null
    /** Permissões de quem grava: campo com permissão própria (ex.: crédito) exige tê-la. */
    can?: (key: PermissionKey) => boolean
}

/**
 * Valores dos campos personalizados vindos da TELA (cadastro e edição): valida contra os campos
 * ativos da empresa (chave desconhecida → 422), recusa limpar campo obrigatório das pessoas e
 * recusa mudar campo da fonte em registro que veio da fonte dona (409 `SOURCE_MANAGED`).
 */
export async function prepareCustomFieldValues({ companyId, entidade, current, input, lockedSource, can }: PrepareInput): Promise<PreparedCustomFieldValues> {
    const defs = await getActiveCustomFields(companyId, entidade)
    const parsed = buildCustomFieldValuesSchema(defs).safeParse(input)
    if (!parsed.success) {
        const issues = customFieldIssues(parsed.error)
        throw new DomainError(422, Object.values(issues)[0] ?? "Valores inválidos", "CUSTOM_FIELDS_INVALID", { campos: issues })
    }
    const byKey = new Map(defs.map((def) => [def.chave, def]))
    const result: PreparedCustomFieldValues = { set: {}, antes: {}, depois: {} }
    for (const [chave, value] of Object.entries(parsed.data)) {
        const def = byKey.get(chave)!
        const before = current?.[chave] ?? null
        if (JSON.stringify(before) === JSON.stringify(value)) continue
        if (def.permissao && can && !can(def.permissao)) throw new DomainError(403, `Sem permissão para alterar ${def.rotulo}`, "FORBIDDEN", { campos: [chave] })
        if (def.preenchidoPor === "usuarios" && def.obrigatorio && value === null) {
            throw new DomainError(422, `Preencha ${def.rotulo}`, "CUSTOM_FIELDS_INVALID", { campos: { [chave]: `Preencha ${def.rotulo}` } })
        }
        if (lockedSource && def.preenchidoPor === "fonte") {
            throw new DomainError(409, `Cliente do ${lockedSource}: ${def.rotulo} é atualizado pela fonte`, "SOURCE_MANAGED", { campos: [chave] })
        }
        result.set[`campos.${chave}`] = value
        result.antes[chave] = before
        result.depois[chave] = value
    }
    return result
}
