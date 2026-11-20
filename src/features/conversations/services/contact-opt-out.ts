import { Client } from "@/lib/db/models/Client"
import type { IContact } from "@/lib/db/models/Contact"

/** Contato (ou o cliente dele) em opt-out: bloqueia envio e "digitando". */
export async function isOptedOut(companyId: string, contact: IContact): Promise<boolean> {
    if (contact.optOutEm) return true
    if (!contact.clientId) return false
    return Boolean(await Client.exists({ _id: contact.clientId, companyId, optOut: { $ne: null } }))
}

/** Ids dos contatos em opt-out (o próprio ou o cliente), com uma só consulta aos clientes. */
export async function optedOutContactIds(companyId: string, contacts: readonly Pick<IContact, "_id" | "optOutEm" | "clientId">[]): Promise<Set<string>> {
    const clientIds = [...new Set(contacts.filter((contact) => !contact.optOutEm && contact.clientId).map((contact) => String(contact.clientId)))]
    const blockedClients = clientIds.length
        ? new Set(((await Client.find({ _id: { $in: clientIds }, companyId, optOut: { $ne: null } }).select("_id").lean()) as Array<{ _id: unknown }>).map((row) => String(row._id)))
        : new Set<string>()
    return new Set(contacts.filter((contact) => contact.optOutEm || (contact.clientId && blockedClients.has(String(contact.clientId)))).map((contact) => String(contact._id)))
}
