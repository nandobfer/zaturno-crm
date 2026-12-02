import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WhatsAppNumber, type ICoexistence, type ICoexistenceSync, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NUMBER_EVENT } from "../constants"
import { graphRequest } from "../meta/graph-client"
import { publishWhatsAppEvent } from "../realtime"
import { COEXISTENCE_SYNC_WINDOW_MS } from "../numbers/constants"
import { decryptOrNull, toNumberDto } from "../numbers/number-service"
import type { WhatsAppNumberDto } from "../numbers/types"

/**
 * Coexistência (ZC-81): número conectado pelo Cadastro incorporado que continua no app WhatsApp Business. Depois de
 * gravar o número, o Zaturno pede à Meta a cópia dos contatos (`smb_app_state_sync`) e do histórico (`history`) do app
 * (`POST /{phone_number_id}/smb_app_data`). A Meta só aceita o pedido nas 24 h seguintes à conexão; os dados chegam
 * depois pelo webhook (`inbound/coexistence-sync-service.ts`). Falha no pedido não desfaz a conexão: vira aviso no
 * número com "Sincronizar de novo".
 */

export type SmbSyncType = "smb_app_state_sync" | "history"

type SyncField = "contatos" | "historico"
const SYNC_FIELDS: Array<{ field: SyncField; syncType: SmbSyncType }> = [
    { field: "contatos", syncType: "smb_app_state_sync" },
    { field: "historico", syncType: "history" },
]

/** Um pedido de sincronização. Nunca lança. */
export async function requestSmbAppData(phoneNumberId: string, accessToken: string, syncType: SmbSyncType): Promise<{ ok: true; requestId: string | null } | { ok: false; reason: string }> {
    const result = await graphRequest<{ request_id?: string }>(`${phoneNumberId}/smb_app_data`, {
        method: "POST",
        token: accessToken,
        json: { messaging_product: "whatsapp", sync_type: syncType },
        label: syncType === "history" ? "Pedir histórico do app" : "Pedir contatos do app",
    })
    if (result.ok) return { ok: true, requestId: typeof result.data.request_id === "string" ? result.data.request_id : null }
    return { ok: false, reason: `A Meta recusou o pedido de sincronização: ${result.error.details ?? result.error.message}` }
}

/** Pede contatos e histórico, nessa ordem, e devolve a situação de cada pedido (sem gravar). */
export async function requestCoexistenceSyncs(phoneNumberId: string, accessToken: string, now = new Date()): Promise<Pick<ICoexistence, "contatos" | "historico">> {
    const out: Pick<ICoexistence, "contatos" | "historico"> = { contatos: null, historico: null }
    for (const { field, syncType } of SYNC_FIELDS) {
        const result = await requestSmbAppData(phoneNumberId, accessToken, syncType)
        const sync: ICoexistenceSync = result.ok
            ? { situacao: "solicitada", requestId: result.requestId, motivo: null, progresso: null, atualizadoEm: now }
            : { situacao: "falhou", requestId: null, motivo: result.reason, progresso: null, atualizadoEm: now }
        out[field] = sync
    }
    return out
}

/** Pede a sincronização para um número já gravado e grava a situação. Devolve o número atualizado. */
export async function syncCoexistenceOfNumber(number: IWhatsAppNumber, now = new Date()): Promise<IWhatsAppNumber> {
    const accessToken = decryptOrNull(number.accessToken)
    const syncs: Pick<ICoexistence, "contatos" | "historico"> = accessToken
        ? await requestCoexistenceSyncs(number.phoneNumberId, accessToken, now)
        : {
              contatos: { situacao: "falhou", motivo: "O token do número não pôde ser lido: conecte o número de novo.", atualizadoEm: now },
              historico: { situacao: "falhou", motivo: "O token do número não pôde ser lido: conecte o número de novo.", atualizadoEm: now },
          }
    const updated = (await WhatsAppNumber.findOneAndUpdate(
        { _id: number._id, companyId: number.companyId },
        { $set: { "coexistencia.contatos": syncs.contatos, "coexistencia.historico": syncs.historico } },
        { returnDocument: "after" },
    ).lean()) as IWhatsAppNumber | null
    const log = loggerFor({ companyId: String(number.companyId) })
    log.info({ numberId: String(number._id), contatos: syncs.contatos?.situacao, historico: syncs.historico?.situacao }, "[whatsapp] Sincronização da coexistência pedida")
    await publishWhatsAppEvent(String(number.companyId), WHATSAPP_NUMBER_EVENT, { numberId: String(number._id), acao: "atualizado" })
    return updated ?? number
}

/** "Sincronizar de novo" (`settings.whatsapp.edit`): só número em coexistência e dentro das 24 h da conexão. */
export async function requestCompanyCoexistenceSync(ctx: CompanyContext, numberId: string, now = new Date()): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para sincronizar o número de WhatsApp")
    if (!Types.ObjectId.isValid(numberId)) throw new DomainError(404, "Número não encontrado", "NUMBER_NOT_FOUND")
    await dbConnect()
    const number = (await WhatsAppNumber.findOne({ _id: new Types.ObjectId(numberId), companyId: new Types.ObjectId(ctx.companyId) }).lean()) as IWhatsAppNumber | null
    if (!number) throw new DomainError(404, "Número não encontrado", "NUMBER_NOT_FOUND")
    if (!number.coexistencia?.conectadoEm) throw new DomainError(409, "Este número não está conectado em coexistência com o app WhatsApp Business.", "NOT_COEXISTENCE")
    if (now.getTime() - new Date(number.coexistencia.conectadoEm).getTime() >= COEXISTENCE_SYNC_WINDOW_MS) {
        throw new DomainError(409, "A Meta só permite sincronizar nas 24 horas seguintes à conexão.", "COEXISTENCE_SYNC_EXPIRED")
    }
    return toNumberDto(await syncCoexistenceOfNumber(number, now))
}
