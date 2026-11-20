import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { STORAGE_OPERATIONS, STORAGE_USAGE_RETENTION_DAYS } from "@/lib/storage/usage-events"

/**
 * Consumo do storage S3 (`storage_usage_logs`): uma linha por operação (gravação ou acesso), com a
 * empresa e o recurso tirados da chave, o volume quando conhecido e o resultado. NUNCA guarda a
 * chave nem o nome do arquivo. Expira em 180 dias.
 */
const storageUsageLogSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        resource: { type: String, required: true },
        operation: { type: String, enum: STORAGE_OPERATIONS, required: true },
        category: { type: String, enum: ["gravacao", "acesso"], required: true },
        /** `browser` | `server` nas URLs assinadas; `null` nas operações feitas pelo servidor. */
        audience: { type: String, default: null },
        ok: { type: Boolean, required: true },
        error: { type: String, default: null },
        bytes: { type: Number, default: null },
        durationMs: { type: Number, default: null },
        createdAt: { type: Date, default: Date.now },
    },
    { collection: "storage_usage_logs" },
)

storageUsageLogSchema.index({ companyId: 1, createdAt: -1 })
storageUsageLogSchema.index({ resource: 1, createdAt: -1 })
storageUsageLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: STORAGE_USAGE_RETENTION_DAYS * 24 * 60 * 60 })

export type IStorageUsageLog = InferSchemaType<typeof storageUsageLogSchema> & { _id: Types.ObjectId }

export const StorageUsageLog: Model<IStorageUsageLog> =
    (mongoose.models.StorageUsageLog as Model<IStorageUsageLog>) || mongoose.model<IStorageUsageLog>("StorageUsageLog", storageUsageLogSchema)
