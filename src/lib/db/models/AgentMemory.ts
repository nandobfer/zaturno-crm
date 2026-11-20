import mongoose, { Schema, type Model, type Types } from "mongoose"

export const AGENT_MEMORY_SCOPES = ["global", "empresa"] as const
export type AgentMemoryScope = (typeof AGENT_MEMORY_SCOPES)[number]

/**
 * Memória (instrução permanente) do Agente Vendedor — `agent_memories`. `global` vale para todas
 * as empresas (Integrações › Inteligência artificial); `empresa` só para a empresa
 * (Configurações › Agente Vendedor). O texto é formatado pelo uso "Resumo" antes de salvar e ganha
 * um resumo de uma linha para a lista.
 */
export interface IAgentMemory {
    _id: Types.ObjectId
    escopo: AgentMemoryScope
    companyId: Types.ObjectId | null
    texto: string
    resumo: string
    createdBy: string
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const agentMemorySchema = new Schema<IAgentMemory>(
    {
        escopo: { type: String, enum: AGENT_MEMORY_SCOPES, required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        texto: { type: String, required: true },
        resumo: { type: String, required: true },
        createdBy: { type: String, required: true },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "agent_memories" },
)

agentMemorySchema.index({ companyId: 1, escopo: 1, createdAt: -1 })

export const AgentMemory: Model<IAgentMemory> = (mongoose.models.AgentMemory as Model<IAgentMemory>) || mongoose.model<IAgentMemory>("AgentMemory", agentMemorySchema)
