import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Memória do CONTATO (`contact_memories`), registrada pelo Agente Vendedor pelas próprias
 * ferramentas (registrar, atualizar, remover) — diferente da memória do cliente
 * (`client_memories`), que o vendedor escreve à mão. Vale também para contato não identificado e
 * acompanha o contato no vínculo com um cliente. Excluir arquiva (`ativa: false`).
 */
export interface IContactMemory {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    contactId: Types.ObjectId
    texto: string
    resumo: string
    /** Quem gravou por último: o agente (ferramenta) ou uma pessoa (edição no atendimento). */
    origem: "agente" | "usuario"
    sessionId: Types.ObjectId | null
    ativa: boolean
    createdBy: string
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const contactMemorySchema = new Schema<IContactMemory>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
        texto: { type: String, required: true },
        resumo: { type: String, required: true },
        origem: { type: String, enum: ["agente", "usuario"], required: true },
        sessionId: { type: Schema.Types.ObjectId, ref: "AgentSession", default: null },
        ativa: { type: Boolean, default: true },
        createdBy: { type: String, required: true },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "contact_memories" },
)

contactMemorySchema.index({ companyId: 1, contactId: 1, ativa: 1 })

export const ContactMemory: Model<IContactMemory> =
    (mongoose.models.ContactMemory as Model<IContactMemory>) || mongoose.model<IContactMemory>("ContactMemory", contactMemorySchema)
