import { runAfterResponse } from "@/lib/after-response"
import { sendReadReceiptOnOpen } from "@/features/whatsapp/inbound/read-on-open"
import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { writeWith, type JoinedWrite } from "@/lib/db/joined-write"
import { inTransaction } from "@/lib/db/transaction"
import { carryErasure, mergeContactMarketing, mergeConversationJourney } from "@/features/marketing/services/journey-merge"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { Message } from "@/lib/db/models/Message"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { findScopedClient } from "@/features/clients/services/client-access"
import { registerClient } from "@/features/clients/services/client-service"
import { applyOptOut } from "@/features/whatsapp/services/opt-out-service"
import { publishClientBolsaoChanged } from "@/features/clients/services/client-bolsao-events"
import { publishLeadMoved } from "@/features/funnel/services/lead-access"
import { onOptOut } from "@/features/funnel/services/lead-automation"
import { findOpenLead } from "@/features/funnel/services/lead-creation-service"
import { attachContactLeadToClient } from "@/features/funnel/services/lead-link-service"
import type { LinkContactInput } from "../schemas"
import { findScopedConversation } from "./conversation-access"
import { publishConversationOwnership, publishConversationUpdated, recordConversationEvent } from "./conversation-events"
import { BOLSAO_CLEAR, evaluateConversationOwner, moveQueueUnreadTo } from "./conversation-assignment"
import { reassignOpenLeads, setClientSeller } from "./portfolio-effects"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { onConversationTaken as onAgentConversationTaken } from "@/features/sales-agent/services/session-service"

/**
 * Assumir/devolver, marcar como lida, opt-out manual e vínculo de contato não
 * identificado. No vínculo, o lead do contato passa ao cliente (ou é mesclado).
 */

/** 409 de quem chegou depois, com o nome de quem assumiu primeiro (a tela atualiza o responsável). */
async function alreadyTakenError(ctx: CompanyContext, conversationId: Types.ObjectId): Promise<DomainError> {
    const current = await Conversation.findOne({ _id: conversationId, companyId: ctx.companyId }).select("responsavelId").lean()
    const responsavelId = current?.responsavelId ? String(current.responsavelId) : null
    const responsavelNome = responsavelId ? ((await userDisplayNames([responsavelId])).get(responsavelId) ?? null) : null
    return new DomainError(409, `Esta conversa já foi assumida por ${responsavelNome ?? "outra pessoa"}`, "ALREADY_TAKEN", { responsavelId, responsavelNome })
}

/**
 * Assumir (botão ou resposta): gravação atômica e condicional — só o primeiro consegue. Do Bolsão,
 * exige `conversations.bolsao` e quem assume passa a ser o vendedor da carteira do
 * cliente (substitui o anterior) e o responsável do lead em andamento.
 */
export async function takeConversation(ctx: CompanyContext, conversationId: string): Promise<void> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    if (conversation.responsavelId && String(conversation.responsavelId) === ctx.auth.userId) return
    const doBolsao = Boolean(conversation.bolsaoDesde)
    if (doBolsao && !ctx.can("conversations.bolsao")) throw new DomainError(403, "Você não tem permissão para assumir conversas do Bolsão")
    if (conversation.responsavelId) throw await alreadyTakenError(ctx, conversation._id)
    const me = new Types.ObjectId(ctx.auth.userId)
    const now = new Date()
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: ctx.companyId, responsavelId: null },
        { $set: { responsavelId: me, assumidaEm: now, ...BOLSAO_CLEAR, updatedAt: now } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!updated) throw await alreadyTakenError(ctx, conversation._id)
    const final = await moveQueueUnreadTo(updated, me)
    const actor = { userId: ctx.auth.userId, authId: ctx.auth.authId }
    let vendedorAnteriorId: string | null = null
    if (doBolsao) {
        if (conversation.clientId) {
            const client = await Client.findOne({ _id: conversation.clientId, companyId: ctx.companyId }).select("vendedorId").lean()
            vendedorAnteriorId = client?.vendedorId ? String(client.vendedorId) : null
            await setClientSeller(ctx.companyId, conversation.clientId, ctx.auth.userId, actor, "bolsao")
        }
        await reassignOpenLeads(ctx.companyId, { clientId: conversation.clientId, contactId: conversation.contactId }, ctx.auth.userId, actor)
    }
    await recordConversationEvent({
        companyId: ctx.companyId,
        conversationId: updated._id,
        tipo: "assumida",
        dados: doBolsao ? { doBolsao: true, motivo: conversation.bolsaoMotivo ?? null } : {},
        userId: ctx.auth.userId,
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Conversa",
        entidadeId: conversationId,
        acao: "ATRIBUIR",
        antes: { responsavelId: null, ...(doBolsao ? { bolsao: true, vendedorId: vendedorAnteriorId } : {}) },
        depois: { responsavelId: ctx.auth.userId, ...(doBolsao ? { bolsao: false, vendedorId: conversation.clientId ? ctx.auth.userId : null } : {}) },
    })
    await publishConversationOwnership(final, "conversation-taken")
    // Agente Vendedor: assumir encerra o atendimento ("Assumida por {pessoa}") e descarta a resposta em preparo.
    await onAgentConversationTaken(ctx.companyId, updated._id, ctx.auth.userId)
}

/**
 * Devolver: só quem assumiu. Se quem devolve é o vendedor da carteira, ele sai da carteira, o lead
 * em andamento fica sem responsável e a conversa vai ao Bolsão; senão, a regra da carteira decide
 * (volta ao vendedor elegível ou vai ao Bolsão).
 */
export async function releaseConversation(ctx: CompanyContext, conversationId: string): Promise<void> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    if (!conversation.responsavelId || String(conversation.responsavelId) !== ctx.auth.userId) {
        throw new DomainError(409, "Só quem assumiu a conversa pode devolvê-la", "NOT_OWNER")
    }
    const client = conversation.clientId ? await Client.findOne({ _id: conversation.clientId, companyId: ctx.companyId }).select("_id vendedorId").lean() : null
    const isPortfolioSeller = Boolean(client?.vendedorId && String(client.vendedorId) === ctx.auth.userId)
    const pending = (conversation.naoLidas ?? []).reduce((sum, item) => sum + item.total, 0)
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: ctx.companyId, responsavelId: conversation.responsavelId },
        { $set: { responsavelId: null, assumidaEm: null, naoLidas: pending ? [{ userId: null, total: pending }] : [], updatedAt: new Date() } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!updated) throw new DomainError(409, "Só quem assumiu a conversa pode devolvê-la", "NOT_OWNER")
    await recordConversationEvent({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "devolvida", userId: ctx.auth.userId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Conversa", entidadeId: conversationId, acao: "ATRIBUIR", antes: { responsavelId: ctx.auth.userId }, depois: { responsavelId: null, saiuDaCarteira: isPortfolioSeller } })
    await publishConversationOwnership(updated, "conversation-released")

    if (isPortfolioSeller && client) {
        const actor = { userId: ctx.auth.userId, authId: ctx.auth.authId }
        await setClientSeller(ctx.companyId, client._id, null, actor, "devolucao")
        await reassignOpenLeads(ctx.companyId, { clientId: client._id, contactId: conversation.contactId }, null, actor)
    }
    // Com o vendedor fora da carteira, a regra manda ao Bolsão (sem vendedor).
    await evaluateConversationOwner(updated, { origem: "devolucao" })
}

export async function markConversationRead(ctx: CompanyContext, conversationId: string): Promise<void> {
    await dbConnect()
    const conversation = await findScopedConversation(ctx, conversationId)
    const isOwner = conversation.responsavelId && String(conversation.responsavelId) === ctx.auth.userId
    // Quem é responsável zera as suas; conversa sem responsável zera a fila da equipe.
    if (!isOwner && conversation.responsavelId) return
    const updated = (await Conversation.findOneAndUpdate({ _id: conversation._id }, { $set: { naoLidas: [] } }, { returnDocument: "after" }).lean()) as IConversation
    await publishConversationUpdated(updated)
    // Confirmação de leitura "Ao abrir a conversa" (Configurações › WhatsApp): sai depois da resposta.
    runAfterResponse("whatsapp-read-on-open", () => sendReadReceiptOnOpen(ctx.companyId, conversation._id))
}

/**
 * Regra da carteira no vínculo: conversa sem responsável → a regra decide (vendedor
 * elegível ou Bolsão, já com a filial do cliente); com responsável e cliente sem vendedor → quem
 * atende vira o vendedor da carteira.
 */
async function applyPortfolioOnLink(ctx: CompanyContext, conversationId: Types.ObjectId, client: IClient) {
    const conversation = (await Conversation.findOne({ _id: conversationId, companyId: ctx.companyId }).lean()) as IConversation | null
    if (!conversation) return
    if (!conversation.responsavelId) {
        await evaluateConversationOwner(conversation, { origem: "vinculo" })
        return
    }
    if (!client.vendedorId) {
        await setClientSeller(ctx.companyId, client._id, String(conversation.responsavelId), { userId: ctx.auth.userId, authId: ctx.auth.authId }, "vinculo", { somenteSemVendedor: true })
    }
}

/** Opt-out manual registrado pelo usuário (`conversations.opt_out`). */
export async function manualOptOut(ctx: CompanyContext, clientId: string): Promise<void> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    if (client.optOut) return
    const contacts = (await Contact.find({ companyId: ctx.companyId, clientId: client._id }).lean()) as IContact[]
    const conversations = (await Conversation.find({ companyId: ctx.companyId, clientId: client._id }).lean()) as IConversation[]
    const first = conversations[0]
    if (first && contacts[0]) {
        await applyOptOut({ companyId: ctx.companyId, contact: contacts.find((c) => String(c._id) === String(first.contactId)) ?? contacts[0], conversation: first, kind: "opt_out", messageId: null, userId: ctx.auth.userId, motivo: "manual" })
    } else {
        await Client.updateOne({ _id: client._id, companyId: ctx.companyId, optOut: null }, { $set: { optOut: { em: new Date(), motivo: "manual", origemMensagemId: null } } })
        await onOptOut(ctx.companyId, client._id)
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cliente", entidadeId: clientId, acao: "OPT_OUT", depois: { motivo: "manual" } })
    }
    for (const conversation of conversations.slice(1)) {
        await recordConversationEvent({ companyId: ctx.companyId, conversationId: conversation._id, tipo: "opt_out", dados: { motivo: "manual" }, userId: ctx.auth.userId })
    }
}

/**
 * Vincula um contato NÃO identificado a um cliente existente ou novo. Preserva conversas e
 * histórico; se o cliente já tem contato com o mesmo celular, as conversas são mescladas no
 * contato existente: a do MESMO número de WhatsApp vira uma só; as de outro número só mudam de
 * contato (uma conversa por contato e número, ZC-37). Aplica a filial do cliente e propaga opt-out pendente. O lead do contato
 * passa ao cliente ou é mesclado no lead dele; com `converterEmLead`, vai para Lead.
 */
export async function linkContact(
    ctx: CompanyContext,
    contactId: string,
    input: LinkContactInput,
    /** `juntoCom`: conferência que vale junto com o vínculo, na mesma transação; se lançar, nada é gravado. */
    options: { juntoCom?: JoinedWrite } = {},
): Promise<{ clientId: string; conversationId: string | null; leadId: string | null; leadMesclado: boolean }> {
    await dbConnect()
    if (!Types.ObjectId.isValid(contactId)) throw new DomainError(404, "Contato não encontrado")
    const contact = (await Contact.findOne({ _id: contactId, companyId: ctx.companyId }).lean()) as IContact | null
    if (!contact) throw new DomainError(404, "Contato não encontrado")
    const alreadyLinked = () => new DomainError(409, "Este contato já está vinculado a um cliente", "ALREADY_LINKED")
    if (contact.clientId) throw alreadyLinked()
    const conversations = (await Conversation.find({ companyId: ctx.companyId, contactId: contact._id }).sort({ ultimaMensagemEm: -1 }).lean()) as IConversation[]
    for (const item of conversations) await findScopedConversation(ctx, String(item._id))

    /** De dois vínculos simultâneos do mesmo contato, só o primeiro segue. */
    const claimContact = async (target: Pick<IClient, "_id" | "filialId">, principal: boolean, session?: ClientSession) => {
        const linked = await Contact.updateOne({ _id: contact._id, companyId: ctx.companyId, clientId: null }, { $set: { clientId: target._id, filialId: target.filialId, principal, optOutEm: null } }, { session })
        if (linked.matchedCount === 0) throw alreadyLinked()
    }

    const claimNew = async (created: Pick<IClient, "_id" | "filialId">, session?: ClientSession) => {
        await claimContact(created, true, session)
        await options.juntoCom?.(session, contact._id)
    }

    // Cadastro rápido: cliente e vínculo são gravados juntos, para o vínculo recusado não deixar o cliente para trás.
    const novo = "novoCliente" in input ? await registerClient(ctx, { ...input.novoCliente, contatos: [] }, { juntoCom: claimNew }) : null
    const client: IClient = novo ?? (await findScopedClient(ctx, (input as { clientId: string }).clientId))

    const existing = !novo && contact.celular
        ? ((await Contact.findOne({ companyId: ctx.companyId, clientId: client._id, celular: contact.celular }).lean()) as IContact | null)
        : null
    const targetConversationIds: Types.ObjectId[] = conversations.map((item) => item._id)

    if (existing) {
        await inTransaction(async (session) => {
            await carryErasure(ctx.companyId, contact._id, existing._id, session)
            // Mesma disputa de `claimContact`: quem chega depois é desfeito inteiro.
            const removed = await Contact.deleteOne({ _id: contact._id, companyId: ctx.companyId, clientId: null }, { session })
            if (removed.deletedCount === 0) throw alreadyLinked()
            for (const [index, conversation] of conversations.entries()) {
                const target = (await Conversation.findOne({ companyId: ctx.companyId, contactId: existing._id, whatsappNumberId: conversation.whatsappNumberId ?? null }, null, { session }).lean()) as IConversation | null
                if (target) {
                    await Message.updateMany({ companyId: ctx.companyId, conversationId: conversation._id }, { $set: { conversationId: target._id } }, { session })
                    await ConversationEvent.updateMany({ companyId: ctx.companyId, conversationId: conversation._id }, { $set: { conversationId: target._id } }, { session })
                    await mergeConversationJourney(ctx.companyId, conversation._id, target._id, session)
                    await Conversation.deleteOne({ _id: conversation._id }, { session })
                    targetConversationIds[index] = target._id
                } else {
                    await Conversation.updateOne({ _id: conversation._id }, { $set: { contactId: existing._id } }, { session })
                }
            }
            // Autorizações e jornada seguem o contato que fica, sem valer além do que cada um autorizou (ZC-93).
            await mergeContactMarketing(ctx.companyId, contact._id, existing._id, session)
            await options.juntoCom?.(session, existing._id)
        })
    } else if (!novo) {
        const hasPrincipal = await Contact.exists({ companyId: ctx.companyId, clientId: client._id, principal: true })
        const { juntoCom } = options
        await writeWith(juntoCom && ((session) => juntoCom(session, contact._id)), (...[options]) => claimContact(client, !hasPrincipal, options?.session))
    }
    const { leadId, mesclado } = await finishLink(ctx, {
        contactId: contact._id,
        targetContactId: existing?._id ?? contact._id,
        client,
        conversationIds: targetConversationIds,
        semCliente: targetConversationIds,
        optOutEm: contact.optOutEm ?? null,
        converter: Boolean(input.converterEmLead),
        juntoCom: options.juntoCom,
    })
    return { clientId: String(client._id), conversationId: targetConversationIds[0] ? String(targetConversationIds[0]) : null, leadId, leadMesclado: mesclado }
}

interface FinishLinkInput {
    contactId: Types.ObjectId
    /** Contato final no cliente (o mesmo, ou o existente com o mesmo celular). */
    targetContactId: Types.ObjectId
    client: IClient
    conversationIds: Types.ObjectId[]
    /** Das conversas, as que ainda não passaram ao cliente. */
    semCliente: Types.ObjectId[]
    optOutEm: Date | null
    converter: boolean
    /**
     * Conversas, lead e os eventos dos dois são gravados numa transação só, junto com esta conferência. A carteira e os
     * avisos ficam para quem confere (`settleContactLink`), que os repete até saírem.
     */
    juntoCom?: JoinedWrite
}

/** O que vem depois de o contato já ser do cliente: conversas, opt-out pendente, lead e carteira. */
async function finishLink(ctx: CompanyContext, { contactId, targetContactId, client, conversationIds, semCliente, optOutEm, converter, juntoCom }: FinishLinkInput) {
    const linkConversation = (id: Types.ObjectId, session?: ClientSession) =>
        Conversation.updateOne({ _id: id }, { $set: { clientId: client._id, filialId: client.filialId, updatedAt: new Date() } }, { session })
    const recordLinked = (id: Types.ObjectId, session?: ClientSession) =>
        recordConversationEvent({ companyId: ctx.companyId, conversationId: id, tipo: "vinculada", dados: { clientId: String(client._id), razaoSocial: client.razaoSocial }, userId: ctx.auth.userId, session })
    if (!juntoCom) {
        for (const id of semCliente) {
            await linkConversation(id)
            await recordLinked(id)
        }
    }
    const optOutPendente = Boolean(optOutEm && !client.optOut)
    if (optOutPendente) {
        await Client.updateOne({ _id: client._id, companyId: ctx.companyId }, { $set: { optOut: { em: optOutEm, motivo: "descadastro", origemMensagemId: null } } })
    }
    const leadResult = await attachContactLeadToClient(ctx, {
        contactId,
        targetContactId,
        client: { _id: client._id, filialId: client.filialId ?? null, vendedorId: client.vendedorId ?? null, optOut: client.optOut ?? (optOutPendente || null) },
        converter,
        juntoCom:
            juntoCom &&
            (async (session) => {
                for (const id of semCliente) {
                    await linkConversation(id, session)
                    await recordLinked(id, session)
                }
                await juntoCom(session, targetContactId)
            }),
    })
    if (optOutPendente) await onOptOut(ctx.companyId, client._id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Contato",
        entidadeId: String(contactId),
        acao: "ATUALIZAR",
        antes: { clientId: null },
        depois: { clientId: String(client._id), mesclado: String(targetContactId) !== String(contactId), leadId: leadResult.leadId, leadMesclado: leadResult.mesclado },
    })
    if (juntoCom) return leadResult
    for (const id of conversationIds) await applyPortfolioOnLink(ctx, id, client)
    for (const id of conversationIds) await publishConversationUpdated((await Conversation.findById(id).lean()) as IConversation)
    return leadResult
}

/**
 * O que vem depois de gravar o vínculo com `juntoCom`: a carteira e os avisos das conversas, do cliente e do lead. Lança
 * se algum aviso não sair. Repetir não muda nada nem duplica o histórico, que é gravado junto com o vínculo.
 */
export async function settleContactLink(ctx: CompanyContext, contactId: Types.ObjectId): Promise<void> {
    const contact = await Contact.findOne({ _id: contactId, companyId: ctx.companyId }).select("clientId").lean()
    const client = contact?.clientId ? ((await Client.findOne({ _id: contact.clientId, companyId: ctx.companyId }).lean()) as IClient | null) : null
    if (!client) return
    const linked = { companyId: ctx.companyId, contactId, clientId: client._id }
    // A primeira conversa com responsável leva a carteira: vale a de mensagem mais recente, como no vínculo pelo Atendimento.
    const conversations = (await Conversation.find(linked).sort({ ultimaMensagemEm: -1, _id: -1 }).select("_id").lean()) as Pick<IConversation, "_id">[]
    for (const { _id } of conversations) await applyPortfolioOnLink(ctx, _id, client)
    const sent: boolean[] = []
    for (const conversation of (await Conversation.find(linked).lean()) as IConversation[]) {
        sent.push(await publishConversationUpdated(conversation))
        // A conversa aberta e a lista de clientes ouvem estes: a carteira os publica só uma vez, na troca.
        if (conversation.responsavelId) sent.push(await publishConversationOwnership(conversation, "conversation-taken"))
    }
    const current = await Client.findOne({ _id: client._id, companyId: ctx.companyId }).select("vendedorId filialId").lean()
    if (current) sent.push(await publishClientBolsaoChanged(ctx.companyId, { _id: client._id, filialId: current.filialId ?? null }, !current.vendedorId))
    const lead = await findOpenLead(ctx.companyId, { clientId: client._id })
    if (lead) sent.push(await publishLeadMoved(lead))
    if (sent.includes(false)) throw new Error("Aviso do vínculo não entregue")
}

/**
 * Conclui um vínculo interrompido depois de o contato passar ao cliente: o lead em andamento e as conversas dele que
 * ainda estão sem cliente, tudo ou nada com `juntoCom`. Sem nada pendente, não faz nada.
 */
export async function resumeContactLink(ctx: CompanyContext, contactId: Types.ObjectId, client: IClient, juntoCom: JoinedWrite): Promise<void> {
    if (!(await Contact.exists({ _id: contactId, companyId: ctx.companyId, clientId: client._id }))) return
    const conversations = (await Conversation.find({ companyId: ctx.companyId, contactId }).sort({ ultimaMensagemEm: -1 }).select("_id clientId").lean()) as Pick<IConversation, "_id" | "clientId">[]
    const semCliente = conversations.filter((item) => !item.clientId).map((item) => item._id)
    if (semCliente.length === 0 && !(await findOpenLead(ctx.companyId, { contactId }))) return
    await finishLink(ctx, { contactId, targetContactId: contactId, client, conversationIds: conversations.map((item) => item._id), semCliente, optOutEm: null, converter: false, juntoCom })
}
