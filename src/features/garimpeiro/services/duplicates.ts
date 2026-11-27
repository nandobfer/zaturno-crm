import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { Lead } from "@/lib/db/models/Lead"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { normalizeDocument } from "@/features/clients/utils/document"
import { normalizePhone } from "@/features/clients/utils/phone"
import { prospectKey } from "../utils/scoring"
import { reasonTexts } from "./reason-service"

/**
 * Duplicidade de uma candidata do Agente Garimpeiro (ZC-50), conferida no servidor (o agente pergunta e o cadastro
 * confere de novo): já processada (`garimpeiro_prospects`), documento ou celular de um cliente da empresa, nome igual
 * ao de um cliente ou lead em andamento do cliente. Empresa já desqualificada (cliente barrado ou candidata descartada
 * por motivo, ZC-66) devolve o motivo. Devolve o motivo legível ou `null`.
 */
export interface DuplicateQuery {
    nome: string
    site?: string | null
    cnpj?: string | null
    whatsapp?: string | null
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

type ClientHit = { _id: Types.ObjectId; garimpagem?: { barrada?: { motivoId: Types.ObjectId } | null } | null } | null
const CLIENT_HIT_FIELDS = "_id garimpagem.barrada"

/** Cliente desqualificado (ZC-66): a mensagem diz o motivo, para o agente reconhecer empresas parecidas. */
async function barredMessage(companyId: string, client: ClientHit): Promise<string | null> {
    const motivoId = client?.garimpagem?.barrada?.motivoId
    if (!motivoId) return null
    const texto = (await reasonTexts(companyId, [String(motivoId)])).get(String(motivoId))
    return `Empresa já desqualificada: ${texto ?? "motivo removido"}`
}

export async function findDuplicate(companyId: string, query: DuplicateQuery): Promise<string | null> {
    await dbConnect()
    const company = new Types.ObjectId(companyId)
    const processed = await GarimpeiroProspect.findOne({ companyId: company, chave: prospectKey(query.nome, query.site) }).select("resultado motivo motivoId runId").lean()
    if (processed) {
        if (processed.resultado === "entregue") {
            // A execução entrega no máximo um cliente: o da mesma execução é este (cobre o domínio, que o cliente não guarda).
            const delivered = (await Client.findOne({ companyId: company, "garimpagem.runId": processed.runId }).select(CLIENT_HIT_FIELDS).lean()) as ClientHit
            return (await barredMessage(companyId, delivered)) ?? "Empresa já entregue numa execução anterior"
        }
        if (processed.motivo === "desqualificacao" && processed.motivoId) {
            const texto = (await reasonTexts(companyId, [String(processed.motivoId)])).get(String(processed.motivoId))
            return `Já descartada pelo motivo: ${texto ?? "motivo removido"}`
        }
        return "Empresa já avaliada e descartada numa execução anterior"
    }
    const documento = query.cnpj ? normalizeDocument(query.cnpj) : null
    if (documento) {
        const byDocument = (await Client.findOne({ companyId: company, documento }).select(CLIENT_HIT_FIELDS).lean()) as ClientHit
        if (byDocument) return (await barredMessage(companyId, byDocument)) ?? "Já existe um cliente com este CNPJ"
    }
    const celular = query.whatsapp ? normalizePhone(query.whatsapp).e164 : null
    if (celular) {
        const contact = (await Contact.findOne({ companyId: company, celular }).select("clientId").lean()) as { clientId?: Types.ObjectId | null } | null
        if (contact) {
            const owner = contact.clientId ? ((await Client.findOne({ companyId: company, _id: contact.clientId }).select(CLIENT_HIT_FIELDS).lean()) as ClientHit) : null
            return (await barredMessage(companyId, owner)) ?? "Este WhatsApp já é de um contato da empresa"
        }
    }
    const nome = query.nome.trim()
    if (nome.length >= 2) {
        const exact = new RegExp(`^${escape(nome)}$`, "i")
        const client = (await Client.findOne({ companyId: company, $or: [{ nomeFantasia: exact }, { razaoSocial: exact }] }).select(CLIENT_HIT_FIELDS).lean()) as ClientHit
        if (client) {
            const barred = await barredMessage(companyId, client)
            if (barred) return barred
            const open = await Lead.exists({ companyId: company, clientId: client._id, ...OPEN_LEAD_FILTER })
            return open ? "Já existe um cliente com este nome e um lead em andamento" : "Já existe um cliente com este nome"
        }
    }
    return null
}
