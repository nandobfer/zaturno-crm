import { Types } from "mongoose"
import type { IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import type { ILead } from "@/lib/db/models/Lead"
import type { IMetaPendingField } from "@/lib/db/models/MarketingMetaReceipt"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { writeWith, type JoinedWrite } from "@/lib/db/joined-write"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { addContactDetailed, updateContact } from "@/features/clients/services/contact-service"
import { updateClient } from "@/features/clients/services/client-service"
import { clientInputSchema, type ClientUpdate } from "@/features/clients/schemas"
import { documentKind } from "@/features/clients/utils/document"
import { linkContact } from "@/features/conversations/services/conversation-service"
import { CUSTOM_TARGET_PREFIX, type FixedTarget } from "../constants"
import type { MappedPerson } from "../utils/mapping"
import { findClient, type Identity } from "./person"

/**
 * Ficha da pessoa (ZC-96, 3.7), sempre depois da oportunidade gravada. Pode repetir: só preenche o que está vazio, e um
 * campo só deixa de ser pendente quando a ficha tem o dado.
 */
const CLIENT_FIELDS = ["documento", "razaoSocial", "nomeFantasia", "email", "cidade", "uf"] as const satisfies readonly FixedTarget[]
const isBlank = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)

/** O que o cadastro recusa (fonte de dados, limite do plano, celular em uso) continua pendente. */
async function unlessRefused<T>(run: () => Promise<T>): Promise<T | null> {
    try {
        return await run()
    } catch (error) {
        if (!(error instanceof DomainError)) throw error
        return null
    }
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

async function fillClient(ctx: CompanyContext, client: IClient, pessoa: MappedPerson, wanted: ReadonlySet<string>, juntoCom: JoinedWrite): Promise<void> {
    const current = client as unknown as Record<string, unknown>
    const stored = (client.campos ?? {}) as Record<string, unknown>
    const updates: ClientUpdate[] = []
    for (const field of CLIENT_FIELDS) if (wanted.has(field) && pessoa[field] && isBlank(current[field])) updates.push({ [field]: pessoa[field] } as ClientUpdate)
    for (const [chave, value] of Object.entries(pessoa.campos)) if (wanted.has(`${CUSTOM_TARGET_PREFIX}${chave}`) && !isBlank(value) && isBlank(stored[chave])) updates.push({ campos: { [chave]: value } } as ClientUpdate)
    for (const update of updates) await unlessRefused(() => updateClient(ctx, String(client._id), update, { juntoCom }))
}

async function fillLandline(ctx: CompanyContext, contactId: Types.ObjectId, client: IClient | null, telefone: string, juntoCom: JoinedWrite): Promise<void> {
    const contact = (await Contact.findOne({ _id: contactId, companyId: ctx.companyId }).select("telefone").lean()) as Pick<IContact, "telefone"> | null
    if (!contact || contact.telefone) return
    if (client) await unlessRefused(() => updateContact(ctx, String(client._id), String(contactId), { telefone }, { juntoCom }))
    else await writeWith(juntoCom, async (...options) => Contact.updateOne({ _id: contactId, companyId: ctx.companyId, clientId: null, telefone: null }, { $set: { telefone }, _auditContext: createAuditContext(ctx.auth.authId) }, ...options))
}

interface RecordInput {
    lead: Pick<ILead, "filialId">
    identity: Extract<Identity, { ok: true }>
    pessoa: MappedPerson
    /** Perguntas pendentes com resposta válida para o destino atual. */
    pendentes: IMetaPendingField[]
    /** Confere a reserva e o prazo do recebimento na mesma transação de cada gravação. */
    juntoCom: JoinedWrite
}

/** Grava os campos pendentes e devolve os que a ficha ainda não tem. */
export async function completeRecord(ctx: CompanyContext, { lead, identity, pessoa, pendentes, juntoCom }: RecordInput): Promise<{ pendentes: IMetaPendingField[]; client: IClient | null; contactId: Types.ObjectId | null }> {
    const { companyId } = ctx
    const wanted = new Set(pendentes.map((item) => item.destino))
    let { client, contactId } = identity
    if (!client && contactId) {
        const input = await newClientInput(companyId, pessoa, lead.filialId ? String(lead.filialId) : null)
        const linked = input && (await unlessRefused(() => linkContact(ctx, String(contactId), { novoCliente: input }, { juntoCom })))
        if (linked) client = await findClient(companyId, { _id: linked.clientId })
    }
    if (client && !contactId && pessoa.nome && (wanted.has("celular") || wanted.has("telefone"))) {
        const clientId = String(client._id)
        const added = await unlessRefused(() => addContactDetailed(ctx, clientId, { nome: pessoa.nome!, cargo: "", celular: pessoa.celular, telefone: pessoa.telefone, principal: false }, { juntoCom }))
        contactId = added ? new Types.ObjectId(added.contactId) : null
    } else if (contactId && pessoa.telefone && wanted.has("telefone")) await fillLandline(ctx, contactId, client, pessoa.telefone, juntoCom)
    if (client) {
        await fillClient(ctx, client, pessoa, wanted, juntoCom)
        client = await findClient(companyId, { _id: client._id })
    }
    const contact = contactId ? ((await Contact.findOne({ _id: contactId, companyId }).select("celular telefone").lean()) as Pick<IContact, "celular" | "telefone"> | null) : null
    const stored = (destino: string): unknown => {
        // O nome identifica o contato ao ser criado; o de quem já existe não muda.
        if (destino === "nome") return true
        if (destino === "celular" || destino === "telefone") return contact?.[destino]
        if (destino.startsWith(CUSTOM_TARGET_PREFIX)) return (client?.campos as Record<string, unknown> | undefined)?.[destino.slice(CUSTOM_TARGET_PREFIX.length)]
        return (client as unknown as Record<string, unknown> | null)?.[destino]
    }
    return { pendentes: pendentes.filter((item) => isBlank(stored(item.destino))), client, contactId }
}
