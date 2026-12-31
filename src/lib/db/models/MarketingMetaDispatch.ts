import mongoose, { Schema, type Model, type Types } from "mongoose"
import { DISPATCH_STATES, type DispatchState } from "@/features/marketing/conversions/destinations/meta-whatsapp/constants"

/**
 * Envio lógico de um resultado comercial à Meta (`marketing_meta_dispatches`, ZC-100), compartilhado por TODAS as rotas
 * Meta. A Meta não deduplica eventos de mensageria: um resultado tem um só registro, seja qual for a conexão, o evento, a
 * revisão ou a tentativa. Sem identificador de clique nem conteúdo enviado.
 */
export interface IMarketingMetaDispatch {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    /** A ocorrência e as que foram consolidadas nela por mescla. */
    conversionIds: Types.ObjectId[]
    situacao: DispatchState
    /** Rota que enviou ou está enviando. */
    canal: string
    deliveryId: Types.ObjectId
    revisao: number
    token: string
    iniciadaEm: Date
    /** Até aqui a chamada pode estar em curso, e o envio não é dado como interrompido (`meta-departure.ts`). */
    saidaAte: Date | null
    concluidaEm: Date | null
}

const dispatchSchema = new Schema<IMarketingMetaDispatch>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversionIds: { type: [{ type: Schema.Types.ObjectId, ref: "MarketingConversion" }], required: true },
        situacao: { type: String, enum: DISPATCH_STATES, required: true },
        canal: { type: String, required: true },
        deliveryId: { type: Schema.Types.ObjectId, ref: "MarketingConversionDelivery", required: true },
        revisao: { type: Number, required: true },
        token: { type: String, required: true },
        iniciadaEm: { type: Date, required: true },
        saidaAte: { type: Date, default: null },
        concluidaEm: { type: Date, default: null },
    },
    { collection: "marketing_meta_dispatches" },
)
dispatchSchema.index({ companyId: 1, conversionIds: 1 }, { unique: true })
dispatchSchema.index({ companyId: 1, deliveryId: 1 })

export const MarketingMetaDispatch: Model<IMarketingMetaDispatch> =
    (mongoose.models.MarketingMetaDispatch as Model<IMarketingMetaDispatch>) || mongoose.model<IMarketingMetaDispatch>("MarketingMetaDispatch", dispatchSchema)
