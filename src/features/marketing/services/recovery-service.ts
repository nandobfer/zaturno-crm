import type { Types } from "mongoose"
import type { IContact } from "@/lib/db/models/Contact"
import { Message, type IMessage, type MessageMarketing } from "@/lib/db/models/Message"
import { observeOrigin, observeOriginRecovery, type OriginAbsence } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import { applyInboundReply, onInboundMessage, type ClaimReusedLead } from "@/features/funnel/services/lead-automation"
import { IDENTIFIED_ORIGIN_CLASSES, type OriginClass } from "../constants"
import { redeemReference } from "../sites/services/whatsapp-reference-redemption"
import { isKnownOrigin } from "../utils/origin"
import { associateOrigin } from "./attribution-service"

/**
 * Oportunidade e origem da mensagem recebida, em dois passos gravados na mensagem (`IMessage.marketing`):
 * `settleOpportunity` resolve o lead (parte do recebimento: falha aqui segura a etapa do encaminhamento, que retoma) e
 * `settleOrigin` associa a origem (falha aqui nunca atrapalha o atendimento: a rotina de Marketing retoma sozinha).
 */
export const MAX_ORIGIN_ATTEMPTS = 20
const PENDING_MIN_AGE_MS = 60_000
const BATCH = 100
/** Encerrada, a mensagem não guarda cópia da origem: o que podia ficar está na jornada, com prazo próprio. */
const DONE = { "marketing.estado": "feito", "marketing.origem": null, "marketing.evidencia": null, "marketing.referencia": null }

type InboundMessage = Pick<IMessage, "_id" | "companyId" | "enviadaEm" | "marketing">

/**
 * Resolve a oportunidade uma vez só. O lead reutilizado é gravado na mensagem antes de receber a resposta: se o processo
 * cair no meio, a retomada continua nele, mesmo encerrado e com outro em andamento. `skip` = a mensagem não cria lead (descadastro).
 */
export async function settleOpportunity(message: InboundMessage, contact: Pick<IContact, "_id" | "clientId" | "filialId" | "optOutEm"> | null, options: { skip: boolean }): Promise<void> {
    const { marketing } = message
    if (!marketing || marketing.estado === "feito" || marketing.resolvida) return
    const where = { _id: message._id, companyId: message.companyId }
    if (options.skip || !contact) {
        await Message.updateOne(where, { $set: { ...DONE, "marketing.resolvida": true } })
        return
    }
    const companyId = String(message.companyId)
    if (marketing.leadId) {
        await applyInboundReply(companyId, marketing.leadId, message.enviadaEm)
        await Message.updateOne(where, { $set: { "marketing.resolvida": true } })
        return
    }
    let reused = false
    const claimReused: ClaimReusedLead = async (lead) => {
        const claimed = await Message.updateOne({ ...where, "marketing.resolvida": false, "marketing.leadId": null }, { $set: { "marketing.leadId": lead._id } })
        reused = true
        if (claimed.modifiedCount > 0) return lead._id
        const current = (await Message.findOne(where).select("marketing").lean()) as Pick<IMessage, "marketing"> | null
        return current?.marketing?.leadId ?? lead._id
    }
    const { lead, created } = await onInboundMessage(companyId, contact, message.enviadaEm, message._id, claimReused)
    // O reutilizado já está gravado (e uma mescla pode tê-lo trocado desde então): aqui só conclui.
    await Message.updateOne(where, { $set: { "marketing.resolvida": true, ...(reused ? {} : { "marketing.leadId": lead?._id ?? null, "marketing.criado": created }) } })
}

/** Por que a oportunidade ficou sem origem identificada (`null` = identificada). */
function absenceReason(marketing: MessageMarketing, classe: OriginClass | null): OriginAbsence | null {
    if (classe && IDENTIFIED_ORIGIN_CLASSES.includes(classe)) return null
    if (!marketing.origem) return "coleta_desligada"
    if (classe === "restrita") return "sem_autorizacao"
    if (classe === "anunciante_nao_confirmado") return "anunciante_nao_confirmado"
    return classe === "nao_confirmada" ? "nao_confirmada" : "sem_metadados"
}

/** Associa e encerra a pendência. Só quem encerra conta na telemetria, então reentrega e rotina não contam duas vezes. */
export async function settleOrigin(messageId: Types.ObjectId, companyId: Types.ObjectId, options: { recovering?: boolean; now?: Date } = {}): Promise<boolean> {
    const now = options.now ?? new Date()
    const where = { _id: messageId, companyId, "marketing.estado": "pendente" as const, "marketing.resolvida": true }
    try {
        const message = (await Message.findOne(where).lean()) as IMessage | null
        if (!message?.marketing) return true
        const nativa = await associateOrigin({ ...message, marketing: message.marketing }, now)
        // A referência do site (ZC-97) vem depois: a origem confirmada pela Meta continua sendo a aquisição.
        const vinculada = message.marketing.referencia && message.marketing.leadId ? await redeemReference(message, nativa, now) : false
        const classe: OriginClass | null = vinculada && !(nativa && isKnownOrigin(nativa)) ? "campanha_site" : nativa
        const result = await Message.updateOne(where, { $set: DONE })
        if (result?.modifiedCount) {
            if (message.marketing.criado) observeOrigin(absenceReason(message.marketing, classe), message.recebidaEm ?? message.enviadaEm)
            if (options.recovering) observeOriginRecovery("success", message.recebidaEm ?? message.enviadaEm)
        }
        return true
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error, messageId: String(messageId) }, "[marketing] Associação da origem pendente: a rotina retoma")
        const failed = (await Message.findOneAndUpdate(where, { $inc: { "marketing.tentativas": 1 } }, { returnDocument: "after" })
            .lean()
            .catch(() => null)) as IMessage | null
        if (options.recovering && failed) observeOriginRecovery("error", failed.recebidaEm ?? failed.enviadaEm)
        if (failed?.marketing && failed.marketing.tentativas >= MAX_ORIGIN_ATTEMPTS) {
            const closed = await Message.updateOne(where, { $set: DONE }).catch(() => null)
            if (closed?.modifiedCount && failed.marketing.criado) observeOrigin("falha", failed.recebidaEm ?? failed.enviadaEm)
            loggerFor({ companyId: String(companyId), module: "marketing" }).error({ messageId: String(messageId) }, "[marketing] Associação da origem abandonada depois de várias tentativas")
        }
        return false
    }
}

/** Retoma as associações paradas há mais de um minuto, mesmo com o encaminhamento do atendimento já concluído. */
export async function recoverPendingOrigins(now = new Date()): Promise<{ concluidas: number; pendentes: number }> {
    const rows = (await Message.find({ "marketing.estado": "pendente", "marketing.resolvida": true, recebidaEm: { $lte: new Date(now.getTime() - PENDING_MIN_AGE_MS) } })
        .sort({ "marketing.tentativas": 1, recebidaEm: 1 })
        .limit(BATCH)
        .select("_id companyId")
        .lean()) as Array<Pick<IMessage, "_id" | "companyId">>
    let concluidas = 0
    for (const row of rows) if (await settleOrigin(row._id, row.companyId, { recovering: true, now })) concluidas += 1
    return { concluidas, pendentes: rows.length - concluidas }
}
