import { Types, type ClientSession } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { inTransaction } from "@/lib/db/transaction"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext, SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import type { LeadStage } from "../constants"
import { topOrder } from "../utils/ordering"
import { recordLeadEvent } from "./lead-access"

/**
 * ÚNICO ponto do CRM que cria lead (um teste garante). Origens: entrada de mensagem
 * (`inbound`), criação manual (`manual`), importação (`importacao`) e envio de campanha
 * (`campanha`, evento `campaign.recipient`) e formulário da Meta (`meta_lead_ads`, ZC-96). Idempotente: com lead em andamento para o cliente (ou para o contato
 * sem cliente), devolve o existente em vez de duplicar — inclusive na corrida (índice único).
 */

/** `garimpeiro`: empresa trazida pelo Agente Garimpeiro (ZC-50), na coluna de destino configurada. */
export type LeadOrigin = "inbound" | "manual" | "importacao" | "campanha" | "garimpeiro" | "formulario" | "meta_lead_ads"

export interface CreateLeadInput {
    companyId: string
    /** Coluna do quadro da empresa em que o lead nasce (validada por quem chama). */
    etapa: LeadStage
    /** Cliente do lead; sem cliente, informe `contactId` (contato não identificado). */
    clientId?: Types.ObjectId | string | null
    contactId?: Types.ObjectId | string | null
    filialId: Types.ObjectId | string | null
    responsavelId?: Types.ObjectId | string | null
    interesse?: number
    respondeuEm?: Date | null
    /** Campanha cujo envio criou o lead (origem `campanha`). */
    campanhaOrigemId?: Types.ObjectId | string | null
    /** Execução do Agente Garimpeiro que trouxe o lead (origem `garimpeiro`). */
    garimpagemRunId?: Types.ObjectId | string | null
    /** Mensagem recebida que criou o lead (origem `inbound`, ZC-93). */
    mensagemOrigemId?: Types.ObjectId | string | null
    /** Envio de formulário do site que criou o lead (origem `formulario`, ZC-94). */
    submissaoOrigemId?: Types.ObjectId | string | null
    origem: LeadOrigin
    /** Usuário que criou; `null` = sistema (entrada de mensagem). */
    userId: string | null
    authId?: string
    /** Gravação que só vale junto com o lead NOVO, na mesma transação: se lançar, o lead não é criado. */
    juntoCom?: (lead: ILead, session: ClientSession | undefined) => Promise<void>
}

export interface CreateLeadResult {
    lead: ILead
    created: boolean
}

const oid = (value: Types.ObjectId | string | null | undefined) => (value ? new Types.ObjectId(String(value)) : null)

/** Filtro do lead em andamento do cliente ou, sem cliente, do contato. */
export function openLeadFilter(companyId: string, key: { clientId?: Types.ObjectId | string | null; contactId?: Types.ObjectId | string | null }) {
    const base = { companyId: new Types.ObjectId(companyId), ...OPEN_LEAD_FILTER }
    if (key.clientId) return { ...base, clientId: oid(key.clientId) }
    return { ...base, clientId: null, contactId: oid(key.contactId) }
}

export async function findOpenLead(companyId: string, key: { clientId?: Types.ObjectId | string | null; contactId?: Types.ObjectId | string | null }): Promise<ILead | null> {
    if (!key.clientId && !key.contactId) return null
    return (await Lead.findOne(openLeadFilter(companyId, key)).lean()) as ILead | null
}

/** Lead que a mensagem criou, em qualquer etapa; depois de uma mescla, o que absorveu o original (ZC-93). */
export async function findLeadCreatedBy(companyId: string, messageId: Types.ObjectId | string): Promise<ILead | null> {
    const id = oid(messageId)
    return (await Lead.findOne({ companyId: new Types.ObjectId(companyId), $or: [{ mensagemOrigemId: id }, { mensagensAbsorvidas: id }] }).lean()) as ILead | null
}

/** Lead que o envio de formulário criou, em qualquer etapa; depois de uma mescla, o que absorveu o original (ZC-94). */
export async function findLeadCreatedBySubmission(companyId: string, submissionId: Types.ObjectId | string): Promise<ILead | null> {
    const id = oid(submissionId)
    return (await Lead.findOne({ companyId: new Types.ObjectId(companyId), $or: [{ submissaoOrigemId: id }, { submissoesAbsorvidas: id }] }).lean()) as ILead | null
}

export async function createLead(input: CreateLeadInput): Promise<CreateLeadResult> {
    if (!input.clientId && !input.contactId) throw new Error("Lead precisa de cliente ou de contato")
    const existing = await findOpenLead(input.companyId, input)
    if (existing) return { lead: existing, created: false }

    const top = await Lead.findOne({ companyId: input.companyId, etapa: input.etapa }).sort({ ordem: 1 }).select("ordem").lean()
    const now = new Date()
    let lead: ILead
    try {
        // Lead e histórico juntos: parar no meio não deixa oportunidade sem o fato que a criou (ZC-95).
        lead = await inTransaction(async (session) => {
            const doc = new Lead({
                companyId: new Types.ObjectId(input.companyId),
                clientId: oid(input.clientId),
                contactId: oid(input.contactId),
                filialId: oid(input.filialId),
                etapa: input.etapa,
                ordem: topOrder(top?.ordem),
                responsavelId: oid(input.responsavelId),
                interesse: input.interesse ?? 0,
                respondeuEm: input.respondeuEm ?? null,
                campanhaOrigemId: oid(input.campanhaOrigemId),
                ...(input.garimpagemRunId ? { garimpagem: { runId: oid(input.garimpagemRunId), em: now, desqualificacao: null } } : {}),
                ...(input.mensagemOrigemId ? { mensagemOrigemId: oid(input.mensagemOrigemId) } : {}),
                ...(input.submissaoOrigemId ? { submissaoOrigemId: oid(input.submissaoOrigemId) } : {}),
                ultimaMovimentacaoEm: now,
            })
            doc.set("_auditContext", createAuditContext(input.authId ?? input.userId))
            const saved = (await doc.save({ session })).toObject() as ILead
            await recordLeadEvent({ companyId: input.companyId, leadId: saved._id, tipo: "criacao", de: null, para: saved.etapa, caminho: input.origem, userId: input.userId, em: now }, session)
            await input.juntoCom?.(saved, session)
            return saved
        })
    } catch (error) {
        // Corrida: outro processo criou o lead em andamento no mesmo instante.
        if ((error as { code?: number }).code === 11000) {
            const raced =
                (input.mensagemOrigemId ? await findLeadCreatedBy(input.companyId, input.mensagemOrigemId) : null) ??
                (input.submissaoOrigemId ? await findLeadCreatedBySubmission(input.companyId, input.submissaoOrigemId) : null) ??
                (await findOpenLead(input.companyId, input))
            if (raced) return { lead: raced, created: false }
        }
        throw error
    }

    await recordAudit({
        companyId: input.companyId,
        userId: input.userId ?? SYSTEM_USER,
        authId: input.authId,
        entidade: "Lead",
        entidadeId: String(lead._id),
        acao: "CRIAR",
        depois: {
            etapa: lead.etapa,
            origem: input.origem,
            clientId: lead.clientId ? String(lead.clientId) : null,
            contactId: lead.contactId ? String(lead.contactId) : null,
            responsavelId: lead.responsavelId ? String(lead.responsavelId) : null,
        },
    })
    await publishLeadCreated(lead)
    loggerFor({ companyId: input.companyId }).info({ leadId: String(lead._id), etapa: lead.etapa, origem: input.origem }, "[funil] Lead criado")
    return { lead, created: true }
}

export async function publishLeadCreated(lead: Pick<ILead, "_id" | "companyId" | "filialId" | "etapa">) {
    await publishCompanyEvent({
        companyId: String(lead.companyId),
        filialId: lead.filialId ? String(lead.filialId) : null,
        event: "lead-created",
        payload: { leadId: String(lead._id), etapa: lead.etapa },
    })
}
