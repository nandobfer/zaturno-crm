import mongoose, { Schema, type Model, type Types } from "mongoose"
import { LEAD_EVENT_PATHS, LEAD_EVENT_TYPES, type LeadEventPath, type LeadEventType } from "@/features/funnel/constants"

/** Histórico do lead (`lead_events`): quem, quando, de/para e por qual caminho (FR-026). */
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
}

const leadEventSchema = new Schema<ILeadEvent>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        tipo: { type: String, enum: LEAD_EVENT_TYPES, required: true },
        de: { type: String, default: null },
        para: { type: String, default: null },
        caminho: { type: String, enum: LEAD_EVENT_PATHS, required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        justificativa: { type: String, default: null },
        em: { type: Date, default: Date.now },
    },
    { collection: "lead_events" },
)

leadEventSchema.index({ companyId: 1, leadId: 1, em: -1 })

export const LeadEvent: Model<ILeadEvent> =
    (mongoose.models.LeadEvent as Model<ILeadEvent>) || mongoose.model<ILeadEvent>("LeadEvent", leadEventSchema)
