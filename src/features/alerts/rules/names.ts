import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"

/** Nome de exibição de clientes e contatos (títulos dos alertas). */
export async function clientNames(companyId: string, ids: Iterable<string>): Promise<Map<string, string>> {
    const unique = [...new Set(ids)]
    if (!unique.length) return new Map()
    const rows = await Client.find({ companyId, _id: { $in: unique.map((id) => new Types.ObjectId(id)) } })
        .select({ razaoSocial: 1, nomeFantasia: 1 })
        .lean()
    return new Map(rows.map((row) => [String(row._id), row.nomeFantasia || row.razaoSocial]))
}

export async function contactNames(companyId: string, ids: Iterable<string>): Promise<Map<string, string>> {
    const unique = [...new Set(ids)]
    if (!unique.length) return new Map()
    const rows = await Contact.find({ companyId, _id: { $in: unique.map((id) => new Types.ObjectId(id)) } })
        .select({ nome: 1 })
        .lean()
    return new Map(rows.map((row) => [String(row._id), row.nome]))
}

/** Nome do lead: o cliente ou, sem cliente, o contato. */
export async function leadNames(companyId: string, leads: ReadonlyArray<{ clientId?: Types.ObjectId | null; contactId?: Types.ObjectId | null }>): Promise<(lead: { clientId?: Types.ObjectId | null; contactId?: Types.ObjectId | null }) => string> {
    const [clients, contacts] = await Promise.all([
        clientNames(companyId, leads.flatMap((lead) => (lead.clientId ? [String(lead.clientId)] : []))),
        contactNames(companyId, leads.flatMap((lead) => (!lead.clientId && lead.contactId ? [String(lead.contactId)] : []))),
    ])
    return (lead) => (lead.clientId ? clients.get(String(lead.clientId)) : lead.contactId ? contacts.get(String(lead.contactId)) : undefined) ?? "Lead sem nome"
}
