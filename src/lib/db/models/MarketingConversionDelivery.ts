import mongoose, { Schema, type Model, type Types } from "mongoose"
import { DELIVERY_STATUSES, IMPEDIMENTS, type DeliveryStatus, type Impediment } from "@/features/marketing/conversions/constants"
import { DELIVERY_MODES, type DeliveryMode } from "@/features/marketing/conversions/destination-contract"
import { SEND_REASONS, type SendReason } from "@/features/marketing/conversions/destinations/meta/constants"
import { PIXEL_KEY_STATES, type PixelKeyState } from "@/features/marketing/conversions/destinations/meta-web/constants"
import { SEND_REASON_CODES, SEND_WARNING_CODES, type SendReason as GoogleSendReason, type SendWarning } from "@/features/marketing/google-ads/constants"
import { queueMarkerSchema, type QueueMarker } from "@/features/marketing/conversions/marker"

/** Estado próprio do Google Ads (ZC-98). Os avisos e o motivo são códigos fixos, nunca o texto devolvido pelo Google. */
export interface IGoogleDelivery {
    contaId: string
    acaoId: string
    /** Vínculo usado, resolvido pela origem na avaliação. */
    mapeamentoId: Types.ObjectId | null
    configuracao: number | null
    /** Último lote que levou este item. */
    requestId: Types.ObjectId | null
    posicao: number | null
    motivo: GoogleSendReason | null
    avisos: SendWarning[]
    /** Falhas seguidas; volta a zero quando uma pessoa pede uma nova tentativa. */
    falhas: number
    /** Tamanho máximo do próximo lote, reduzido para isolar um item recusado. */
    loteMaximo: number | null
    ultimaEm: Date | null
    /** Início da tentativa que está num lote. */
    tentativaEm: Date | null
    /** Quem pediu a validação avulsa: o acesso dela é conferido de novo antes da chamada. */
    solicitadoPor: string | null
}

/** Processamento de uma revisão em um destino e modo (`marketing_conversion_deliveries`, ZC-95). `marketing` é a fila. */
export interface IMarketingConversionDelivery {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    revisao: number
    destino: string
    modo: DeliveryMode
    /** Conector do vínculo externo (ZC-99). Registros da ZC-100 anteriores ao campo não o têm: são da Meta Ads — WhatsApp. */
    canal: string | null
    /** Vínculo externo da Meta, na coleção do canal; `null` = avaliação local ou Google Ads. */
    conexaoId: Types.ObjectId | null
    /** Nome do evento na plataforma, congelado quando o fato aconteceu. */
    eventoMeta: string | null
    motivo: SendReason | null
    /** Meta Ads: situação da chave comum com o Pixel na última avaliação. `null` = não avaliada. */
    chavePixel: PixelKeyState | null
    /** Última vez que o evento foi mandado à plataforma, gravada logo antes da chamada. A reserva e as consultas não contam. */
    transmitidaEm: Date | null
    revisaoMetaEnviada?: number | null
    situacao: DeliveryStatus
    impedimentos: Impediment[]
    criadaEm: Date
    concluidaEm: Date | null
    aceiteConfirmado?:boolean
    falhaElegivel?:boolean
    recuperada?:boolean
    marketing: QueueMarker
    formularioMeta?: { configuracao: number; etapa: string; ordem: number; datasetId: string; nome: string; receiptId: Types.ObjectId | null; interactionId?: Types.ObjectId | null; elegivelEm?: Date | null }
    google?: IGoogleDelivery | null
}

const googleSchema = new Schema<IGoogleDelivery>(
    {
        contaId: { type: String, required: true },
        acaoId: { type: String, required: true },
        mapeamentoId: { type: Schema.Types.ObjectId, ref: "MarketingGoogleMapping", default: null },
        configuracao: { type: Number, default: null },
        requestId: { type: Schema.Types.ObjectId, ref: "MarketingGoogleRequest", default: null },
        posicao: { type: Number, default: null },
        motivo: { type: String, enum: [...SEND_REASON_CODES, null], default: null },
        avisos: { type: [{ type: String, enum: SEND_WARNING_CODES }], default: [] },
        falhas: { type: Number, default: 0 },
        loteMaximo: { type: Number, default: null },
        ultimaEm: { type: Date, default: null },
        tentativaEm: { type: Date, default: null },
        solicitadoPor: { type: String, default: null },
    },
    { _id: false },
)

const deliverySchema = new Schema<IMarketingConversionDelivery>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversionId: { type: Schema.Types.ObjectId, ref: "MarketingConversion", required: true },
        revisao: { type: Number, required: true },
        destino: { type: String, required: true },
        modo: { type: String, enum: DELIVERY_MODES, required: true },
        canal: { type: String, default: null },
        conexaoId: { type: Schema.Types.ObjectId, default: null },
        eventoMeta: { type: String, default: null },
        motivo: { type: String, enum: [...SEND_REASONS, null], default: null },
        chavePixel: { type: String, enum: [...PIXEL_KEY_STATES, null], default: null },
        transmitidaEm: { type: Date, default: null },
        revisaoMetaEnviada: Number,
        situacao: { type: String, enum: DELIVERY_STATUSES, required: true },
        impedimentos: { type: [{ type: String, enum: IMPEDIMENTS }], default: [] },
        criadaEm: { type: Date, required: true },
        concluidaEm: { type: Date, default: null },
        aceiteConfirmado:Boolean, falhaElegivel:Boolean, recuperada:Boolean,
        marketing: { type: queueMarkerSchema, required: true },
        formularioMeta: { type: new Schema({ configuracao: Number, etapa: String, ordem: Number, datasetId: String, nome: String, receiptId: Schema.Types.ObjectId, interactionId: Schema.Types.ObjectId, elegivelEm: Date }, { _id: false }) },
        google: { type: googleSchema },
    },
    { collection: "marketing_conversion_deliveries" },
)
deliverySchema.index({ companyId: 1, conversionId: 1, revisao: 1, destino: 1, modo: 1 }, { unique: true })
deliverySchema.index({ companyId: 1, conexaoId: 1, situacao: 1 }, { partialFilterExpression: { conexaoId: { $type: "objectId" } } })
deliverySchema.index({ "marketing.proximaEm": 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })

deliverySchema.index({ companyId: 1, "google.acaoId": 1, criadaEm: -1 }, { partialFilterExpression: { "google.acaoId": { $type: "string" } } })

export const MarketingConversionDelivery: Model<IMarketingConversionDelivery> =
    (mongoose.models.MarketingConversionDelivery as Model<IMarketingConversionDelivery>) || mongoose.model<IMarketingConversionDelivery>("MarketingConversionDelivery", deliverySchema)
