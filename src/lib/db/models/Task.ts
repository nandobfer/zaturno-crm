import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { TASK_HISTORY_TYPES, TASK_STORED_STATUSES, type TaskHistoryType, type TaskStoredStatus } from "@/features/tasks/constants"

/**
 * Tarefa do vendedor (`tasks`, issue #89): título, cliente, prazo (dia de Brasília) e responsável,
 * com lead opcional. "Atrasada" não é gravada (aberta com prazo vencido). `filialId` copia a filial
 * do cliente na criação (escopo `filial`); `responsavelId` é o escopo `carteira`.
 */
export interface ITaskHistoryEntry {
    tipo: TaskHistoryType
    em: Date
    porId: Types.ObjectId
    porNome: string
    /** Repasse: de quem para quem. */
    deNome?: string | null
    paraNome?: string | null
    /** Adiamento: prazo anterior e novo. */
    prazoAnterior?: string | null
    prazoNovo?: string | null
    motivo?: string | null
}

export interface ITask {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    filialId: Types.ObjectId | null
    clientId: Types.ObjectId
    leadId: Types.ObjectId | null
    titulo: string
    /** `YYYY-MM-DD` (Brasília). */
    prazo: string
    responsavelId: Types.ObjectId
    status: TaskStoredStatus
    motivoCancelamento: string | null
    concluidaEm: Date | null
    criadoPorId: Types.ObjectId
    historico: ITaskHistoryEntry[]
    createdAt?: Date
    updatedAt?: Date
}

const historySchema = new Schema<ITaskHistoryEntry>(
    {
        tipo: { type: String, enum: TASK_HISTORY_TYPES, required: true },
        em: { type: Date, required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        porNome: { type: String, required: true },
        deNome: { type: String, default: null },
        paraNome: { type: String, default: null },
        prazoAnterior: { type: String, default: null },
        prazoNovo: { type: String, default: null },
        motivo: { type: String, default: null },
    },
    { _id: false },
)

const taskSchema = new Schema<ITask>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        titulo: { type: String, required: true, trim: true, maxlength: 120 },
        prazo: { type: String, required: true },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        status: { type: String, enum: TASK_STORED_STATUSES, default: "aberta" },
        motivoCancelamento: { type: String, default: null },
        concluidaEm: { type: Date, default: null },
        criadoPorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        historico: { type: [historySchema], default: [] },
    },
    { collection: "tasks" },
)

taskSchema.plugin(auditPlugin)
taskSchema.index({ companyId: 1, responsavelId: 1, status: 1, prazo: 1 })
taskSchema.index({ companyId: 1, clientId: 1, status: 1, prazo: 1 })
taskSchema.index({ companyId: 1, filialId: 1, status: 1, prazo: 1 })

export const Task: Model<ITask> = (mongoose.models.Task as Model<ITask>) || mongoose.model<ITask>("Task", taskSchema)
