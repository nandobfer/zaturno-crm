import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { Client } from "@/lib/db/models/Client"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { inTransaction } from "@/lib/db/transaction"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import type { LeadStage } from "../constants"
import { checkTransition } from "../utils/transitions"
import { leadOrSurvivor } from "../utils/absorbed-lead"
import { topOrder } from "../utils/ordering"
import { publishLeadMoved, recordLeadEvent } from "./lead-access"
import { createLead, findLeadCreatedBy, findOpenLead } from "./lead-creation-service"
import { removeClientFromActiveCampaigns } from "@/features/campaigns/services/dispatch-opt-out"
import { OPT_OUT_STAGE, repliedEntryStage, type FunnelBoardDto } from "../board"
import { getFunnelBoard } from "./funnel-board-service"

/**
 * Movimentações AUTOMÁTICAS do funil, chamadas pelo servidor — nunca pelo cliente. As colunas vêm das
 * automações do quadro da empresa (ZC-29; de fábrica: Prospecção, Lead e Venda quente):
 * - mensagem recebida (`onInboundMessage`): sem lead em andamento, CRIA o lead — na coluna da resposta
 *   (sem ela, na de entrada) para cliente cadastrado (dono = vendedor do cliente) e na coluna de entrada
 *   para contato não identificado (sem responsável); nunca para quem está em opt-out;
 * - resposta do cliente: registra `respondeuEm` e move da coluna de entrada para a da resposta;
 * - primeira cotação: move das colunas de entrada ou resposta para a da primeira cotação;
 * - opt-out detectado: move para `opt_out` e retira o cliente das campanhas em andamento.
 * Automação desligada (`null`) não move nada.
 */

export async function autoMove(companyId: string, lead: ILead, to: LeadStage, userId: string | null, path: "automatico" | "vinculo" = "automatico", board?: FunnelBoardDto): Promise<ILead | null> {
    const check = checkTransition({ from: lead.etapa, to, path }, board ?? (await getFunnelBoard(companyId)))
    if (!check.ok || lead.etapa === to) return null
    const top = await Lead.findOne({ companyId, etapa: to }).sort({ ordem: 1 }).select("ordem").lean()
    const now = new Date()
    const updated = await inTransaction(async (session) => {
        const moved = (await Lead.findOneAndUpdate(
            { _id: lead._id, companyId, etapa: lead.etapa },
            { $set: { etapa: to, ordem: topOrder(top?.ordem), ultimaMovimentacaoEm: now }, _auditContext: { userId: userId ?? SYSTEM_USER } },
            { returnDocument: "after", session },
        ).lean()) as ILead | null
        if (moved) await recordLeadEvent({ companyId, leadId: lead._id, tipo: "etapa", de: lead.etapa, para: to, caminho: path, userId, em: now }, session)
        return moved
    })
    if (!updated) return null
    await recordAudit({
        companyId,
        userId: userId ?? SYSTEM_USER,
        entidade: "Lead",
        entidadeId: String(lead._id),
        acao: "MOVER",
        antes: { etapa: lead.etapa },
        depois: { etapa: to, caminho: path },
    })
    await publishLeadMoved(updated)
    return updated
}

async function activeLead(companyId: string, clientId: string | Types.ObjectId): Promise<ILead | null> {
    return (await Lead.findOne({ companyId, clientId, ...OPEN_LEAD_FILTER }).lean()) as ILead | null
}

interface InboundContact {
    _id: Types.ObjectId
    clientId?: Types.ObjectId | null
    filialId?: Types.ObjectId | null
    optOutEm?: Date | null
}

/** Oportunidade da mensagem recebida: o lead usado (ou nenhum) e se foi ela que o criou. */
export interface InboundLeadResult {
    lead: ILead | null
    created: boolean
}

const NO_LEAD: InboundLeadResult = { lead: null, created: false }

/** Grava na mensagem o lead reutilizado, antes de qualquer efeito nele. Devolve o que vale (o já gravado, se houver). */
export type ClaimReusedLead = (lead: ILead) => Promise<Types.ObjectId>

/**
 * Entrada de mensagem como origem de lead (e resposta, quando o lead já existe). Com `messageId`, o lead criado guarda a
 * mensagem: repetir a mesma mensagem depois de uma falha volta ao lead que ela criou, mesmo já encerrado ou mesclado, em
 * vez de cair em outra oportunidade (ZC-93). Lead reutilizado não guarda a mensagem: `claimReused` registra a escolha antes
 * da resposta, e a retomada aplica a resposta ao mesmo lead por `applyInboundReply`.
 */
export async function onInboundMessage(companyId: string, contact: InboundContact, at = new Date(), messageId: Types.ObjectId | null = null, claimReused?: ClaimReusedLead): Promise<InboundLeadResult> {
    const original = messageId ? await findLeadCreatedBy(companyId, messageId) : null
    if (original) return { lead: original, created: true }
    const createdByMessage = (lead: ILead) => Boolean(messageId && String(lead.mensagemOrigemId ?? "") === String(messageId))
    const origin = messageId ? { mensagemOrigemId: messageId } : {}
    // Outra entrada criou o lead ao mesmo tempo: também é reutilização.
    const settle = async (result: { lead: ILead; created: boolean }): Promise<InboundLeadResult> => {
        const created = result.created || createdByMessage(result.lead)
        if (!created) await claimReused?.(result.lead)
        return { lead: result.lead, created }
    }
    if (contact.clientId) {
        const active = await activeLead(companyId, contact.clientId)
        if (active) {
            await applyInboundReply(companyId, claimReused ? await claimReused(active) : active._id, at)
            return { lead: active, created: false }
        }
        const client = await Client.findOne({ _id: contact.clientId, companyId }).select("_id filialId vendedorId optOut").lean()
        if (!client || client.optOut) return NO_LEAD
        const board = await getFunnelBoard(companyId)
        const result = await createLead({ companyId, etapa: repliedEntryStage(board), clientId: client._id, filialId: client.filialId ?? null, responsavelId: client.vendedorId ?? null, respondeuEm: at, origem: "inbound", userId: null, ...origin })
        return settle(result)
    }
    if (contact.optOutEm) return NO_LEAD
    const open = await findOpenLead(companyId, { contactId: contact._id })
    if (open) {
        await applyInboundReply(companyId, claimReused ? await claimReused(open) : open._id, at)
        return { lead: open, created: false }
    }
    const board = await getFunnelBoard(companyId)
    const result = await createLead({ companyId, etapa: board.automacoes.entrada, contactId: contact._id, filialId: contact.filialId ?? null, respondeuEm: at, origem: "inbound", userId: null, ...origin })
    return settle(result)
}

/** Opt-out de contato ainda sem cliente: o lead dele vai para Opt-out. */
export async function onContactOptOut(companyId: string, contactId: Types.ObjectId | string): Promise<void> {
    const lead = await findOpenLead(companyId, { contactId })
    if (lead) await autoMove(companyId, lead, OPT_OUT_STAGE, null)
}

export async function onClientReply(companyId: string, clientId: string | Types.ObjectId, at = new Date()): Promise<void> {
    const lead = await activeLead(companyId, clientId)
    if (lead) await replyToLead(companyId, lead, at)
}

/** Resposta aplicada ao lead já escolhido para a mensagem (pode repetir). Mesclado, vale o que ficou; encerrado, não muda. */
export async function applyInboundReply(companyId: string, leadId: Types.ObjectId, at: Date): Promise<void> {
    const lead = (await Lead.findOne({ ...leadOrSurvivor(leadId), companyId, ...OPEN_LEAD_FILTER }).lean()) as ILead | null
    if (lead) await replyToLead(companyId, lead, at)
}

async function replyToLead(companyId: string, lead: ILead, at: Date): Promise<void> {
    if (!lead.respondeuEm) await Lead.updateOne({ _id: lead._id, companyId }, { $set: { respondeuEm: at } })
    // Lead só de contato, ainda sem cliente, fica na coluna em que está.
    if (!lead.clientId) return
    const board = await getFunnelBoard(companyId)
    const { entrada, resposta } = board.automacoes
    if (resposta && lead.etapa === entrada) await autoMove(companyId, { ...lead, respondeuEm: lead.respondeuEm ?? at }, resposta, null, "automatico", board)
}

export async function onOptOut(companyId: string, clientId: string | Types.ObjectId): Promise<void> {
    const lead = await activeLead(companyId, clientId)
    if (lead) await autoMove(companyId, lead, OPT_OUT_STAGE, null)
    // Opt-out durante o disparo: sai das campanhas em andamento em que ainda está pendente.
    await removeClientFromActiveCampaigns(companyId, clientId)
}

export async function onFirstQuote(companyId: string, lead: ILead, userId: string | null): Promise<void> {
    const board = await getFunnelBoard(companyId)
    const { entrada, resposta, primeiraCotacao } = board.automacoes
    if (primeiraCotacao && (lead.etapa === entrada || lead.etapa === resposta)) await autoMove(companyId, lead, primeiraCotacao, userId, "automatico", board)
}
