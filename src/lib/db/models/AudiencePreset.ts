import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { AUDIENCE_PRESET_ICONS, type AudiencePresetIcon } from "@/features/audience-presets/constants"

/**
 * Público pronto das campanhas (`audience_presets`, Configurações › Públicos prontos, #197): nome,
 * descrição, ícone e os filtros do segmento (sem filiais nem lista). Na campanha, aplicar copia os
 * filtros — a campanha não guarda o vínculo. `padrao` marca os públicos que toda empresa recebe.
 * Nome único por empresa (`chave`).
 */
export interface IAudiencePreset {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    /** Nome normalizado (sem acento e caixa) para a unicidade. */
    chave: string
    descricao: string
    icone: AudiencePresetIcon
    filtros: Record<string, unknown>
    ativo: boolean
    ordem: number
    /** Público padrão (ex.: `reativar_inativos`); `null` = criado pela empresa. */
    padrao: string | null
    createdAt?: Date
    updatedAt?: Date
}

const audiencePresetSchema = new Schema<IAudiencePreset>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true, trim: true, maxlength: 60 },
        chave: { type: String, required: true },
        descricao: { type: String, trim: true, default: "", maxlength: 140 },
        icone: { type: String, enum: AUDIENCE_PRESET_ICONS, required: true },
        filtros: { type: Schema.Types.Mixed, default: {} },
        ativo: { type: Boolean, default: true },
        ordem: { type: Number, default: 0 },
        padrao: { type: String, default: null },
    },
    { collection: "audience_presets", minimize: false },
)

audiencePresetSchema.plugin(auditPlugin)
audiencePresetSchema.index({ companyId: 1, chave: 1 }, { unique: true })
audiencePresetSchema.index({ companyId: 1, padrao: 1 }, { unique: true, partialFilterExpression: { padrao: { $type: "string" } } })
audiencePresetSchema.index({ companyId: 1, ordem: 1 })

export const AudiencePreset: Model<IAudiencePreset> = (mongoose.models.AudiencePreset as Model<IAudiencePreset>) || mongoose.model<IAudiencePreset>("AudiencePreset", audiencePresetSchema)
