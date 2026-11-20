import mongoose, { Schema, type Model, type Types } from "mongoose"
import { ACTIVE_ALERT_TYPES, ALERT_BANDS, ALERT_HISTORY_TYPES, ALERT_STATUSES, IGNORE_REASONS, type ActiveAlertType, type AlertBand, type AlertHistoryType, type AlertRefKind, type AlertStatus, type IgnoreReason } from "@/features/alerts/constants"

/**
 * Alerta da central (`alerts`, #166). Um documento por OCORRÊNCIA do problema: `chave` identifica a
 * ocorrência dentro do tipo (ex.: tarefa + prazo; proposta + último envio), única por empresa e tipo.
 * A rotina de alertas abre, reatribui, fecha sozinho e reabre; a pessoa resolve ou ignora.
 * `filialId` (filial do registro de origem) e `responsavelId` sustentam os escopos `filial`/`carteira`.
 */
export interface IAlertHistoryEntry {
    tipo: AlertHistoryType
    em: Date
    /** `null` = "Rotina de alertas". */
    porId: Types.ObjectId | null
    porNome: string
    /** Ignorado: motivo e detalhe. */
    motivo?: IgnoreReason | null
    detalhe?: string | null
    /** Ignorado pelo "Ignorar os N filtrados" (#287). */
    emLote?: boolean
}

export interface IAlertRef {
    tipo: AlertRefKind
    id: Types.ObjectId
    clientId: Types.ObjectId | null
    leadId: Types.ObjectId | null
}

export interface IAlertClosing {
    porId: Types.ObjectId
    porNome: string
    em: Date
    motivo: IgnoreReason | null
    detalhe: string | null
    emLote?: boolean
}

export interface IAlert {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    tipo: ActiveAlertType
    chave: string
    status: AlertStatus
    faixa: AlertBand
    /** Ordem da faixa (0 = Agir agora) para ordenar no banco. */
    faixaOrdem: number
    responsavelId: Types.ObjectId | null
    filialId: Types.ObjectId | null
    ref: IAlertRef
    titulo: string
    /** "Por que apareceu", com a regra e as datas do caso (atualizado a cada avaliação). */
    porque: string
    problemaDesde: Date
    abertoEm: Date
    fechadoEm: Date | null
    fechamento: IAlertClosing | null
    historico: IAlertHistoryEntry[]
    createdAt?: Date
    updatedAt?: Date
}

const historySchema = new Schema<IAlertHistoryEntry>(
    {
        tipo: { type: String, enum: ALERT_HISTORY_TYPES, required: true },
        em: { type: Date, required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        porNome: { type: String, required: true },
        motivo: { type: String, enum: [...IGNORE_REASONS, null], default: null },
        detalhe: { type: String, default: null },
        emLote: { type: Boolean },
    },
    { _id: false },
)

const alertSchema = new Schema<IAlert>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        tipo: { type: String, enum: ACTIVE_ALERT_TYPES, required: true },
        chave: { type: String, required: true },
        status: { type: String, enum: ALERT_STATUSES, default: "aberto" },
        faixa: { type: String, enum: ALERT_BANDS, required: true },
        faixaOrdem: { type: Number, required: true },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        ref: {
            type: new Schema(
                {
                    tipo: { type: String, required: true },
                    id: { type: Schema.Types.ObjectId, required: true },
                    clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
                    leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
                },
                { _id: false },
            ),
            required: true,
        },
        titulo: { type: String, required: true },
        porque: { type: String, required: true },
        problemaDesde: { type: Date, required: true },
        abertoEm: { type: Date, required: true },
        fechadoEm: { type: Date, default: null },
        fechamento: {
            type: new Schema(
                {
                    porId: { type: Schema.Types.ObjectId, ref: "User", required: true },
                    porNome: { type: String, required: true },
                    em: { type: Date, required: true },
                    motivo: { type: String, enum: [...IGNORE_REASONS, null], default: null },
                    detalhe: { type: String, default: null },
                    emLote: { type: Boolean },
                },
                { _id: false },
            ),
            default: null,
        },
        historico: { type: [historySchema], default: [] },
        createdAt: { type: Date, default: () => new Date() },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "alerts" },
)

// Uma ocorrência = um alerta.
alertSchema.index({ companyId: 1, tipo: 1, chave: 1 }, { unique: true })
// Sino, menu e abas: os da pessoa e os da equipe (filiais do escopo).
alertSchema.index({ companyId: 1, status: 1, responsavelId: 1, faixaOrdem: 1, problemaDesde: 1 })
alertSchema.index({ companyId: 1, status: 1, filialId: 1, faixaOrdem: 1, problemaDesde: 1 })

export const Alert: Model<IAlert> = (mongoose.models.Alert as Model<IAlert>) || mongoose.model<IAlert>("Alert", alertSchema)
