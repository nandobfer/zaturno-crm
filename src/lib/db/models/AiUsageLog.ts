import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Consumo de IA (`ai_usage_logs`): uma linha por chamada, com o uso (feature), o provedor, o
 * modelo, os tokens e o resultado. NUNCA guarda o conteúdo enviado ao modelo nem a resposta —
 * só a empresa (quando houver) e a mensagem de erro do provedor. Expira em 180 dias. Desde a ZC-63 guarda também
 * o custo de tabela (`listCost`), os tokens separados e o custo informado pelo OpenCode Go (`billing`).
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
        /**
         * Custo cobrado (USD) informado pelo provedor na chamada: Vercel AI Gateway (`gateway.cost`) e OpenCode Go
         * (`usage.cost + usage.opencode.allowance`); `null` = não informado.
         */
        costUsd: { type: Number, default: null },
        /** Início da chamada (ZC-63): vale para a janela de pico do DeepSeek. */
        startedAt: { type: Date, default: null },
        /** Tokens separados (ZC-63, `inputTokenDetails`/`outputTokenDetails` da SDK); `null` = o provedor não informou. */
        tokenDetails: {
            type: new Schema(
                { noCache: { type: Number, default: null }, cacheRead: { type: Number, default: null }, cacheWrite: { type: Number, default: null }, output: { type: Number, default: null }, reasoning: { type: Number, default: null } },
                { _id: false },
            ),
            default: null,
        },
        /** Custo de tabela (ZC-63): valor, origem, preço congelado, estimado e o motivo quando não há preço. */
        listCost: { type: Schema.Types.Mixed, default: undefined },
        /** OpenCode Go: origem da cobrança, dólares descontados da cota e o `list_cost` informados pela resposta. */
        billing: {
            type: new Schema({ source: { type: String, default: null }, allowanceUsd: { type: Number, default: null }, listCostUsd: { type: Number, default: null } }, { _id: false }),
            default: null,
        },
        durationMs: { type: Number, default: null },
        /** Referência do turno que gerou a chamada (ZC-91: id da resposta do Agente Assistente); `null` nos demais usos. */
        turnRef: { type: String, default: null },
        createdAt: { type: Date, default: Date.now },
    },
    { collection: "ai_usage_logs" },
)

aiUsageLogSchema.index({ feature: 1, createdAt: -1 })
aiUsageLogSchema.index({ companyId: 1, createdAt: -1 })
aiUsageLogSchema.index({ provider: 1, apiKeyId: 1, createdAt: -1 })
aiUsageLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 })

export type IAiUsageLog = InferSchemaType<typeof aiUsageLogSchema> & { _id: Types.ObjectId }

/**
 * Nome próprio do modelo (ZC-75): a biblioteca `@nandobfer/integracoes/ia` registra um `AiUsageLog` na MESMA coleção com
 * outro schema (sem `companyId`, retenção de 90 dias). Com o nome do CRM, nenhum dos dois toma o lugar do outro no
 * Mongoose, seja qual for a ordem de carga; a biblioteca usa este modelo por `configureIaServer({ models })`.
 */
const MODEL_NAME = "ZaturnoAiUsageLog"

export const AiUsageLog: Model<IAiUsageLog> = (mongoose.models[MODEL_NAME] as Model<IAiUsageLog>) || mongoose.model<IAiUsageLog>(MODEL_NAME, aiUsageLogSchema)
