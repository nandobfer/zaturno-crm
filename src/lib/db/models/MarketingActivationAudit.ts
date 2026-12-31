import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Decisão de transmitir por um vínculo da Meta Ads (`marketing_activation_audits`, ZC-99), gravada na transação da
 * ativação. `audit_logs` é capped e o Mongo não aceita escrita transacional nela: o evento nasce aqui e é copiado para lá.
 */
export interface IMarketingActivationAudit {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conexaoId: Types.ObjectId
    revisao: number
    acao: "ativacao"
    /** Documento da trilha, sem credencial. */
    evento: Record<string, unknown>
    /** Quando chegou a `audit_logs`; `null` = a rotina ainda vai copiar. */
    copiadaEm: Date | null
}

const activationAuditSchema = new Schema<IMarketingActivationAudit>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conexaoId: { type: Schema.Types.ObjectId, ref: "MarketingMetaWebConnection", required: true },
        revisao: { type: Number, required: true },
        acao: { type: String, enum: ["ativacao"], required: true },
        evento: { type: Schema.Types.Mixed, required: true },
        copiadaEm: { type: Date, default: null },
    },
    { collection: "marketing_activation_audits" },
)
activationAuditSchema.index({ companyId: 1, conexaoId: 1, revisao: 1, acao: 1 }, { unique: true })
activationAuditSchema.index({ copiadaEm: 1 }, { partialFilterExpression: { copiadaEm: null } })

export const MarketingActivationAudit: Model<IMarketingActivationAudit> =
    (mongoose.models.MarketingActivationAudit as Model<IMarketingActivationAudit>) || mongoose.model<IMarketingActivationAudit>("MarketingActivationAudit", activationAuditSchema)
