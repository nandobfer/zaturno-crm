import mongoose, { Schema, type Model, type Types } from "mongoose"
import { SEND_ORIGINS, type SendOrigin } from "@/features/whatsapp/costs/constants"

/**
 * Registro de cada mensagem aceita pela Meta (`whatsapp_sent_messages`, ZC-45): base do consumo estimado por origem,
 * categoria e número. Gravado por `sendOutbound` (ponto único de envio) e atualizado pelo webhook de status (status só
 * para frente; o primeiro `pricing` define a cobrança). Sem TTL: o consumo de períodos antigos continua consultável.
 */

export const SENT_MESSAGE_STATUSES = ["enviada", "entregue", "lida", "falha"] as const
export type SentMessageStatus = (typeof SENT_MESSAGE_STATUSES)[number]

export interface ISentMessageBilling {
    /** `pricing.category` em maiúsculas (`null` quando a Meta não manda). */
    categoria: string | null
    cobravel: boolean
    /** `pricing.type` (`regular`, `free_customer_service`, `free_entry_point`…). */
    tipo: string | null
}

export interface IWhatsAppSentMessage {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    whatsappNumberId: Types.ObjectId
    phoneNumberId: string
    providerMessageId: string
    origem: SendOrigin
    template: boolean
    templateCategoria: string | null
    reacao: boolean
    enviadaEm: Date
    status: SentMessageStatus
    cobranca: ISentMessageBilling | null
    /** Preenchido pela migração retroativa (ZC-62) com envios anteriores ao registro. */
    retroativo?: boolean
}

const sentMessageSchema = new Schema<IWhatsAppSentMessage>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", required: true },
        phoneNumberId: { type: String, required: true },
        providerMessageId: { type: String, required: true },
        origem: { type: String, enum: SEND_ORIGINS, required: true },
        template: { type: Boolean, default: false },
        templateCategoria: { type: String, default: null },
        reacao: { type: Boolean, default: false },
        enviadaEm: { type: Date, required: true },
        status: { type: String, enum: SENT_MESSAGE_STATUSES, default: "enviada" },
        cobranca: { type: Schema.Types.Mixed, default: null },
        retroativo: { type: Boolean, default: false },
    },
    { collection: "whatsapp_sent_messages", minimize: false },
)

sentMessageSchema.index({ companyId: 1, enviadaEm: 1 })
sentMessageSchema.index({ companyId: 1, whatsappNumberId: 1, enviadaEm: 1 })
sentMessageSchema.index({ companyId: 1, providerMessageId: 1 }, { unique: true })
// Franquia grátis de serviço: a Meta conta por número de telefone, em todas as empresas que o usam.
sentMessageSchema.index({ phoneNumberId: 1, enviadaEm: 1 })

export const WhatsAppSentMessage: Model<IWhatsAppSentMessage> =
    (mongoose.models.WhatsAppSentMessage as Model<IWhatsAppSentMessage>) || mongoose.model<IWhatsAppSentMessage>("WhatsAppSentMessage", sentMessageSchema)
