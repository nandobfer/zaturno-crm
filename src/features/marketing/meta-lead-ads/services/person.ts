import type { Types } from "mongoose"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import type { MappedPerson } from "../utils/mapping"

/** De quem é a submissão (ZC-96, 3.7), sem gravar nada. Só celular e documento identificam; e-mail e nome nunca associam ninguém. */

/** Sem cliente nem contato, há nome e celular para criar o contato. */
export type Identity =
    | { ok: true; client: IClient | null; contactId: Types.ObjectId | null }
    | { ok: false; motivo: "opt_out" | "identificacao_insuficiente" | "identidade_ambigua" }

export const findClient = async (companyId: string, where: Record<string, unknown>) => (await Client.findOne({ companyId, ...where }).lean()) as IClient | null

export async function identifyPerson(companyId: string, pessoa: MappedPerson): Promise<Identity> {
    // O contato sem cliente é um só por celular, arquivado ou não.
    const contacts = pessoa.celular ? ((await Contact.find({ companyId, celular: pessoa.celular, $or: [{ arquivadoEm: null }, { clientId: null }] }).lean()) as IContact[]) : []
    const owners = [...new Set(contacts.filter((item) => item.clientId).map((item) => String(item.clientId)))]
    const byDocument = pessoa.documento ? await findClient(companyId, { documento: pessoa.documento }) : null
    const byPhone = owners.length === 1 ? await findClient(companyId, { _id: owners[0] }) : null
    if (contacts.some((item) => item.optOutEm) || byDocument?.optOut || byPhone?.optOut) return { ok: false, motivo: "opt_out" }
    const conflict = owners.length > 1 || (byPhone && pessoa.documento && (byDocument ? String(byDocument._id) !== String(byPhone._id) : Boolean(byPhone.documento)))
    if (conflict) return { ok: false, motivo: "identidade_ambigua" }
    const client = byPhone ?? byDocument
    // Sem celular, documento novo não identifica ninguém que a empresa já conheça.
    if (!client && !(pessoa.nome && pessoa.celular)) return { ok: false, motivo: "identificacao_insuficiente" }
    const contact = contacts.find((item) => (client ? String(item.clientId) === String(client._id) : !item.clientId))
    return { ok: true, client, contactId: contact?._id ?? null }
}
