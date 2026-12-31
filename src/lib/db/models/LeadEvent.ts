import mongoose, { Schema, type Model, type Types } from "mongoose"
import { personIdOrNull } from "@/lib/db/person-id"
import { queueMarkerFields, type QueueMarker } from "@/features/marketing/conversions/marker"
import { LEAD_EVENT_PATHS, LEAD_EVENT_TYPES, type LeadEventPath, type LeadEventType } from "@/features/funnel/constants"

/** Venda confirmada na mesma transação do movimento (ZC-95). */
export interface ILeadEventSale {
    quoteId: Types.ObjectId
    valor: number
    moeda: string
}

/** Pendência das conversões do Marketing (ZC-95), só nos eventos que podem ser um marco comercial. */
export interface ILeadEventMarketing extends QueueMarker {
    venda: ILeadEventSale | null
}

/** Histórico do lead (`lead_events`): quem, quando, de/para e por qual caminho. */
export interface ILeadEvent {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    leadId: Types.ObjectId
    tipo: LeadEventType
    de: string | null
    para: string | null
    caminho: LeadEventPath
    userId: Types.ObjectId | null
    /** Movimento manual fora da categorização automática: texto informado pelo usuário. */
    justificativa: string | null
    em: Date
    marketing?: ILeadEventMarketing | null
}

const leadEventSchema = new Schema<ILeadEvent>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        tipo: { type: String, enum: LEAD_EVENT_TYPES, required: true },
        de: { type: String, default: null },
        para: { type: String, default: null },
        caminho: { type: String, enum: LEAD_EVENT_PATHS, required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", default: null, set: personIdOrNull },
        justificativa: { type: String, default: null },
        em: { type: Date, default: Date.now },
        marketing: {
            type: new Schema<ILeadEventMarketing>(
                {
                    ...queueMarkerFields,
                    venda: {
                        type: new Schema<ILeadEventSale>({ quoteId: { type: Schema.Types.ObjectId, ref: "Quote", required: true }, valor: { type: Number, required: true }, moeda: { type: String, required: true } }, { _id: false }),
                        default: null,
                    },
                },
                { _id: false },
            ),
            default: undefined,
        },
    },
    { collection: "lead_events" },
)

leadEventSchema.index({ companyId: 1, leadId: 1, em: -1 })
// Fila das conversões do Marketing: a rotina procura as pendências de todas as empresas.
leadEventSchema.index({ "marketing.proximaEm": 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })

export const LeadEvent: Model<ILeadEvent> =
    (mongoose.models.LeadEvent as Model<ILeadEvent>) || mongoose.model<ILeadEvent>("LeadEvent", leadEventSchema)
