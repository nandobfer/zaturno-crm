import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Contador por token e por minuto do limite de uso do MCP (`mcp_rate_buckets`, ZC-19). Janela fixa com `$inc`
 * atômico — funciona igual na Vercel e no Docker, sem Redis. Expira sozinho em 10 minutos.
 */
const mcpRateBucketSchema = new Schema(
    {
        tokenId: { type: Schema.Types.ObjectId, ref: "PersonalApiToken", required: true },
        janela: { type: Date, required: true },
        total: { type: Number, default: 0 },
    },
    { collection: "mcp_rate_buckets" },
)

mcpRateBucketSchema.index({ tokenId: 1, janela: 1 }, { unique: true })
mcpRateBucketSchema.index({ janela: 1 }, { expireAfterSeconds: 10 * 60 })

export type IMcpRateBucket = InferSchemaType<typeof mcpRateBucketSchema> & { _id: Types.ObjectId }

export const McpRateBucket: Model<IMcpRateBucket> =
    (mongoose.models.McpRateBucket as Model<IMcpRateBucket>) || mongoose.model<IMcpRateBucket>("McpRateBucket", mcpRateBucketSchema)
