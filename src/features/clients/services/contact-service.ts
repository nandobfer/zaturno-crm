import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { writeWith, type JoinedWrite } from "@/lib/db/joined-write"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { canAccessConversation } from "@/features/conversations/services/conversation-access"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { getEntitySource } from "@/features/data-sources/services/data-source-service"
import type { ContactData, ContactUpdate } from "../schemas"
import type { ContactDto } from "../types"
import { normalizePhone } from "../utils/phone"
import { loggerFor } from "@/lib/logger"
import { findScopedClient } from "./client-access"
import { publishClientUpdated } from "./client-events"
import { toContactDto } from "./client-service"
import { assertCelularAvailable } from "./contact-phone-owner"

/**
 * Contatos de um cliente: exatamente um principal (o primeiro nasce principal; ao
 * remover o principal, o mais antigo assume); celular E.164 único por cliente; cada contato tem
 * celular (WhatsApp) e/ou telefone fixo.
 * Contato da fonte dona dos clientes (`origem: "fonte"`): nome e cargo editáveis, celular e fixo
 * travados (corrige-se na fonte); "remover" ARQUIVA, senão a sincronização o traria de volta.
 * Cadastrar de novo o celular de um contato arquivado o restaura. O celular é único na EMPRESA
 * (`assertCelularAvailable`): o de outro cliente é recusado (409 `CELULAR_TAKEN_COMPANY`) e o de
 * um contato NÃO identificado (chegou pelo WhatsApp) é vinculado ao cliente (`linkContact`).
 */

// Erros de celular apontam o campo Celular do formulário, não só o toast (#157).
const duplicateCelular = () => fieldDomainError(409, "Este celular já está cadastrado para o cliente", "CELULAR_TAKEN", "celular")
const contactNotFound = () => new DomainError(404, "Contato não encontrado")

const noPhone = () => new DomainError(400, "Informe o celular ou o telefone fixo", "PHONE_REQUIRED")

const snapshot = (contact: Pick<IContact, "nome" | "cargo" | "celular" | "telefone" | "principal">) => ({
    nome: contact.nome,
    cargo: contact.cargo ?? "",
    celular: contact.celular ?? null,
    telefone: contact.telefone ?? null,
    principal: contact.principal === true,
})

type Owner = { id: string; nome: string } | null

const clientsOwner = async (companyId: string): Promise<Owner> => {
    const source = await getEntitySource(companyId, "clientes")
    return source ? { id: source.id, nome: source.nome } : null
}

const lockedBy = (contact: Pick<IContact, "origem" | "fonteId">, owner: Owner): string | null =>
    owner && contact.origem === "fonte" && String(contact.fonteId) === owner.id ? owner.nome : null

async function ensureSinglePrincipal(companyId: string, clientId: Types.ObjectId, principalId?: Types.ObjectId) {
    if (principalId) {
        await Contact.updateMany({ companyId, clientId, _id: { $ne: principalId }, principal: true }, { $set: { principal: false } })
        return
    }
    if (await Contact.exists({ companyId, clientId, principal: true })) return
    const oldest = await Contact.findOne({ companyId, clientId, arquivadoEm: null }).sort({ createdAt: 1 }).select("_id").lean()
    if (oldest) await Contact.updateOne({ _id: oldest._id }, { $set: { principal: true } })
}

async function listContacts(companyId: string, clientId: Types.ObjectId): Promise<ContactDto[]> {
    const [rows, owner] = await Promise.all([Contact.find({ companyId, clientId, arquivadoEm: null }).sort({ principal: -1, nome: 1 }).lean(), clientsOwner(companyId)])
    return (rows as IContact[]).map((contact) => toContactDto(contact, owner))
}

export interface AddContactOptions {
    /** Nova conversa: só celular de WhatsApp (fixo/sem WhatsApp → 422 `NOT_WHATSAPP`). */
    exigirWhatsapp?: boolean
    /** Conferência que vale junto com a gravação do contato, na mesma transação: se lançar, nada é gravado. */
    juntoCom?: JoinedWrite
}

export interface AddContactResult {
    contatos: ContactDto[]
    contactId: string
    /** O número era de um contato não identificado, agora vinculado ao cliente. */
    vinculado: boolean
}

export async function addContact(ctx: CompanyContext, clientId: string, input: ContactData): Promise<ContactDto[]> {
    return (await addContactDetailed(ctx, clientId, input)).contatos
}

export async function addContactDetailed(ctx: CompanyContext, clientId: string, input: ContactData, options: AddContactOptions = {}): Promise<AddContactResult> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    if (!input.celular && !input.telefone) throw noPhone()
    if (options.exigirWhatsapp && !(input.celular && normalizePhone(input.celular).whatsappValido)) {
        throw new DomainError(422, "Não é um celular de WhatsApp: informe um celular para iniciar a conversa", "NOT_WHATSAPP")
    }
    const sameCelular = input.celular ? ((await Contact.findOne({ companyId: ctx.companyId, clientId: client._id, celular: input.celular }).lean()) as IContact | null) : null
    if (sameCelular && !sameCelular.arquivadoEm) throw duplicateCelular()
    await assertCelularAvailable(ctx, input.celular, client._id)
    const unidentified = input.celular && !sameCelular ? ((await Contact.findOne({ companyId: ctx.companyId, clientId: null, celular: input.celular }).lean()) as IContact | null) : null
    if (unidentified) return linkUnidentified(ctx, client._id, unidentified, input, options.juntoCom)
    const hasAny = await Contact.exists({ companyId: ctx.companyId, clientId: client._id, arquivadoEm: null })
    if (sameCelular) return { contatos: await restoreContact(ctx, client._id, sameCelular, input, !hasAny, options.juntoCom), contactId: String(sameCelular._id), vinculado: false }
    // Um documento por tentativa: a transação refeita não reaproveita o que o Mongoose já marcou como salvo.
    const buildContact = () => new Contact({
        companyId: ctx.companyId,
        clientId: client._id,
        nome: input.nome,
        cargo: input.cargo,
        celular: input.celular ?? null,
        whatsappValido: normalizePhone(input.celular).whatsappValido,
        telefone: input.telefone ?? null,
        filialId: client.filialId,
        origem: "cadastro",
        principal: input.principal || !hasAny,
    })
    let contact = buildContact()
    try {
        await writeWith(options.juntoCom, async (...write) => {
            contact = buildContact()
            contact.set("_auditContext", createAuditContext(ctx.auth.authId))
            await contact.save(...write)
        })
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicateCelular()
        throw error
    }
    if (contact.principal) await ensureSinglePrincipal(ctx.companyId, client._id, contact._id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Contato",
        entidadeId: String(contact._id),
        acao: "CRIAR",
        depois: { clientId, ...snapshot(contact) },
    })
    if (contact.principal) await publishClientUpdated(ctx, { clientId, filialId: client.filialId })
    return { contatos: await listContacts(ctx.companyId, client._id), contactId: String(contact._id), vinculado: false }
}

/**
 * O celular é de um contato não identificado: vincula-o ao cliente pelo mesmo fluxo do "Vincular"
 * do Atendimento (conversa, histórico, lead e carteira) e grava o nome e o cargo informados.
 */
async function linkUnidentified(ctx: CompanyContext, clientId: Types.ObjectId, contact: IContact, input: ContactData, juntoCom?: JoinedWrite): Promise<AddContactResult> {
    // Uma conversa por número de WhatsApp da empresa: todas precisam estar no escopo de quem vincula.
    const conversations = await Conversation.find({ companyId: ctx.companyId, contactId: contact._id }).select("_id").lean()
    for (const conversation of conversations) {
        if (!(await canAccessConversation(ctx, String(conversation._id)))) {
            throw fieldDomainError(409, "Este número já conversa com a empresa fora do seu escopo (outra filial ou carteira)", "CELULAR_TAKEN_COMPANY", "celular")
        }
    }
    const { linkContact } = await import("@/features/conversations/services/conversation-service")
    const link = { clientId: String(clientId) }
    await (juntoCom ? linkContact(ctx, String(contact._id), link, { juntoCom }) : linkContact(ctx, String(contact._id), link))
    await writeWith(juntoCom, async (...options) => Contact.updateOne({ _id: contact._id, companyId: ctx.companyId }, { $set: { nome: input.nome, cargo: input.cargo }, _auditContext: createAuditContext(ctx.auth.authId) }, ...options))
    if (input.principal) await ensureSinglePrincipal(ctx.companyId, clientId, contact._id)
    if (input.principal) await publishClientUpdated(ctx, { clientId: String(clientId), filialId: contact.filialId })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ clientId: String(clientId), contactId: String(contact._id) }, "[clients] Contato não identificado vinculado ao cadastrar o número")
    return { contatos: await listContacts(ctx.companyId, clientId), contactId: String(contact._id), vinculado: true }
}

/** Restaura o contato arquivado com o mesmo celular (nome e cargo novos; os telefones seguem os da fonte). */
async function restoreContact(ctx: CompanyContext, clientId: Types.ObjectId, contact: IContact, input: ContactData, onlyOne: boolean, juntoCom?: JoinedWrite): Promise<ContactDto[]> {
    const principal = input.principal || onlyOne
    await writeWith(juntoCom, async (...options) => Contact.updateOne({ _id: contact._id }, { $set: { arquivadoEm: null, nome: input.nome, cargo: input.cargo, principal }, _auditContext: createAuditContext(ctx.auth.authId) }, ...options))
    if (principal) await ensureSinglePrincipal(ctx.companyId, clientId, contact._id)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Contato", entidadeId: String(contact._id), acao: "ATUALIZAR", antes: { arquivadoEm: contact.arquivadoEm }, depois: { arquivadoEm: null, nome: input.nome, cargo: input.cargo } })
    if (principal) await publishClientUpdated(ctx, { clientId: String(clientId), filialId: contact.filialId })
    return listContacts(ctx.companyId, clientId)
}

async function findContact(ctx: CompanyContext, clientId: Types.ObjectId, contactId: string): Promise<IContact> {
    if (!Types.ObjectId.isValid(contactId)) throw contactNotFound()
    const contact = await Contact.findOne({ _id: contactId, companyId: ctx.companyId, clientId, arquivadoEm: null }).lean()
    if (!contact) throw contactNotFound()
    return contact as IContact
}

export async function updateContact(ctx: CompanyContext, clientId: string, contactId: string, input: ContactUpdate, options: { juntoCom?: JoinedWrite } = {}): Promise<ContactDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const current = await findContact(ctx, client._id, contactId)
    const fonte = lockedBy(current, await clientsOwner(ctx.companyId))
    const phoneChanged = (input.celular !== undefined && input.celular !== current.celular) || (input.telefone !== undefined && input.telefone !== current.telefone)
    if (fonte && phoneChanged) throw new DomainError(409, `Celular e telefone deste contato vêm do ${fonte}: corrija no ${fonte}`, "SOURCE_MANAGED")
    if (input.celular && input.celular !== current.celular) {
        if (await Contact.exists({ companyId: ctx.companyId, clientId: client._id, celular: input.celular })) throw duplicateCelular()
        await assertCelularAvailable(ctx, input.celular, client._id)
    }
    const celular = input.celular !== undefined ? input.celular : current.celular
    const telefone = input.telefone !== undefined ? input.telefone : current.telefone
    if (!celular && !telefone) throw noPhone()
    if (input.principal === false && current.principal) {
        throw new DomainError(409, "Defina outro contato como principal antes de desmarcar este", "PRINCIPAL_REQUIRED")
    }
    const $set: Record<string, unknown> = { ...input }
    if (input.celular !== undefined) $set.whatsappValido = normalizePhone(input.celular).whatsappValido
    await writeWith(options.juntoCom, async (...write) => Contact.updateOne({ _id: current._id }, { $set, _auditContext: createAuditContext(ctx.auth.authId) }, ...write))
    if (input.principal) await ensureSinglePrincipal(ctx.companyId, client._id, current._id)
    const { antes, depois } = diffSnapshots(snapshot(current), snapshot({ ...current, ...input } as IContact))
    if (Object.keys(depois).length > 0) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Contato", entidadeId: contactId, acao: "ATUALIZAR", antes, depois })
    }
    // O card do funil mostra o telefone do contato principal (ZC-46).
    if ((current.principal && phoneChanged) || (input.principal && !current.principal)) await publishClientUpdated(ctx, { clientId, filialId: client.filialId })
    return listContacts(ctx.companyId, client._id)
}

export async function removeContact(ctx: CompanyContext, clientId: string, contactId: string): Promise<ContactDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const current = await findContact(ctx, client._id, contactId)
    if (lockedBy(current, await clientsOwner(ctx.companyId))) {
        const arquivadoEm = new Date()
        await Contact.updateOne({ _id: current._id }, { $set: { arquivadoEm, principal: false }, _auditContext: createAuditContext(ctx.auth.authId) })
        if (current.principal) await ensureSinglePrincipal(ctx.companyId, client._id)
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Contato", entidadeId: contactId, acao: "ATUALIZAR", antes: { arquivadoEm: null }, depois: { arquivadoEm } })
        if (current.principal) await publishClientUpdated(ctx, { clientId, filialId: client.filialId })
        return listContacts(ctx.companyId, client._id)
    }
    await Contact.deleteOne({ _id: current._id })
    if (current.principal) await ensureSinglePrincipal(ctx.companyId, client._id)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Contato", entidadeId: contactId, acao: "EXCLUIR", antes: { clientId, ...snapshot(current) } })
    if (current.principal) await publishClientUpdated(ctx, { clientId, filialId: client.filialId })
    return listContacts(ctx.companyId, client._id)
}
