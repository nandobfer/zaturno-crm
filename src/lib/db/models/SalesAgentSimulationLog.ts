import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Log técnico do Simulador do Agente Atendente (ZC-70, `sales_agent_simulation_logs`): um documento por resposta do
 * Simulador, com tudo o que o turno usou e produziu (entrada, configuração, prompt, cada chamada ao modelo com as
 * tentativas e os passos de ferramentas, trilha, estados, resultado e falha). Histórico imutável: só `create`.
 *
 * Retenção configurável na integração IA › Agente Atendente (`simulatorLogDays`, padrão 7): o prazo é calculado na
 * gravação (`purgeAt`) e o índice TTL com `expireAfterSeconds: 0` remove o vencido. Mudar a retenção vale para os
 * próximos registros; os já gravados mantêm o prazo antigo.
 */

export interface ISalesAgentSimulationLog {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: string | null
    perfis: string[]
    viewAs: boolean
    sessaoId: string
    turno: number | null
    duracaoMs: number
    entrada: Record<string, unknown>
    config: Record<string, unknown> | null
    configOrigem: "editor" | "salva"
    configHash: string | null
    configSalvaHash: string | null
    configDiff: Array<{ caminho: string; salvo: unknown; usado: unknown }>
    modelo: Record<string, unknown> | null
    chamadas: Array<Record<string, unknown>>
    tokensTotal: { entrada: number; saida: number }
    custoTotalUsd: number | null
    ferramentas: Array<Record<string, unknown>>
    resultado: Record<string, unknown> | null
    falha: { codigo: string | null; status: number | null; mensagem: string; etapa: string } | null
    truncado: boolean
    truncadoCampos: string[]
    createdAt: Date
    purgeAt: Date
}

const simulationLogSchema = new Schema<ISalesAgentSimulationLog>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        userId: { type: String, default: null },
        perfis: { type: [String], default: [] },
        viewAs: { type: Boolean, default: false },
        sessaoId: { type: String, required: true },
        turno: { type: Number, default: null },
        duracaoMs: { type: Number, default: 0 },
        entrada: { type: Schema.Types.Mixed, default: {} },
        config: { type: Schema.Types.Mixed, default: null },
        configOrigem: { type: String, enum: ["editor", "salva"], required: true },
        configHash: { type: String, default: null },
        configSalvaHash: { type: String, default: null },
        configDiff: { type: Schema.Types.Mixed, default: [] },
        modelo: { type: Schema.Types.Mixed, default: null },
        chamadas: { type: Schema.Types.Mixed, default: [] },
        tokensTotal: { type: Schema.Types.Mixed, default: { entrada: 0, saida: 0 } },
        custoTotalUsd: { type: Number, default: null },
        ferramentas: { type: Schema.Types.Mixed, default: [] },
        resultado: { type: Schema.Types.Mixed, default: null },
        falha: { type: Schema.Types.Mixed, default: null },
        truncado: { type: Boolean, default: false },
        truncadoCampos: { type: [String], default: [] },
        purgeAt: { type: Date, required: true },
    },
    { collection: "sales_agent_simulation_logs", timestamps: { createdAt: true, updatedAt: false }, minimize: false },
)

simulationLogSchema.index({ companyId: 1, createdAt: -1 })
simulationLogSchema.index({ companyId: 1, sessaoId: 1, turno: 1 })
simulationLogSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 })

export const SalesAgentSimulationLog: Model<ISalesAgentSimulationLog> =
    (mongoose.models.SalesAgentSimulationLog as Model<ISalesAgentSimulationLog>) || mongoose.model<ISalesAgentSimulationLog>("SalesAgentSimulationLog", simulationLogSchema)
