import { Types } from "mongoose"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { dbConnect } from "@/lib/db"
import { WhatsAppNumber, type IWhatsAppNumber, type WhatsAppNumberStatus } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import { DomainError } from "@/lib/auth/company-route"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NUMBER_EVENT, WHATSAPP_NUMBER_INACTIVE, WHATSAPP_NUMBER_INACTIVE_MESSAGE } from "../constants"
import { publishWhatsAppEvent } from "../realtime"

/**
 * Credenciais de um número da empresa — SOMENTE servidor. A empresa tem vários números (ZC-37): o
 * envio sempre informa qual (`whatsappNumberId` da conversa, da campanha ou da configuração do envio),
 * e a credencial só é devolvida se o número for da empresa. Segredo que não decifra (chave trocada) =
 * número inutilizável: devolve `null` com aviso no log.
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
    ativo: boolean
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
            ativo: doc.ativo !== false,
        }
    } catch (error) {
        loggerFor({ companyId: String(doc.companyId) }).warn({ err: error }, "[whatsapp] Segredo do número não pôde ser decifrado")
        return null
    }
}

/** Documento de um número da empresa (`null` se não existe ou é de outra empresa). */
export async function findCompanyNumberDoc(companyId: string, numberId: string | null | undefined): Promise<IWhatsAppNumber | null> {
    if (!numberId || !Types.ObjectId.isValid(companyId) || !Types.ObjectId.isValid(numberId)) return null
    await dbConnect()
    return (await WhatsAppNumber.findOne({ _id: new Types.ObjectId(numberId), companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
}

/** Credenciais de um número da empresa (ativo ou não; quem envia confere `ativo`). */
export async function loadNumber(companyId: string, numberId: string | null | undefined): Promise<NumberCredentials | null> {
    const doc = await findCompanyNumberDoc(companyId, numberId)
    return doc ? credentialsOf(doc) : null
}

export type NumberResolution =
    | { ok: true; number: NumberCredentials }
    | { ok: false; reason: "not_configured" | "inactive" | "required" | "not_found" }

/**
 * Número de um envio ou de uma tela: o informado (da empresa e ativo) ou, sem número informado, o único ativo da
 * empresa. Com mais de um ativo e nenhum informado, `required` (quem chama pede a escolha).
 */
export async function resolveCompanyNumber(companyId: string, numberId?: string | null): Promise<NumberResolution> {
    if (numberId) {
        const doc = await findCompanyNumberDoc(companyId, numberId)
        if (!doc) return { ok: false, reason: "not_found" }
        if (doc.ativo === false) return { ok: false, reason: "inactive" }
        const number = credentialsOf(doc)
        return number ? { ok: true, number } : { ok: false, reason: "not_configured" }
    }
    const active = await listActiveNumbers(companyId)
    if (active.length === 0) return { ok: false, reason: "not_configured" }
    if (active.length > 1) return { ok: false, reason: "required" }
    const number = credentialsOf(active[0])
    return number ? { ok: true, number } : { ok: false, reason: "not_configured" }
}

export const WHATSAPP_NUMBER_REQUIRED = "WHATSAPP_NUMBER_REQUIRED"

/** `resolveCompanyNumber` que lança o erro de domínio de cada motivo (telas e rotas). */
export async function requireCompanyNumber(companyId: string, numberId?: string | null): Promise<NumberCredentials> {
    const resolution = await resolveCompanyNumber(companyId, numberId)
    if (resolution.ok) return resolution.number
    if (resolution.reason === "not_found") throw new DomainError(404, "Número de WhatsApp não encontrado", "NUMBER_NOT_FOUND")
    if (resolution.reason === "inactive") throw new DomainError(409, WHATSAPP_NUMBER_INACTIVE_MESSAGE, WHATSAPP_NUMBER_INACTIVE)
    if (resolution.reason === "required") throw new DomainError(422, "Escolha o número de WhatsApp.", WHATSAPP_NUMBER_REQUIRED)
    throw new DomainError(409, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
}

/** Números ativos da empresa, do mais antigo para o mais novo. */
export async function listActiveNumbers(companyId: string): Promise<IWhatsAppNumber[]> {
    if (!Types.ObjectId.isValid(companyId)) return []
    await dbConnect()
    return (await WhatsAppNumber.find({ companyId: new Types.ObjectId(companyId), ativo: { $ne: false } }).sort({ createdAt: 1 }).lean()) as IWhatsAppNumber[]
}

/** Atualiza a situação do número (erro de credencial no envio, evento de conta) e avisa as telas. */
export async function setNumberStatus(numberId: string, companyId: string, situacao: WhatsAppNumberStatus, motivo: string | null): Promise<void> {
    const updated = await WhatsAppNumber.updateOne({ _id: new Types.ObjectId(numberId), situacao: { $ne: situacao } }, { $set: { situacao, situacaoMotivo: motivo } })
    if (updated.modifiedCount === 0) return
    loggerFor({ companyId }).warn({ situacao, numberId }, "[whatsapp] Situação do número alterada")
    await publishWhatsAppEvent(companyId, WHATSAPP_NUMBER_EVENT, { numberId, acao: "atualizado" })
}
