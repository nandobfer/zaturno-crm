import { Schema } from "mongoose"

/**
 * Pendência durável (ZC-95) gravada no próprio registro de origem (evento do lead, compromisso) e no processamento de
 * cada destino. Nasce na mesma gravação do fato: parar logo depois não perde o acontecimento.
 */
export const MARKER_STATES = ["pendente", "feito", "falha"] as const
export type MarkerState = (typeof MARKER_STATES)[number]

export interface QueueMarker {
    estado: MarkerState
    /** Não pegar antes disto. */
    proximaEm: Date
    tentativas: number
    /** Quem está processando; concluir exige o mesmo token. */
    token: string | null
    reservadaAte: Date | null
}

export const queueMarkerFields = {
    estado: { type: String, enum: MARKER_STATES, required: true },
    proximaEm: { type: Date, required: true },
    tentativas: { type: Number, default: 0 },
    token: { type: String, default: null },
    reservadaAte: { type: Date, default: null },
} as const

export const queueMarkerSchema = new Schema<QueueMarker>(queueMarkerFields, { _id: false })

export const newMarker = (em: Date): QueueMarker => ({ estado: "pendente", proximaEm: em, tentativas: 0, token: null, reservadaAte: null })
