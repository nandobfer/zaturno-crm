import mongoose, { Schema, type Model, type Types } from "mongoose"
import { DELIVERY_STATUSES, IMPEDIMENTS, type DeliveryStatus, type Impediment } from "@/features/marketing/conversions/constants"
import { DELIVERY_MODES, type DeliveryMode } from "@/features/marketing/conversions/destination-contract"
import { SEND_REASONS, type SendReason } from "@/features/marketing/conversions/destinations/meta/constants"
import { PIXEL_KEY_STATES, type PixelKeyState } from "@/features/marketing/conversions/destinations/meta-web/constants"
import { queueMarkerSchema, type QueueMarker } from "@/features/marketing/conversions/marker"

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
    /** Vínculo externo, na coleção do canal; `null` = avaliação local. */
    conexaoId: Types.ObjectId | null
    /** Nome do evento na plataforma, congelado quando o fato aconteceu. */
    eventoMeta: string | null
    motivo: SendReason | null
    /** Meta Ads: situação da chave comum com o Pixel na última avaliação. `null` = não avaliada. */
    chavePixel: PixelKeyState | null
    /** Última vez que o evento foi mandado à plataforma, gravada logo antes da chamada. A reserva e as consultas não contam. */
    transmitidaEm: Date | null
    situacao: DeliveryStatus
    impedimentos: Impediment[]
    criadaEm: Date
    concluidaEm: Date | null
    marketing: QueueMarker
}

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
        situacao: { type: String, enum: DELIVERY_STATUSES, required: true },
        impedimentos: { type: [{ type: String, enum: IMPEDIMENTS }], default: [] },
        criadaEm: { type: Date, required: true },
        concluidaEm: { type: Date, default: null },
        marketing: { type: queueMarkerSchema, required: true },
    },
    { collection: "marketing_conversion_deliveries" },
)
deliverySchema.index({ companyId: 1, conversionId: 1, revisao: 1, destino: 1, modo: 1 }, { unique: true })
deliverySchema.index({ companyId: 1, conexaoId: 1, situacao: 1 }, { partialFilterExpression: { conexaoId: { $type: "objectId" } } })
deliverySchema.index({ "marketing.proximaEm": 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })

export const MarketingConversionDelivery: Model<IMarketingConversionDelivery> =
    (mongoose.models.MarketingConversionDelivery as Model<IMarketingConversionDelivery>) || mongoose.model<IMarketingConversionDelivery>("MarketingConversionDelivery", deliverySchema)
