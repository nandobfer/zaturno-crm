import { Types } from "mongoose"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { addContactDetailed } from "@/features/clients/services/contact-service"
import { registerClient, updateClient } from "@/features/clients/services/client-service"
import { clientInputSchema, type ClientUpdate } from "@/features/clients/schemas"
import { documentKind } from "@/features/clients/utils/document"
import { linkContact } from "@/features/conversations/services/conversation-service"
import { FIXED_TARGET_LABELS, type FixedTarget, type ReceiptReason } from "../constants"
import type { MappedPerson } from "../utils/mapping"

/**
 * De quem é a submissão (ZC-96, 3.7). Só celular e documento identificam; e-mail e nome nunca associam ninguém. Pode
 * repetir depois de uma falha: cada passo reencontra o que o anterior gravou.
 */
export interface ResolvedPerson {
    client: IClient | null
    contactId: Types.ObjectId | null
    pendentes: string[]
}

/** Quem a submissão aponta, sem gravar nada. Sem cliente, há nome e celular para criar o contato. */
export type Identity =
    | { ok: true; client: IClient | null; contactId: Types.ObjectId | null }
    | { ok: false; motivo: Extract<ReceiptReason, "opt_out" | "identificacao_insuficiente" | "identidade_ambigua"> }

const CLIENT_FIELDS = ["documento", "razaoSocial", "nomeFantasia", "email", "cidade", "uf"] as const satisfies readonly FixedTarget[]
const isBlank = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)

const findClient = async (companyId: string, where: Record<string, unknown>) => (await Client.findOne({ companyId, ...where }).lean()) as IClient | null

/** Rótulos do que a pessoa informou para a ficha e ainda não tem cliente onde gravar. */
async function clientOnlyLabels(companyId: string, pessoa: MappedPerson): Promise<string[]> {
    const keys = Object.keys(pessoa.campos).filter((key) => !isBlank(pessoa.campos[key]))
    const defs = keys.length ? await getActiveCustomFields(companyId, "clientes") : []
    return [...CLIENT_FIELDS.filter((field) => pessoa[field]).map((field) => FIXED_TARGET_LABELS[field]), ...defs.filter((def) => keys.includes(def.chave)).map((def) => def.rotulo)]
}

/**
 * Completa só o que está vazio na ficha; o que o cadastro recusar (fonte de dados, tipo, opções) volta como pendência.
 * `somente` limita aos campos (rótulos) que ficaram pendentes.
 */
export async function completeClient(ctx: CompanyContext, client: IClient, pessoa: MappedPerson, somente?: readonly string[]): Promise<string[]> {
    const defs = await getActiveCustomFields(ctx.companyId, "clientes")
    const current = client as unknown as Record<string, unknown>
    const stored = (client.campos ?? {}) as Record<string, unknown>
    const updates: Array<{ rotulo: string; update: ClientUpdate }> = []
    for (const field of CLIENT_FIELDS) if (pessoa[field] && isBlank(current[field])) updates.push({ rotulo: FIXED_TARGET_LABELS[field], update: { [field]: pessoa[field] } as ClientUpdate })
    for (const def of defs) if (!isBlank(pessoa.campos[def.chave]) && isBlank(stored[def.chave])) updates.push({ rotulo: def.rotulo, update: { campos: { [def.chave]: pessoa.campos[def.chave] } } as ClientUpdate })
    const refused: string[] = []
    for (const { rotulo, update } of updates) {
        if (somente && !somente.includes(rotulo)) continue
        try {
            await updateClient(ctx, String(client._id), update)
        } catch (error) {
            if (!(error instanceof DomainError)) throw error
            refused.push(rotulo)
        }
    }
    return refused
}

/** Cadastro completo: documento e nome válidos e todos os campos obrigatórios da ficha. `null` = ainda não dá. */
async function newClientInput(companyId: string, pessoa: MappedPerson, filialId: string | null) {
    if (!pessoa.documento) return null
    const defs = await getActiveCustomFields(companyId, "clientes")
    if (defs.some((def) => def.obrigatorio && isBlank(pessoa.campos[def.chave]))) return null
    const tipoPessoa = documentKind(pessoa.documento) === "cnpj" ? "pj" : "pf"
    const parsed = clientInputSchema.safeParse({
        tipoPessoa,
        documento: pessoa.documento,
        razaoSocial: pessoa.razaoSocial ?? (tipoPessoa === "pf" ? pessoa.nome : null) ?? "",
        nomeFantasia: tipoPessoa === "pj" ? pessoa.nomeFantasia : null,
        cidade: pessoa.cidade ?? "",
        uf: pessoa.uf ?? "",
        filialId,
        vendedorId: null,
        email: pessoa.email,
        contatos: pessoa.nome && (pessoa.celular || pessoa.telefone) ? [{ nome: pessoa.nome, cargo: "", celular: pessoa.celular, telefone: pessoa.telefone, principal: true }] : [],
        ...(Object.keys(pessoa.campos).length ? { campos: pessoa.campos } : {}),
    })
    return parsed.success ? parsed.data : null
}

async function unidentifiedContact(ctx: CompanyContext, pessoa: MappedPerson & { nome: string; celular: string }): Promise<Types.ObjectId> {
    const where = { companyId: new Types.ObjectId(ctx.companyId), clientId: null, celular: pessoa.celular }
    const doc = await Contact.findOneAndUpdate(
        where,
        { $setOnInsert: { ...where, nome: pessoa.nome, telefone: pessoa.telefone, whatsappValido: true, origem: "cadastro", filialId: null }, _auditContext: createAuditContext(ctx.auth.authId) },
        { upsert: true, returnDocument: "after" },
    ).lean()
    return (doc as IContact)._id
}

export async function identifyPerson(companyId: string, pessoa: MappedPerson): Promise<Identity> {
    const contacts = pessoa.celular ? ((await Contact.find({ companyId, celular: pessoa.celular, arquivadoEm: null }).lean()) as IContact[]) : []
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

/** Grava a pessoa identificada: só depois de `holdReceipt`, para um cancelamento não deixar cadastro pela metade. */
export async function savePerson(ctx: CompanyContext, pessoa: MappedPerson, identity: Extract<Identity, { ok: true }>, filialId: string | null): Promise<ResolvedPerson> {
    const { companyId } = ctx
    const { client } = identity
    if (client) {
        let contactId = identity.contactId
        const pendentes: string[] = []
        if (!contactId && pessoa.nome && (pessoa.celular || pessoa.telefone)) {
            const added = await addContactDetailed(ctx, String(client._id), { nome: pessoa.nome, cargo: "", celular: pessoa.celular, telefone: pessoa.telefone, principal: false }).catch((error: unknown) => {
                if (!(error instanceof DomainError)) throw error
                pendentes.push(FIXED_TARGET_LABELS[pessoa.celular ? "celular" : "telefone"])
                return null
            })
            contactId = added ? new Types.ObjectId(added.contactId) : null
        }
        return { client, contactId, pendentes: [...pendentes, ...(await completeClient(ctx, client, pessoa))] }
    }

    const input = await newClientInput(companyId, pessoa, filialId)
    if (input) {
        try {
            const clientId = identity.contactId ? (await linkContact(ctx, String(identity.contactId), { novoCliente: input })).clientId : String((await registerClient(ctx, input))._id)
            const created = await findClient(companyId, { _id: clientId })
            const contact = (await Contact.findOne({ companyId, clientId, celular: pessoa.celular }).select("_id").lean()) as Pick<IContact, "_id"> | null
            return { client: created, contactId: contact?._id ?? null, pendentes: [] }
        } catch (error) {
            // Limite do plano ou regra do cadastro: a solicitação segue como contato, com a ficha pendente.
            if (!(error instanceof DomainError)) throw error
        }
    }
    const contactId = await unidentifiedContact(ctx, { ...pessoa, nome: pessoa.nome!, celular: pessoa.celular! })
    return { client: null, contactId, pendentes: await clientOnlyLabels(companyId, pessoa) }
}
