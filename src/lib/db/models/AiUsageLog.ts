import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Consumo de IA (`ai_usage_logs`): uma linha por chamada, com o uso (feature), o provedor, o
 * modelo, os tokens e o resultado. NUNCA guarda o conteúdo enviado ao modelo nem a resposta —
 * só a empresa (quando houver) e a mensagem de erro do provedor. Expira em 180 dias.
 */
const aiUsageLogSchema = new Schema(
    {
        feature: { type: String, required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        provider: { type: String, required: true },
        model: { type: String, required: true },
        /** Chave do chaveiro usada; `null` = chave do `.env` ou registro anterior ao chaveiro. */
        apiKeyId: { type: String, default: null },
        /** Tentativa do provedor de reserva (fallback). */
        fallback: { type: Boolean, default: false },
        ok: { type: Boolean, required: true },
        error: { type: String, default: null },
        inputTokens: { type: Number, default: null },
        outputTokens: { type: Number, default: null },
        totalTokens: { type: Number, default: null },
        /** Custo cobrado (USD) informado pelo provedor na chamada (Vercel AI Gateway); `null` = não informado. */
        costUsd: { type: Number, default: null },
        durationMs: { type: Number, default: null },
        createdAt: { type: Date, default: Date.now },
    },
    { collection: "ai_usage_logs" },
)

aiUsageLogSchema.index({ feature: 1, createdAt: -1 })
aiUsageLogSchema.index({ companyId: 1, createdAt: -1 })
aiUsageLogSchema.index({ provider: 1, apiKeyId: 1, createdAt: -1 })
aiUsageLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 })

export type IAiUsageLog = InferSchemaType<typeof aiUsageLogSchema> & { _id: Types.ObjectId }

export const AiUsageLog: Model<IAiUsageLog> = (mongoose.models.AiUsageLog as Model<IAiUsageLog>) || mongoose.model<IAiUsageLog>("AiUsageLog", aiUsageLogSchema)
