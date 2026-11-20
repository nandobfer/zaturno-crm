import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Resumo matinal de um vendedor num dia (`morning_summary_sends`, issue #90). O índice único
 * `{companyId, userId, dia}` é a reserva: execuções sobrepostas (Docker e Vercel) nunca enviam duas vezes.
 * `processando` = reservado e ainda sem resultado; `ignorado` traz o motivo (preferência desligada, sem
 * celular, nada para hoje, sem template). `falhou` com `retentavel` (canal indisponível, resposta vazia, erro
 * inesperado) e `processando` abandonado (execução interrompida) são retomados na janela do horário, até
 * `MAX_SUMMARY_ATTEMPTS` tentativas.
 */
export const MAX_SUMMARY_ATTEMPTS = 5

export const MORNING_SUMMARY_SEND_STATUSES = ["processando", "enviado", "ignorado", "falhou"] as const
export type MorningSummarySendStatus = (typeof MORNING_SUMMARY_SEND_STATUSES)[number]

export interface IMorningSummarySend {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: Types.ObjectId
    /** Dia `yyyy-MM-dd` de Brasília. */
    dia: string
    status: MorningSummarySendStatus
    motivo: string | null
    formato: "texto" | "template" | null
    erro: string | null
    retentavel: boolean
    tentativas: number
    /** Início da tentativa atual (reserva). */
    reservadoEm: Date
    createdAt: Date
    enviadoEm: Date | null
}

const morningSummarySendSchema = new Schema<IMorningSummarySend>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        dia: { type: String, required: true },
        status: { type: String, enum: MORNING_SUMMARY_SEND_STATUSES, default: "processando" },
        motivo: { type: String, default: null },
        formato: { type: String, enum: ["texto", "template", null], default: null },
        erro: { type: String, default: null },
        retentavel: { type: Boolean, default: false },
        tentativas: { type: Number, default: 1 },
        reservadoEm: { type: Date, default: () => new Date() },
        createdAt: { type: Date, default: () => new Date() },
        enviadoEm: { type: Date, default: null },
    },
    { collection: "morning_summary_sends" },
)

morningSummarySendSchema.index({ companyId: 1, userId: 1, dia: 1 }, { unique: true })
morningSummarySendSchema.index({ companyId: 1, dia: 1 })

export const MorningSummarySend: Model<IMorningSummarySend> =
    (mongoose.models.MorningSummarySend as Model<IMorningSummarySend>) || mongoose.model<IMorningSummarySend>("MorningSummarySend", morningSummarySendSchema)
