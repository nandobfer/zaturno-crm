import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import type { LeadStage } from "../constants"
import { checkTransition } from "../utils/transitions"
import { topOrder } from "../utils/ordering"
import { publishLeadMoved, recordLeadEvent } from "./lead-access"
import { createLead, findOpenLead } from "./lead-creation-service"
import { removeClientFromActiveCampaigns } from "@/features/campaigns/services/dispatch-opt-out"

/**
 * Movimentações AUTOMÁTICAS do funil (FR-019), chamadas pelo servidor — nunca pelo cliente:
 * - mensagem recebida (`onInboundMessage`): sem lead em andamento, CRIA o lead — em `lead` para
 *   cliente cadastrado (dono = vendedor do cliente) e em `prospeccao` para contato não
 *   identificado (sem responsável); nunca para quem está em opt-out;
 * - resposta do cliente: registra `respondeuEm` e move `prospeccao → lead`;
 * - primeira cotação: move para `venda_quente`;
 * - opt-out detectado: move para `opt_out` e retira o cliente das campanhas em andamento.
 */

const ACTIVE: LeadStage[] = ["prospeccao", "lead", "venda_quente"]

export async function autoMove(companyId: string, lead: ILead, to: LeadStage, userId: string | null, path: "automatico" | "vinculo" = "automatico"): Promise<ILead | null> {
    const check = checkTransition({ from: lead.etapa, to, path })
    if (!check.ok || lead.etapa === to) return null
    const top = await Lead.findOne({ companyId, etapa: to }).sort({ ordem: 1 }).select("ordem").lean()
    const updated = (await Lead.findOneAndUpdate(
        { _id: lead._id, companyId, etapa: lead.etapa },
        { $set: { etapa: to, ordem: topOrder(top?.ordem), ultimaMovimentacaoEm: new Date() }, _auditContext: { userId: userId ?? SYSTEM_USER } },
        { returnDocument: "after" },
    ).lean()) as ILead | null
    if (!updated) return null
    await recordLeadEvent({ companyId, leadId: lead._id, tipo: "etapa", de: lead.etapa, para: to, caminho: path, userId })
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
    return (await Lead.findOne({ companyId, clientId, etapa: { $in: ACTIVE } }).lean()) as ILead | null
}

interface InboundContact {
    _id: Types.ObjectId
    clientId?: Types.ObjectId | null
    filialId?: Types.ObjectId | null
    optOutEm?: Date | null
}

/** Entrada de mensagem como origem de lead (e resposta, quando o lead já existe). */
export async function onInboundMessage(companyId: string, contact: InboundContact, at = new Date()): Promise<void> {
    if (contact.clientId) {
        if (await activeLead(companyId, contact.clientId)) return onClientReply(companyId, contact.clientId, at)
        const client = await Client.findOne({ _id: contact.clientId, companyId }).select("_id filialId vendedorId optOut").lean()
        if (!client || client.optOut) return
        await createLead({ companyId, etapa: "lead", clientId: client._id, filialId: client.filialId ?? null, responsavelId: client.vendedorId ?? null, respondeuEm: at, origem: "inbound", userId: null })
        return
    }
    if (contact.optOutEm) return
    const open = await findOpenLead(companyId, { contactId: contact._id })
    if (open) {
        if (!open.respondeuEm) await Lead.updateOne({ _id: open._id, companyId }, { $set: { respondeuEm: at } })
        return
    }
    await createLead({ companyId, etapa: "prospeccao", contactId: contact._id, filialId: contact.filialId ?? null, respondeuEm: at, origem: "inbound", userId: null })
}

/** Opt-out de contato ainda sem cliente: o lead dele vai para Opt-out. */
export async function onContactOptOut(companyId: string, contactId: Types.ObjectId | string): Promise<void> {
    const lead = await findOpenLead(companyId, { contactId })
    if (lead) await autoMove(companyId, lead, "opt_out", null)
}

export async function onClientReply(companyId: string, clientId: string | Types.ObjectId, at = new Date()): Promise<void> {
    const lead = await activeLead(companyId, clientId)
    if (!lead) return
    if (!lead.respondeuEm) await Lead.updateOne({ _id: lead._id, companyId }, { $set: { respondeuEm: at } })
    if (lead.etapa === "prospeccao") await autoMove(companyId, { ...lead, respondeuEm: lead.respondeuEm ?? at }, "lead", null)
}

export async function onOptOut(companyId: string, clientId: string | Types.ObjectId): Promise<void> {
    const lead = await activeLead(companyId, clientId)
    if (lead) await autoMove(companyId, lead, "opt_out", null)
    // Opt-out durante o disparo: sai das campanhas em andamento em que ainda está pendente.
    await removeClientFromActiveCampaigns(companyId, clientId)
}

export async function onFirstQuote(companyId: string, lead: ILead, userId: string | null): Promise<void> {
    if (lead.etapa === "prospeccao" || lead.etapa === "lead") await autoMove(companyId, lead, "venda_quente", userId)
}
