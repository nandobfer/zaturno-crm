import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { formatPhone, normalizeLandline, normalizePhone } from "@/features/clients/utils/phone"
import type { PendingReason } from "../constants"
import type { SubmissionFields } from "../schemas"

/** Contato do envio (ZC-94): só correspondência inequívoca. O contato mais recente nunca desempata. */
export interface ResolvedClient {
    _id: Types.ObjectId
    filialId: Types.ObjectId | null
    vendedorId: Types.ObjectId | null
}
export type ContactResolution =
    | { tipo: "encontrado"; contact: IContact; client: ResolvedClient | null }
    | { tipo: "novo"; celular: string }
    | { tipo: "bloqueado" }
    | { tipo: "pendente"; motivo: PendingReason }

/** Celular pelas regras do CRM; fixo e número inválido são distinguidos. */
export function phoneOf(fields: SubmissionFields): { celular: string } | { motivo: Extract<PendingReason, "sem_celular" | "telefone_fixo"> } {
    for (const value of [fields.celular, fields.telefone]) {
        const phone = normalizePhone(value)
        if (phone.e164 && phone.whatsappValido) return { celular: phone.e164 }
    }
    return { motivo: normalizeLandline(fields.celular) || normalizeLandline(fields.telefone) ? "telefone_fixo" : "sem_celular" }
}

const pending = (motivo: PendingReason): ContactResolution => ({ tipo: "pendente", motivo })

async function withClient(companyId: Types.ObjectId, contact: IContact): Promise<ContactResolution> {
    if (contact.optOutEm) return { tipo: "bloqueado" }
    if (!contact.clientId) return { tipo: "encontrado", contact, client: null }
    const client = (await Client.findOne({ _id: contact.clientId, companyId }).select("_id filialId vendedorId optOut").lean()) as (ResolvedClient & { optOut?: unknown }) | null
    if (!client) return pending("contato_arquivado")
    if (client.optOut) return { tipo: "bloqueado" }
    return { tipo: "encontrado", contact, client: { _id: client._id, filialId: client.filialId ?? null, vendedorId: client.vendedorId ?? null } }
}

export async function resolveContact(companyId: Types.ObjectId, fields: SubmissionFields, chosenId: Types.ObjectId | null): Promise<ContactResolution> {
    if (chosenId) {
        const chosen = (await Contact.findOne({ _id: chosenId, companyId }).lean()) as IContact | null
        return chosen ? withClient(companyId, chosen) : pending("contato_arquivado")
    }
    const phone = phoneOf(fields)
    if ("motivo" in phone) return pending(phone.motivo)
    const matches = (await Contact.find({ companyId, celular: phone.celular }).limit(2).lean()) as IContact[]
    if (matches.length > 1) return pending("numero_em_varios_cadastros")
    const [contact] = matches
    if (!contact) return { tipo: "novo", celular: phone.celular }
    return contact.arquivadoEm ? pending("contato_arquivado") : withClient(companyId, contact)
}

/** Filial ativa da empresa; `null` só vale para empresa sem filial ativa. */
export async function isBranchUsable(companyId: Types.ObjectId, filialId: Types.ObjectId | string | null): Promise<boolean> {
    if (filialId) return Boolean(await Branch.exists({ _id: filialId, companyId, ativa: { $ne: false } }))
    return !(await Branch.exists({ companyId, ativa: { $ne: false } }))
}

/** Contato não identificado; dois envios simultâneos do mesmo número chegam ao mesmo registro. */
export async function createFormContact(companyId: Types.ObjectId, celular: string, fields: SubmissionFields, filialId: Types.ObjectId | null): Promise<IContact> {
    const run = async () =>
        (await Contact.findOneAndUpdate(
            { companyId, celular, clientId: null },
            {
                $setOnInsert: {
                    nome: fields.nome?.slice(0, 120) || formatPhone(celular),
                    cargo: fields.cargo?.slice(0, 80) ?? "",
                    telefone: normalizeLandline(fields.telefone),
                    origem: "formulario",
                    // Só o formato do número, como em todo cadastro: não confirma que há um WhatsApp ativo.
                    whatsappValido: true,
                    principal: false,
                    filialId,
                    createdAt: new Date(),
                    createdBy: "system",
                },
            },
            { upsert: true, returnDocument: "after" },
        ).lean()) as IContact
    try {
        return await run()
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
        return run()
    }
}
