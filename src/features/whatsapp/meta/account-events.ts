import { WhatsAppNumber, type IWhatsAppNumber, type WhatsAppNumberStatus } from "@/lib/db/models/WhatsAppNumber"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { integrationDebug } from "@/lib/integrations/debug"
import { WHATSAPP_NUMBER_EVENT } from "../constants"
import type { AccountEvent } from "./webhook-parser"

/**
 * Eventos de conta e de número da Meta → Situação/qualidade/limite dos cadastros da WABA
 * (`account_update` com restrição, `account_review_update`, `phone_number_quality_update`,
 * `business_capability_update`). Nunca lança.
 */

const BLOCKING_RESTRICTIONS = ["RESTRICTED_ADD_PHONE_NUMBER_ACTION", "RESTRICTED_BIZ_INITIATED_MESSAGING", "RESTRICTED_CUSTOMER_INITIATED_MESSAGING"]
const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "")
const dbg = integrationDebug("meta")

interface Change {
    filter: Record<string, unknown>
    $set: Partial<Pick<IWhatsAppNumber, "situacao" | "situacaoMotivo" | "qualidade" | "limiteTier" | "podeEnviar">> & { limiteFonte?: "numero" }
}

export function accountChangeOf(event: AccountEvent): Change | null {
    const value = event.value
    const waba = { wabaId: event.wabaId }
    if (event.field === "account_update") {
        const name = String(value.event ?? "")
        if (name === "ACCOUNT_RESTRICTION") {
            const restrictions = Array.isArray(value.restriction_info) ? (value.restriction_info as Array<{ restriction_type?: string }>) : []
            if (!restrictions.some((item) => BLOCKING_RESTRICTIONS.includes(item.restriction_type ?? ""))) return null
            return { filter: waba, $set: { situacao: "restrita", situacaoMotivo: "Conta com restrição de envio na Meta", podeEnviar: false } }
        }
        if (name === "DISABLED_UPDATE" || name === "ACCOUNT_VIOLATION" || name === "ACCOUNT_DELETED") return { filter: waba, $set: { situacao: "restrita", situacaoMotivo: `Conta na Meta: ${name}` } }
        return null
    }
    if (event.field === "account_review_update") {
        const decision = String(value.decision ?? "").toUpperCase()
        const map: Record<string, WhatsAppNumberStatus> = { APPROVED: "conectada", REJECTED: "restrita", PENDING: "em_analise", DEFERRED: "em_analise" }
        const situacao = map[decision]
        return situacao ? { filter: waba, $set: { situacao, situacaoMotivo: situacao === "restrita" ? "Análise da conta recusada pela Meta" : null } } : null
    }
    if (event.field === "phone_number_quality_update") {
        const phone = digits(value.display_phone_number)
        if (!phone) return null
        const name = String(value.event ?? "").toUpperCase()
        const $set: Change["$set"] = {}
        if (name === "FLAGGED") $set.qualidade = "RED"
        if (name === "UNFLAGGED") $set.qualidade = "GREEN"
        const limit = typeof value.current_limit === "string" ? value.current_limit : null
        if (limit) {
            $set.limiteTier = limit
            $set.limiteFonte = "numero"
        }
        return Object.keys($set).length ? { filter: { ...waba, displayPhoneDigits: phone }, $set } : null
    }
    return null
}

export async function applyAccountEvents(events: readonly AccountEvent[]): Promise<number> {
    let applied = 0
    for (const event of events) {
        const change = accountChangeOf(event)
        if (!change) continue
        const { displayPhoneDigits, ...filter } = change.filter as { displayPhoneDigits?: string } & Record<string, unknown>
        const rows = (await WhatsAppNumber.find(filter).select({ _id: 1, companyId: 1, displayPhoneNumber: 1 }).lean()) as Array<Pick<IWhatsAppNumber, "_id" | "companyId" | "displayPhoneNumber">>
        const targets = displayPhoneDigits ? rows.filter((row) => digits(row.displayPhoneNumber) === displayPhoneDigits) : rows
        if (targets.length === 0) continue
        await WhatsAppNumber.updateMany({ _id: { $in: targets.map((row) => row._id) } }, { $set: change.$set })
        for (const row of targets) await publishCompanyEvent({ companyId: String(row.companyId), filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { acao: "atualizado" } })
        dbg.info(`Evento de conta ${event.field} aplicado em ${targets.length} cadastro(s)`)
        applied += targets.length
    }
    return applied
}
