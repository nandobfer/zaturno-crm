import { Types } from "mongoose"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { dbConnect } from "@/lib/db"
import { WhatsAppNumber, type IWhatsAppNumber, type WhatsAppNumberStatus } from "@/lib/db/models/WhatsAppNumber"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NUMBER_EVENT } from "../constants"

/**
 * Credenciais do número da empresa — SOMENTE servidor. `sendOutbound` resolve o número pelo
 * `companyId` do envio (nenhuma função de negócio escolhe canal). Segredo que não decifra (chave
 * trocada) = número inutilizável: devolve `null` com aviso no log.
 */

export interface NumberCredentials {
    id: string
    companyId: string
    wabaId: string
    phoneNumberId: string
    appId: string
    accessToken: string
    appSecret: string
    situacao: WhatsAppNumberStatus
    displayPhoneNumber: string | null
}

export function credentialsOf(doc: IWhatsAppNumber): NumberCredentials | null {
    try {
        return {
            id: String(doc._id),
            companyId: String(doc.companyId),
            wabaId: doc.wabaId,
            phoneNumberId: doc.phoneNumberId,
            appId: doc.appId,
            accessToken: decryptSecret(doc.accessToken),
            appSecret: decryptSecret(doc.appSecret),
            situacao: doc.situacao,
            displayPhoneNumber: doc.displayPhoneNumber,
        }
    } catch (error) {
        loggerFor({ companyId: String(doc.companyId) }).warn({ err: error }, "[whatsapp] Segredo do número não pôde ser decifrado")
        return null
    }
}

export async function loadCompanyNumber(companyId: string): Promise<NumberCredentials | null> {
    if (!Types.ObjectId.isValid(companyId)) return null
    await dbConnect()
    const doc = (await WhatsAppNumber.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
    return doc ? credentialsOf(doc) : null
}

/** Atualiza a situação do número (erro de credencial no envio, evento de conta) e avisa as telas. */
export async function setNumberStatus(numberId: string, companyId: string, situacao: WhatsAppNumberStatus, motivo: string | null): Promise<void> {
    const updated = await WhatsAppNumber.updateOne({ _id: new Types.ObjectId(numberId), situacao: { $ne: situacao } }, { $set: { situacao, situacaoMotivo: motivo } })
    if (updated.modifiedCount === 0) return
    loggerFor({ companyId }).warn({ situacao }, "[whatsapp] Situação do número alterada")
    await publishCompanyEvent({ companyId, filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { situacao } })
}
