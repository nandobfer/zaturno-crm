import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { AssignableSellerDto, AssignResultDto, AssignSkipReason, BulkAssignResultDto } from "../types"
import { conversationScopeFilter, findScopedConversation } from "./conversation-access"
import { BOLSAO_CLEAR, moveQueueUnreadTo } from "./conversation-assignment"
import { publishConversationAssigned, publishConversationOwnership, recordConversationEvent } from "./conversation-events"
import { reassignOpenLeads, setClientSeller } from "./portfolio-effects"
import { eligibleSellerScope, scopeCoversBranch, type SellerScope } from "./seller-eligibility"
import { onConversationTaken as onAgentConversationTaken } from "@/features/sales-agent/services/session-service"

/**
 * Atribuir e transferir conversas (GO-DEV-710), por quem tem `conversations.assign`, só no próprio
 * escopo. Sem responsável → ATRIBUIR (do Bolsão: o escolhido também vira o vendedor da carteira);
 * com responsável → TRANSFERIR (a carteira não muda). Nos dois casos os leads em andamento passam
 * ao escolhido e TODO o pendente de não lidas vai para ele. Gravação atômica e condicional sobre o
 * responsável e o Bolsão lidos: quem chegou depois recebe 409.
 */

/** Cache por requisição do escopo de cada destino (o lote consulta o mesmo vendedor várias vezes). */
type ScopeCache = Map<string, Promise<SellerScope>>

const scopeOf = (cache: ScopeCache, companyId: string, userId: string) => {
    let scope = cache.get(userId)
    if (!scope) {
        scope = eligibleSellerScope(companyId, userId)
        cache.set(userId, scope)
    }
    return scope
}

const notEligible = () => new DomainError(422, "Este vendedor não pode atender conversas desta filial. Escolha outro.", "SELLER_NOT_ELIGIBLE")

async function changedError(ctx: CompanyContext, conversationId: Types.ObjectId): Promise<DomainError> {
    const current = await Conversation.findOne({ _id: conversationId, companyId: ctx.companyId }).select("responsavelId").lean()
    const responsavelId = current?.responsavelId ? String(current.responsavelId) : null
    const responsavelNome = responsavelId ? ((await userDisplayNames([responsavelId])).get(responsavelId) ?? null) : null
    const message = responsavelNome ? `O responsável por esta conversa mudou para ${responsavelNome}. Confira e tente de novo.` : "O responsável por esta conversa mudou. Confira e tente de novo."
    return new DomainError(409, message, "ALREADY_TAKEN", { responsavelId, responsavelNome })
}

function assertCanAssign(ctx: CompanyContext) {
    if (!ctx.can("conversations.assign")) throw new DomainError(403, "Você não tem permissão para atribuir ou transferir conversas")
}

async function contactName(ctx: CompanyContext, conversation: IConversation): Promise<string> {
    const contact = await Contact.findOne({ _id: conversation.contactId, companyId: ctx.companyId }).select("nome").lean()
    return contact?.nome ?? "Contato"
}

async function applyAssignment(ctx: CompanyContext, conversation: IConversation, responsavelId: string, cache: ScopeCache): Promise<AssignResultDto> {
    const anteriorId = conversation.responsavelId ? String(conversation.responsavelId) : null
    if (anteriorId === responsavelId) return { resultado: "inalterada", responsavelId, responsavelNome: null }
    const filialId = conversation.filialId ? String(conversation.filialId) : null
    if (!scopeCoversBranch(await scopeOf(cache, ctx.companyId, responsavelId), filialId)) throw notEligible()

    const doBolsao = !anteriorId && Boolean(conversation.bolsaoDesde)
    const para = new Types.ObjectId(responsavelId)
    const now = new Date()
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: ctx.companyId, responsavelId: conversation.responsavelId ?? null, bolsaoDesde: doBolsao ? { $ne: null } : null },
        { $set: { responsavelId: para, assumidaEm: now, ...BOLSAO_CLEAR, updatedAt: now } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!updated) throw await changedError(ctx, conversation._id)
    const final = await moveQueueUnreadTo(updated, para, { todas: true })

    const actor = { userId: ctx.auth.userId, authId: ctx.auth.authId }
    let vendedor: { antes: string | null; depois: string } | null = null
    if (doBolsao && conversation.clientId) {
        const client = await Client.findOne({ _id: conversation.clientId, companyId: ctx.companyId }).select("vendedorId").lean()
        const antes = client?.vendedorId ? String(client.vendedorId) : null
        if (await setClientSeller(ctx.companyId, conversation.clientId, responsavelId, actor, "atribuicao")) vendedor = { antes, depois: responsavelId }
    }
    const leadsReatribuidos = await reassignOpenLeads(ctx.companyId, { clientId: conversation.clientId, contactId: conversation.contactId }, responsavelId, actor)

    const acao = anteriorId ? "transferida" : "atribuida"
    const names = await userDisplayNames([responsavelId, anteriorId, ctx.auth.userId])
    const paraNome = names.get(responsavelId) ?? null
    const deNome = anteriorId ? (names.get(anteriorId) ?? null) : null
    await recordConversationEvent({
        companyId: ctx.companyId,
        conversationId: conversation._id,
        tipo: acao,
        dados: acao === "transferida" ? { deId: anteriorId, deNome, paraId: responsavelId, paraNome } : { responsavelId, responsavelNome: paraNome, doBolsao },
        userId: ctx.auth.userId,
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Conversa",
        entidadeId: String(conversation._id),
        acao: "ATRIBUIR",
        antes: { responsavelId: anteriorId, bolsao: doBolsao, ...(vendedor ? { vendedorId: vendedor.antes } : {}) },
        depois: { responsavelId, bolsao: false, acao, leadsReatribuidos, ...(vendedor ? { vendedorId: vendedor.depois } : {}) },
    })
    await publishConversationOwnership(final, "conversation-taken")
    await publishConversationAssigned({
        companyId: ctx.companyId,
        conversationId: String(conversation._id),
        acao,
        deUserId: anteriorId,
        deNome,
        paraUserId: responsavelId,
        paraNome,
        porUserId: ctx.auth.userId,
        porNome: names.get(ctx.auth.userId) ?? null,
        contatoNome: await contactName(ctx, conversation),
    })
    loggerFor({ companyId: ctx.companyId }).info({ conversationId: String(conversation._id), acao, de: anteriorId, para: responsavelId, doBolsao, leadsReatribuidos }, "[atendimento] Conversa atribuída/transferida")
    return { resultado: acao, responsavelId, responsavelNome: paraNome }
}

/**
 * Passa uma conversa COM responsável para outra pessoa, pela movimentação da carteira (issue #88:
 * transferência em lote, aprovação de pedido, início e fim de cobertura). Sem checar permissão nem
 * elegibilidade (o chamador já checou o cliente); gravação condicional sobre o responsável lido.
 * Mesmos efeitos da transferência do Atendimento: não lidas, pílula, auditoria, tempo real, aviso
 * pessoal e encerramento do Agente Vendedor. Devolve se mudou.
 */
export async function handOverConversation(companyId: string, conversation: IConversation, paraId: string, actor: { userId: string; authId?: string }): Promise<boolean> {
    const anteriorId = conversation.responsavelId ? String(conversation.responsavelId) : null
    if (!anteriorId || anteriorId === paraId) return false
    const para = new Types.ObjectId(paraId)
    const now = new Date()
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId, responsavelId: conversation.responsavelId },
        { $set: { responsavelId: para, assumidaEm: now, ...BOLSAO_CLEAR, updatedAt: now } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!updated) return false
    const final = await moveQueueUnreadTo(updated, para, { todas: true })
    const names = await userDisplayNames([paraId, anteriorId, actor.userId])
    const paraNome = names.get(paraId) ?? null
    const deNome = names.get(anteriorId) ?? null
    await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "transferida", dados: { deId: anteriorId, deNome, paraId, paraNome, origem: "carteira" }, userId: actor.userId })
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Conversa", entidadeId: String(conversation._id), acao: "ATRIBUIR", antes: { responsavelId: anteriorId }, depois: { responsavelId: paraId, acao: "transferida", origem: "carteira" } })
    await publishConversationOwnership(final, "conversation-taken")
    const contact = await Contact.findOne({ _id: conversation.contactId, companyId }).select("nome").lean()
    await publishConversationAssigned({
        companyId,
        conversationId: String(conversation._id),
        acao: "transferida",
        deUserId: anteriorId,
        deNome,
        paraUserId: paraId,
        paraNome,
        porUserId: actor.userId,
        porNome: names.get(actor.userId) ?? null,
        contatoNome: contact?.nome ?? "Contato",
    })
    await onAgentConversationTaken(companyId, conversation._id, paraId)
    return true
}

/** Atribui (sem responsável, inclusive do Bolsão) ou transfere (com responsável) uma conversa. */
export async function assignOrTransferConversation(ctx: CompanyContext, conversationId: string, responsavelId: string): Promise<AssignResultDto> {
    await dbConnect()
    assertCanAssign(ctx)
    const conversation = await findScopedConversation(ctx, conversationId)
    const result = await applyAssignment(ctx, conversation, responsavelId, new Map())
    if (result.resultado !== "inalterada") await onAgentConversationTaken(ctx.companyId, conversation._id, responsavelId)
    return result
}

function skipReason(error: unknown): AssignSkipReason {
    if (error instanceof DomainError) {
        if (error.status === 404) return "fora_do_escopo"
        if (error.status === 422) return "nao_elegivel"
        if (error.status === 409) return "ja_mudou"
    }
    return "erro"
}

/**
 * Lote (até `ASSIGN_BATCH_MAX` por chamada — o cliente envia em blocos): cada conversa é atribuída
 * ou transferida conforme o próprio estado; o que falhar entra em `ignoradas` com o motivo.
 */
export async function bulkAssignConversations(ctx: CompanyContext, conversationIds: string[], responsavelId: string): Promise<BulkAssignResultDto> {
    await dbConnect()
    assertCanAssign(ctx)
    const ids = [...new Set(conversationIds)]
    const found = (await Conversation.find({ ...(await conversationScopeFilter(ctx)), _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }).lean()) as IConversation[]
    const byId = new Map(found.map((conversation) => [String(conversation._id), conversation]))
    const cache: ScopeCache = new Map()
    const result: BulkAssignResultDto = { aplicadas: [], ignoradas: [] }
    for (const id of ids) {
        const conversation = byId.get(id)
        if (!conversation) {
            result.ignoradas.push({ id, motivo: "fora_do_escopo" })
            continue
        }
        try {
            const outcome = await applyAssignment(ctx, conversation, responsavelId, cache)
            if (outcome.resultado !== "inalterada") await onAgentConversationTaken(ctx.companyId, conversation._id, responsavelId)
            if (outcome.resultado === "inalterada") result.ignoradas.push({ id, motivo: "ja_responsavel" })
            else result.aplicadas.push({ id, acao: outcome.resultado })
        } catch (error) {
            const motivo = skipReason(error)
            if (motivo === "erro") loggerFor({ companyId: ctx.companyId }).error({ err: error, conversationId: id }, "[atendimento] Falha ao atribuir conversa em lote")
            result.ignoradas.push({ id, motivo })
        }
    }
    return result
}

/**
 * Quem pode receber TODAS as conversas informadas (interseção pelas filiais distintas, só das
 * conversas no escopo de quem atribui). Com uma conversa só, o responsável atual fica de fora.
 */
export async function listAssignableSellers(ctx: CompanyContext, conversationIds: string[]): Promise<AssignableSellerDto[]> {
    await dbConnect()
    assertCanAssign(ctx)
    const ids = [...new Set(conversationIds)].map((id) => new Types.ObjectId(id))
    const conversations = await Conversation.find({ ...(await conversationScopeFilter(ctx)), _id: { $in: ids } })
        .select("_id filialId responsavelId")
        .lean()
    if (conversations.length === 0) return []
    const filiais = [...new Set(conversations.map((conversation) => (conversation.filialId ? String(conversation.filialId) : null)))]
    const excluded = conversations.length === 1 && conversations[0]!.responsavelId ? String(conversations[0]!.responsavelId) : null
    const members = await listCompanyMembers(ctx.companyId)
    const scopes = await Promise.all(members.map((member) => eligibleSellerScope(ctx.companyId, member.id)))
    return members
        .filter((member, index) => member.id !== excluded && filiais.every((filialId) => scopeCoversBranch(scopes[index]!, filialId)))
        .map((member) => ({ id: member.id, nome: member.nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
