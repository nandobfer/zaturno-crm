import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/** Memória do cliente — `client_memories`: até 8 ativas, 10–160 caracteres, remover arquiva. */
const clientMemorySchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        texto: { type: String, required: true, trim: true, minlength: 10, maxlength: 160 },
        ativa: { type: Boolean, default: true },
        arquivadaEm: { type: Date, default: null },
    },
    { collection: "client_memories" },
)

clientMemorySchema.plugin(auditPlugin)
clientMemorySchema.index({ companyId: 1, clientId: 1, ativa: 1 })

export type IClientMemory = InferSchemaType<typeof clientMemorySchema> & { _id: Types.ObjectId }

export const ClientMemory: Model<IClientMemory> =
    (mongoose.models.ClientMemory as Model<IClientMemory>) || mongoose.model<IClientMemory>("ClientMemory", clientMemorySchema)
