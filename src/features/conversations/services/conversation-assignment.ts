import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { clientPurchaseStatus, getPurchaseRules, type PurchaseRules } from "@/features/clients/services/purchase-status-service"
import { resolveConversationOwner, type BolsaoMotivo, type OwnerDecision } from "../utils/bolsao"
import { publishConversationOwnership, publishConversationUpdated, recordConversationEvent } from "./conversation-events"
import { isEligibleSeller } from "./seller-eligibility"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { isReturnedAwaitingClient } from "@/features/sales-agent/utils/rules"
import { coverageProvisorioFor } from "@/features/portfolios/services/effective-seller"

/**
 * Atribuição automática pela regra da carteira (GO-DEV-708). Só age em conversa SEM responsável:
 * atribui ao vendedor (ou ao responsável do destinatário da campanha) ou marca como Bolsão.
 * Idempotente: sem mudança, nada é gravado (sem pílula, auditoria nem evento duplicados).
 */

export type AssignmentOrigin = "inbound" | "campanha" | "vinculo" | "devolucao" | "migracao" | "agente" | "carteira"
export type AssignmentOutcome = "atribuida" | "bolsao" | "inalterada"

interface EvaluateOptions {
    origem: AssignmentOrigin
    /** Responsável do destinatário da campanha (vendedor da carteira ou rodízio). */
    candidatoId?: string | null
    /** Regras de situação de compra já carregadas (migração em lote). */
    rules?: PurchaseRules
}

export async function decideConversationOwner(
    conversation: Pick<IConversation, "companyId" | "clientId" | "filialId"> & { bolsaoMotivo?: IConversation["bolsaoMotivo"] },
    options: Partial<EvaluateOptions> = {},
): Promise<OwnerDecision> {
    const companyId = String(conversation.companyId)
    const client = conversation.clientId
        ? await Client.findOne({ _id: conversation.clientId, companyId }).select("_id filialId vendedorId ultimaCompraEm").lean()
        : null
    if (!client) return resolveConversationOwner({ clientId: null, situacao: null, vendedorId: null, vendedorElegivel: false })
    const rules = options.rules ?? (await getPurchaseRules(companyId))
    const situacao = clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm).status
    const filialId = conversation.filialId ? String(conversation.filialId) : client.filialId ? String(client.filialId) : null
    const titularId = client.vendedorId ? String(client.vendedorId) : null
    const candidatoId = options.candidatoId ?? null
    // Conversa que entrou no Bolsão por `sem_compra` (regra anterior da campanha, issue #5) fica lá até alguém assumir.
    const campanha = conversation.bolsaoMotivo === "sem_compra"
    // Reserva vencida (issue #245): fica no Bolsão até alguém assumir; um novo envio de campanha com responsável decide de novo.
    const reservaVencida = conversation.bolsaoMotivo === "reserva_vencida"
    const needsCheck = Boolean(candidatoId) || (!reservaVencida && situacao !== "inativo" && !(campanha && situacao === "sem_compra"))
    // Cobertura temporária (issue #88): o provisório elegível recebe no lugar do titular (o dono não muda).
    const provisorioId = needsCheck && titularId && !candidatoId ? await coverageProvisorioFor(companyId, titularId) : null
    const vendedorId = provisorioId && (await isEligibleSeller(companyId, provisorioId, filialId)) ? provisorioId : titularId
    const [vendedorElegivel, candidatoElegivel] = await Promise.all([
        needsCheck && vendedorId && !candidatoId ? isEligibleSeller(companyId, vendedorId, filialId) : Promise.resolve(false),
        needsCheck && candidatoId ? isEligibleSeller(companyId, candidatoId, filialId) : Promise.resolve(false),
    ])
    return resolveConversationOwner({ clientId: String(client._id), situacao, vendedorId, vendedorElegivel, candidatoId, candidatoElegivel, campanha, reservaVencida })
}

/**
 * Não lidas da fila sem responsável passam a ser de quem recebeu a conversa. Com `todas`
 * (atribuir/transferir — GO-DEV-710), TODO o pendente passa: o da fila e o do responsável anterior.
 */
export async function moveQueueUnreadTo(conversation: IConversation, userId: Types.ObjectId, options: { todas?: boolean } = {}): Promise<IConversation> {
    const pending = (conversation.naoLidas ?? []).filter((item) => options.todas || item.userId === null).reduce((sum, item) => sum + item.total, 0)
    const naoLidas = pending ? [{ userId, total: pending }] : []
    await Conversation.updateOne({ _id: conversation._id }, { $set: { naoLidas } })
    return { ...conversation, naoLidas }
}

async function assignAutomatically(conversation: IConversation, userId: string, motivo: "carteira" | "rodizio", origem: AssignmentOrigin): Promise<AssignmentOutcome> {
    const now = new Date()
    const me = new Types.ObjectId(userId)
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: conversation.companyId, responsavelId: null },
        { $set: { responsavelId: me, assumidaEm: now, bolsaoDesde: null, bolsaoMotivo: null, updatedAt: now } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    // Alguém assumiu no meio do caminho: quem assumiu primeiro fica com a conversa.
    if (!updated) return "inalterada"
    const final = await moveQueueUnreadTo(updated, me)
    const companyId = String(conversation.companyId)
    const responsavelNome = (await userDisplayNames([userId])).get(userId) ?? null
    await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "atribuida_auto", dados: { responsavelId: userId, responsavelNome, motivo, origem } })
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "Conversa",
        entidadeId: String(conversation._id),
        acao: "ATRIBUIR",
        antes: { responsavelId: null, bolsao: Boolean(conversation.bolsaoDesde) },
        depois: { responsavelId: userId, motivo, origem },
    })
    await publishConversationOwnership(final, "conversation-taken", { automatica: true })
    return "atribuida"
}

/** Marca a conversa sem responsável no Bolsão (também usada na passagem do Agente Vendedor). */
export async function sendToBolsao(conversation: IConversation, motivo: BolsaoMotivo, origem: AssignmentOrigin): Promise<AssignmentOutcome> {
    if (conversation.bolsaoDesde && conversation.bolsaoMotivo === motivo) return "inalterada"
    const entering = !conversation.bolsaoDesde
    const updated = (await Conversation.findOneAndUpdate(
        { _id: conversation._id, companyId: conversation.companyId, responsavelId: null, $or: [{ bolsaoDesde: null }, { bolsaoMotivo: { $ne: motivo } }] },
        { $set: { bolsaoDesde: conversation.bolsaoDesde ?? new Date(), bolsaoMotivo: motivo } },
        { returnDocument: "after" },
    ).lean()) as IConversation | null
    if (!updated) return "inalterada"
    const companyId = String(conversation.companyId)
    // Só a ENTRADA no Bolsão vira pílula e auditoria; trocar o motivo só atualiza a marca.
    if (entering) {
        await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "bolsao", dados: { motivo, origem } })
        await recordAudit({ companyId, userId: SYSTEM_USER, entidade: "Conversa", entidadeId: String(conversation._id), acao: "ATRIBUIR", antes: { responsavelId: null, bolsao: false }, depois: { bolsao: true, motivo, origem } })
    }
    await publishConversationUpdated(updated)
    return "bolsao"
}

/**
 * Aplica a regra a uma conversa sem responsável (lida do banco se for o id). Conversa devolvida ao
 * Agente Vendedor e ainda sem mensagem do cliente fica com o agente (nem vendedor, nem Bolsão).
 */
export async function evaluateConversationOwner(input: IConversation | Types.ObjectId | string, options: EvaluateOptions): Promise<AssignmentOutcome> {
    const conversation = (typeof input === "string" || input instanceof Types.ObjectId ? await Conversation.findById(input).lean() : input) as IConversation | null
    if (!conversation || conversation.responsavelId || isReturnedAwaitingClient(conversation.agente)) return "inalterada"
    try {
        const decision = await decideConversationOwner(conversation, options)
        return decision.tipo === "atribuir"
            ? await assignAutomatically(conversation, decision.userId, decision.motivo, options.origem)
            : await sendToBolsao(conversation, decision.motivo, options.origem)
    } catch (error) {
        loggerFor({ companyId: String(conversation.companyId) }).error({ err: error, conversationId: String(conversation._id), origem: options.origem }, "[bolsao] Falha ao aplicar a regra da carteira")
        throw error
    }
}

/** Para fora do Bolsão (quem assumiu limpa a marca na mesma gravação condicional). */
export const BOLSAO_CLEAR = { bolsaoDesde: null, bolsaoMotivo: null } as const
