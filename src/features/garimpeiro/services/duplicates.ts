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

/**
 * Duplicidade de uma candidata do Agente Garimpeiro (ZC-50), conferida no servidor (o agente pergunta e o cadastro
 * confere de novo): já processada (`garimpeiro_prospects`), documento ou celular de um cliente da empresa, nome igual
 * ao de um cliente ou lead em andamento do cliente. Devolve o motivo legível ou `null`.
 */
export interface DuplicateQuery {
    nome: string
    site?: string | null
    cnpj?: string | null
    whatsapp?: string | null
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export async function findDuplicate(companyId: string, query: DuplicateQuery): Promise<string | null> {
    await dbConnect()
    const company = new Types.ObjectId(companyId)
    const processed = await GarimpeiroProspect.findOne({ companyId: company, chave: prospectKey(query.nome, query.site) }).select("resultado").lean()
    if (processed) return processed.resultado === "entregue" ? "Empresa já entregue numa execução anterior" : "Empresa já avaliada e descartada numa execução anterior"
    const documento = query.cnpj ? normalizeDocument(query.cnpj) : null
    if (documento && (await Client.exists({ companyId: company, documento }))) return "Já existe um cliente com este CNPJ"
    const celular = query.whatsapp ? normalizePhone(query.whatsapp).e164 : null
    if (celular && (await Contact.exists({ companyId: company, celular }))) return "Este WhatsApp já é de um contato da empresa"
    const nome = query.nome.trim()
    if (nome.length >= 2) {
        const exact = new RegExp(`^${escape(nome)}$`, "i")
        const client = (await Client.findOne({ companyId: company, $or: [{ nomeFantasia: exact }, { razaoSocial: exact }] }).select("_id").lean()) as { _id: Types.ObjectId } | null
        if (client) {
            const open = await Lead.exists({ companyId: company, clientId: client._id, ...OPEN_LEAD_FILTER })
            return open ? "Já existe um cliente com este nome e um lead em andamento" : "Já existe um cliente com este nome"
        }
    }
    return null
}
