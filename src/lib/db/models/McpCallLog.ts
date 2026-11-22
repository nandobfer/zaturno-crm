import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Registro de cada chamada de ferramenta do MCP (`mcp_call_logs`, ZC-19), para diagnóstico: ferramenta,
 * resultado, código e duração. NUNCA guarda argumentos nem resposta (podem ter dado sensível). Expira em 30 dias.
 */
const mcpCallLogSchema = new Schema(
    {
        tokenId: { type: Schema.Types.ObjectId, ref: "PersonalApiToken", required: true },
        userId: { type: String, required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        ferramenta: { type: String, required: true },
        ok: { type: Boolean, required: true },
        status: { type: Number, default: null },
        codigo: { type: String, default: null },
        duracaoMs: { type: Number, required: true },
        em: { type: Date, default: Date.now },
    },
    { collection: "mcp_call_logs" },
)

export const MCP_CALL_LOG_TTL_SECONDS = 30 * 24 * 60 * 60

mcpCallLogSchema.index({ em: 1 }, { expireAfterSeconds: MCP_CALL_LOG_TTL_SECONDS })
mcpCallLogSchema.index({ tokenId: 1, em: -1 })
mcpCallLogSchema.index({ companyId: 1, em: -1 })

export type IMcpCallLog = InferSchemaType<typeof mcpCallLogSchema> & { _id: Types.ObjectId }

export const McpCallLog: Model<IMcpCallLog> = (mongoose.models.McpCallLog as Model<IMcpCallLog>) || mongoose.model<IMcpCallLog>("McpCallLog", mcpCallLogSchema)
