import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { DiscardReason, GarimpeiroRunResult, GarimpeiroRunStatus } from "@/features/garimpeiro/constants"

/**
 * Execução (turno) do Agente Garimpeiro numa empresa (`garimpeiro_runs`, ZC-50) — também é a FILA: `na_fila` até um
 * processo reivindicar (`executando`, com `instance` + `heartbeatAt`). No máximo uma pendente por empresa (índice
 * parcial único). `recusada` = recusada na checagem inicial, sem contar no plano e sem gastar busca.
 */
export interface IGarimpeiroScore {
    criterioId: string
    nome: string
    peso: number
    atende: boolean
    fonte: "jev" | "modelo"
    justificativa: string
}

export interface IGarimpeiroCandidate {
    nome: string
    site: string | null
    pontuacao: IGarimpeiroScore[]
    total: number
    minima: number
    descarte: { motivo: DiscardReason; motivoId: string | null; detalhe: string } | null
    entregue: boolean
}

export interface IGarimpeiroStep {
    em: Date
    tipo: "ferramenta" | "aviso" | "erro"
    rotulo: string
    detalhe: string
    durationMs: number | null
}

export interface IGarimpeiroRun {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    status: GarimpeiroRunStatus
    /** `true` enquanto `na_fila`/`executando` (base do índice único parcial: uma pendente por empresa). */
    pendente: boolean
    origem: "agendada" | "manual"
    motivoRecusa: string | null
    /** Recusa repetida com o mesmo motivo nos ciclos seguintes (a última é atualizada em vez de criar outra). */
    repeticoes?: number
    queuedAt: Date
    startedAt: Date | null
    finishedAt: Date | null
    durationMs: number | null
    instance: string | null
    heartbeatAt: Date | null
    resultado: GarimpeiroRunResult | null
    resumo: string | null
    clientId: Types.ObjectId | null
    leadId: Types.ObjectId | null
    /** Filial do cliente entregue (escopo de filial de `garimpeiro.view` nas listas da empresa). */
    filialId?: Types.ObjectId | null
    candidatas: IGarimpeiroCandidate[]
    consumo: { tokensEntrada: number; tokensSaida: number; buscas: number; paginas: number; custoBuscaUsd: number; jev: number }
    passos: IGarimpeiroStep[]
    erro: string | null
}

const scoreSchema = new Schema<IGarimpeiroScore>(
    {
        criterioId: { type: String, required: true },
        nome: { type: String, required: true },
        peso: { type: Number, required: true },
        atende: { type: Boolean, required: true },
        fonte: { type: String, enum: ["jev", "modelo"], required: true },
        justificativa: { type: String, default: "" },
    },
    { _id: false },
)

const candidateSchema = new Schema<IGarimpeiroCandidate>(
    {
        nome: { type: String, required: true },
        site: { type: String, default: null },
        pontuacao: { type: [scoreSchema], default: [] },
        total: { type: Number, default: 0 },
        minima: { type: Number, default: 0 },
        descarte: {
            type: new Schema({ motivo: { type: String, required: true }, motivoId: { type: String, default: null }, detalhe: { type: String, default: "" } }, { _id: false }),
            default: null,
        },
        entregue: { type: Boolean, default: false },
    },
    { _id: false },
)

const stepSchema = new Schema<IGarimpeiroStep>(
    {
        em: { type: Date, required: true },
        tipo: { type: String, enum: ["ferramenta", "aviso", "erro"], required: true },
        rotulo: { type: String, required: true },
        detalhe: { type: String, default: "" },
        durationMs: { type: Number, default: null },
    },
    { _id: false },
)

const runSchema = new Schema<IGarimpeiroRun>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        status: { type: String, enum: ["na_fila", "executando", "concluida", "recusada", "erro"], required: true },
        pendente: { type: Boolean, default: false },
        origem: { type: String, enum: ["agendada", "manual"], default: "agendada" },
        motivoRecusa: { type: String, default: null },
        repeticoes: { type: Number, default: 0 },
        queuedAt: { type: Date, default: Date.now },
        startedAt: { type: Date, default: null },
        finishedAt: { type: Date, default: null },
        durationMs: { type: Number, default: null },
        instance: { type: String, default: null },
        heartbeatAt: { type: Date, default: null },
        resultado: { type: String, enum: ["entregue", "sem_resultado", "falha", null], default: null },
        resumo: { type: String, default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        candidatas: { type: [candidateSchema], default: [] },
        consumo: {
            tokensEntrada: { type: Number, default: 0 },
            tokensSaida: { type: Number, default: 0 },
            buscas: { type: Number, default: 0 },
            paginas: { type: Number, default: 0 },
            custoBuscaUsd: { type: Number, default: 0 },
            jev: { type: Number, default: 0 },
        },
        passos: { type: [stepSchema], default: [] },
        erro: { type: String, default: null },
    },
    { collection: "garimpeiro_runs" },
)

runSchema.index({ companyId: 1, queuedAt: -1 })
runSchema.index({ status: 1, queuedAt: 1 })
runSchema.index({ queuedAt: -1 })
export const GARIMPEIRO_PENDING_INDEX = "garimpeiro_pending_per_company"
runSchema.index({ companyId: 1 }, { unique: true, partialFilterExpression: { pendente: true }, name: GARIMPEIRO_PENDING_INDEX })

export const GarimpeiroRun: Model<IGarimpeiroRun> = (mongoose.models.GarimpeiroRun as Model<IGarimpeiroRun>) || mongoose.model<IGarimpeiroRun>("GarimpeiroRun", runSchema)
