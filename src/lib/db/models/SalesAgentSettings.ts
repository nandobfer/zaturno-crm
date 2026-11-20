import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { SalesAgentConfig } from "@/features/sales-agent/schemas"

/**
 * Configuração do Agente Vendedor da empresa (`sales_agent_settings`, uma por empresa). As seções
 * são validadas pelos schemas Zod da feature; o interruptor `ativo` nasce desligado.
 */
export interface ISalesAgentSettings extends SalesAgentConfig {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    ativo: boolean
    ativadoEm: Date | null
    updatedBy: string | null
    updatedAt: Date
}

const salesAgentSettingsSchema = new Schema<ISalesAgentSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ativo: { type: Boolean, default: false },
        ativadoEm: { type: Date, default: null },
        geral: { type: Schema.Types.Mixed, default: {} },
        qualificacao: { type: Schema.Types.Mixed, default: [] },
        conhecimento: { type: Schema.Types.Mixed, default: {} },
        assuntos: { type: Schema.Types.Mixed, default: {} },
        oportunidades: { type: Schema.Types.Mixed, default: {} },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "sales_agent_settings", minimize: false },
)

salesAgentSettingsSchema.index({ companyId: 1 }, { unique: true })

export const SalesAgentSettings: Model<ISalesAgentSettings> =
    (mongoose.models.SalesAgentSettings as Model<ISalesAgentSettings>) || mongoose.model<ISalesAgentSettings>("SalesAgentSettings", salesAgentSettingsSchema)
