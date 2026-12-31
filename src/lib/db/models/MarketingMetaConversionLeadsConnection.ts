import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import type { Stage, Configuration } from "@/features/marketing/conversions/destinations/meta-conversion-leads/types"
import { CONNECTION_MODES, type ConnectionMode } from "@/features/marketing/conversions/destinations/meta-whatsapp/constants"

export interface LeadConnection extends Configuration {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    revisao: number
    configuracao: number
    inicio: Date
    etapas: Stage[]
    versoes: Array<Configuration & { etapas: Stage[]; inicio: Date; fim: Date; configuracao: number }>
    historico: Array<{ em: Date; por: string; acao: string; revisao: number }>
    modo: ConnectionMode
    ativadaEm: Date | null
    atencao: string | null
    credencial: EncryptedSecret
    verificacao: { em: Date; ok: boolean } | null
    teste: { em: Date; resultado: string } | null
    confirmacaoAtivacao: { hash: string; revisao: number; expiraEm: Date } | null
    usadaEm?: Date
}
const schema = new Schema<LeadConnection>(
    {
        companyId: { type: Schema.Types.ObjectId, required: true },
        nome: { type: String, required: true },
        datasetId: { type: String, required: true },
        formularios: [String],
        etapas: [Schema.Types.Mixed],
        versoes: [Schema.Types.Mixed],
        historico: [Schema.Types.Mixed],
        revisao: { type: Number, default: 1 },
        configuracao: { type: Number, default: 1 },
        inicio: { type: Date, required: true },
        modo: { type: String, enum: CONNECTION_MODES, default: "simulacao" },
        ativadaEm: { type: Date, default: null },
        credencial: { type: Schema.Types.Mixed, required: true, select: false },
        confirmacaoAtivacao: { type: Schema.Types.Mixed, default: null, select: false },
        verificacao: { type: Schema.Types.Mixed, default: null },
        teste: { type: Schema.Types.Mixed, default: null },
        atencao: { type: String, default: null },
        usadaEm: Date,
    },
    { collection: "marketing_meta_conversion_leads_connections" },
)
// O índice multikey disputa cada formulário na própria gravação de ativação.
schema.index({ companyId: 1, formularios: 1 }, { unique: true, partialFilterExpression: { modo: "transmissao" } })
schema.index({ companyId: 1, modo: 1 })
export const MarketingMetaConversionLeadsConnection: Model<LeadConnection> =
    (mongoose.models.MarketingMetaConversionLeadsConnection as Model<LeadConnection>) || mongoose.model<LeadConnection>("MarketingMetaConversionLeadsConnection", schema)
