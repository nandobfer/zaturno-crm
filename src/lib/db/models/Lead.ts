import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { LEAD_STAGES, OPEN_STAGES, type LeadStage } from "@/features/funnel/constants"

/** Índices únicos de lead ativo (recriados pela migração `funnel-lead-entries`). */
export const ACTIVE_LEAD_PER_CLIENT_INDEX = "active_lead_per_client_v2"
export const ACTIVE_LEAD_PER_CONTACT_INDEX = "active_lead_per_contact"
/** Índice antigo (sem filtro de `clientId`), removido pela migração. */
export const LEGACY_ACTIVE_LEAD_INDEX = "active_lead_per_client"

/**
 * Lead — presença de um cliente (ou de um contato ainda sem cliente) no funil (`leads`).
 * Um lead ATIVO por cliente e, sem cliente, um por contato. Criado SOMENTE por
 * `features/funnel/services/lead-creation-service.ts` (entrada de mensagem, criação manual,
 * importação e envio de campanha — `campanhaOrigemId`). Lead sem cliente (`clientId: null`) aponta para
 * o contato não identificado em `contactId`; ao vincular, recebe o cliente e a filial dele.
 */
export interface ILead {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    clientId: Types.ObjectId | null
    /** Contato de origem; obrigatório enquanto o lead não tem cliente. */
    contactId: Types.ObjectId | null
    /** Filial do cliente; sem cliente, a filial de entrada (pode faltar). */
    filialId: Types.ObjectId | null
    etapa: LeadStage
    ordem: number
    responsavelId: Types.ObjectId | null
    campanhaOrigemId: Types.ObjectId | null
    interesse: number
    motivoPerda: string | null
    /** Última mudança de ETAPA (base de "Dias parado", do interesse e do filtro do kanban). */
    ultimaMovimentacaoEm: Date
    /** Última troca de responsável (GO-DEV-754); ausente em leads antigos. */
    ultimaAtribuicaoEm?: Date | null
    respondeuEm: Date | null
    createdAt?: Date
    updatedAt?: Date
}

const leadSchema = new Schema<ILead>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        etapa: { type: String, enum: LEAD_STAGES, default: "prospeccao" },
        ordem: { type: Number, default: 0 },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        campanhaOrigemId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null },
        interesse: { type: Number, min: 0, max: 5, default: 0 },
        // Obrigatório quando `perdido` — garantido pela transição validada no serviço.
        motivoPerda: { type: String, default: null },
        ultimaMovimentacaoEm: { type: Date, default: Date.now },
        ultimaAtribuicaoEm: { type: Date, default: null },
        respondeuEm: { type: Date, default: null },
    },
    { collection: "leads" },
)

leadSchema.plugin(auditPlugin)
leadSchema.index({ companyId: 1, etapa: 1, ordem: 1 })
leadSchema.index({ companyId: 1, filialId: 1, etapa: 1 })
leadSchema.index({ companyId: 1, responsavelId: 1, etapa: 1 })
// Relatório por campanha e clientes da campanha: leads criados pelo disparo.
leadSchema.index({ companyId: 1, campanhaOrigemId: 1 }, { partialFilterExpression: { campanhaOrigemId: { $type: "objectId" } } })
leadSchema.index(
    { companyId: 1, clientId: 1 },
    {
        unique: true,
        partialFilterExpression: { etapa: { $in: [...OPEN_STAGES] }, clientId: { $type: "objectId" } },
        name: ACTIVE_LEAD_PER_CLIENT_INDEX,
    },
)
leadSchema.index(
    { companyId: 1, contactId: 1 },
    {
        unique: true,
        partialFilterExpression: { etapa: { $in: [...OPEN_STAGES] }, clientId: null, contactId: { $type: "objectId" } },
        name: ACTIVE_LEAD_PER_CONTACT_INDEX,
    },
)

export const Lead: Model<ILead> = (mongoose.models.Lead as Model<ILead>) || mongoose.model<ILead>("Lead", leadSchema)
