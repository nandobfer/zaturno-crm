import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configuração de um uso de IA (`ai_feature_settings`), GLOBAL: um documento por uso
 * (`sales-agent`, `summary`). O conteúdo é validado pelo schema Zod do uso ao ler e ao gravar.
 */
export interface IAiFeatureSettings {
    _id: Types.ObjectId
    feature: string
    settings: Record<string, unknown>
    updatedBy: string | null
    updatedAt: Date
}

const aiFeatureSettingsSchema = new Schema<IAiFeatureSettings>(
    {
        feature: { type: String, required: true },
        settings: { type: Schema.Types.Mixed, default: {} },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "ai_feature_settings", minimize: false },
)

aiFeatureSettingsSchema.index({ feature: 1 }, { unique: true })

export const AiFeatureSettings: Model<IAiFeatureSettings> =
    (mongoose.models.AiFeatureSettings as Model<IAiFeatureSettings>) || mongoose.model<IAiFeatureSettings>("AiFeatureSettings", aiFeatureSettingsSchema)
