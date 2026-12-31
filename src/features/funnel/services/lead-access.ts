import { Types, type ClientSession } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent, type ILeadEventSale } from "@/lib/db/models/LeadEvent"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { ScopeFieldMap } from "@/lib/permissions/scope-query"
import { publishCompanyEvent, userChannel } from "@/lib/pusher/channels"
import { newMarker } from "@/features/marketing/conversions/marker"
import type { LeadEventPath, LeadEventType } from "../constants"

/** Escopo dos leads: `filial → filialId`, `carteira → responsavelId` (próprios e sem responsável). */
export const LEAD_SCOPE_FIELDS: ScopeFieldMap = { filial: "filialId", carteira: "responsavelId" }

export const leadNotFound = () => new DomainError(404, "Lead não encontrado")

export async function leadScopeFilter(ctx: CompanyContext, viewKey: PermissionKey = "funnel.view") {
    return ctx.scopedFilter(viewKey, LEAD_SCOPE_FIELDS)
}

export async function findScopedLead(ctx: CompanyContext, leadId: string, viewKey: PermissionKey = "funnel.view"): Promise<ILead> {
    if (!Types.ObjectId.isValid(leadId)) throw leadNotFound()
    const lead = await Lead.findOne({ ...(await leadScopeFilter(ctx, viewKey)), _id: leadId }).lean()
    if (!lead) throw leadNotFound()
    return lead as ILead
}

export interface LeadEventInput {
    companyId: string
    leadId: Types.ObjectId | string
    tipo: LeadEventType
    de: string | null
    para: string | null
    caminho: LeadEventPath
    userId: string | null
    justificativa?: string | null
    /** Quando aconteceu (padrão: agora). */
    em?: Date
    /** Cotação aceita na mesma transação (entrada na Venda). */
    venda?: ILeadEventSale | null
}

/** Eventos que podem ser um marco comercial: nascem com a pendência das conversões do Marketing (ZC-95). */
const CONVERSION_EVENTS: readonly LeadEventType[] = ["criacao", "etapa", "reabertura", "cotacao"]

/** Com `session`, o evento é gravado junto com o fato que ele conta. */
export async function recordLeadEvent({ em: when, venda, ...input }: LeadEventInput, session?: ClientSession) {
    const em = when ?? new Date()
    const event = { ...input, em, ...(CONVERSION_EVENTS.includes(input.tipo) ? { marketing: { ...newMarker(em), venda: venda ?? null } } : {}) }
    if (session) await LeadEvent.create([event], { session })
    else await LeadEvent.create(event)
}

/** Eventos de tempo real do funil (depois de persistir e auditar). */
export async function publishLeadMoved(lead: Pick<ILead, "_id" | "companyId" | "filialId" | "etapa" | "ordem" | "responsavelId">) {
    return publishCompanyEvent({
        companyId: String(lead.companyId),
        filialId: lead.filialId ? String(lead.filialId) : null,
        event: "lead-moved",
        payload: { leadId: String(lead._id), etapa: lead.etapa, ordem: lead.ordem, responsavelId: lead.responsavelId ? String(lead.responsavelId) : null },
    })
}

export async function publishLeadAssigned(lead: Pick<ILead, "_id" | "companyId" | "filialId">, responsavelId: string | null) {
    await publishCompanyEvent({
        companyId: String(lead.companyId),
        filialId: lead.filialId ? String(lead.filialId) : null,
        event: "lead-assigned",
        payload: { leadId: String(lead._id), responsavelId },
        extraChannels: responsavelId ? [userChannel(responsavelId)] : [],
    })
}
