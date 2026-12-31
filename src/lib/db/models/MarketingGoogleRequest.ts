import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Lote enviado ao Google (`marketing_google_requests`, ZC-98), gravado antes da chamada. `itens` liga a posição no lote ao
 * processamento; a eliminação do titular apaga a ligação e mantém a posição dos demais. O conteúdo enviado nunca é guardado.
 */
export const REQUEST_STATES = ["transmitindo", "processando", "concluida", "rejeitada", "incerta"] as const
export type RequestState = (typeof REQUEST_STATES)[number]

export interface IMarketingGoogleRequest {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conexaoId: Types.ObjectId
    loginId: string
    contaId: string
    acaoId: string
    itens: Array<{ posicao: number; deliveryId: Types.ObjectId | null }>
    estado: RequestState
    protocolo: EncryptedSecret | null
    /** Quando o Google aceitou: com o protocolo, permite retomar o aceite dos itens que faltaram. */
    aceitoEm: Date | null
    /** O aceite trouxe um aviso sem dizer de qual item. */
    avisoDoLote: boolean
    em: Date
    consultas: number
    /** `transmitindo`: quando dar o lote por incerto. `processando`: próxima consulta. */
    proximaEm: Date
    limiteEm: Date
    politicaVersao: number
    venceEm: Date
}

const requestSchema = new Schema<IMarketingGoogleRequest>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conexaoId: { type: Schema.Types.ObjectId, ref: "MarketingGoogleConnection", required: true },
        loginId: { type: String, required: true },
        contaId: { type: String, required: true },
        acaoId: { type: String, required: true },
        itens: { type: [new Schema({ posicao: { type: Number, required: true }, deliveryId: { type: Schema.Types.ObjectId, ref: "MarketingConversionDelivery", default: null } }, { _id: false })], required: true },
        estado: { type: String, enum: REQUEST_STATES, required: true },
        protocolo: { type: Schema.Types.Mixed, default: null },
        aceitoEm: { type: Date, default: null },
        avisoDoLote: { type: Boolean, default: false },
        em: { type: Date, required: true },
        consultas: { type: Number, default: 0 },
        proximaEm: { type: Date, required: true },
        limiteEm: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_google_requests" },
)
requestSchema.index({ companyId: 1, "itens.deliveryId": 1 })
requestSchema.index({ estado: 1, proximaEm: 1 })
requestSchema.index({ venceEm: 1 })

export const MarketingGoogleRequest: Model<IMarketingGoogleRequest> =
    (mongoose.models.MarketingGoogleRequest as Model<IMarketingGoogleRequest>) || mongoose.model<IMarketingGoogleRequest>("MarketingGoogleRequest", requestSchema)
