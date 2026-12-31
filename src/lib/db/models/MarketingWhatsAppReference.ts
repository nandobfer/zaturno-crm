import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { REFERENCE_STATES, type ReferenceState } from "@/features/marketing/sites/constants"

/**
 * Referência temporária que liga uma visita autorizada do site à conversa do WhatsApp (`marketing_whatsapp_references`,
 * ZC-97). O código nunca é gravado, só a impressão com chave. As visitas ficam cifradas até o vínculo, a revogação ou o
 * vencimento; depois resta o mínimo contra a reutilização, até `descarteEm`.
 */
export interface IMarketingWhatsAppReference {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    siteId: Types.ObjectId
    buttonId: Types.ObjectId
    buttonVersao: number
    whatsappNumberId: Types.ObjectId
    /** Destino como estava na emissão: a mensagem precisa chegar por ele. */
    canal: "meta" | "web"
    destinoRef: string
    destinoTelefone: string
    codigoHash: string
    /** Identificador da solicitação, criado pelo script: repetir devolve a mesma referência. */
    solicitacao: string
    /** Manifestações que cobrem as visitas; revogar qualquer uma invalida a referência. */
    manifestacoes: string[]
    /** A mais antiga delas, de onde a validade é contada. */
    manifestadaEm: Date
    /** Visita mais recente e a impressão do conjunto. */
    visitaEm: Date
    visitaId: string
    dados: EncryptedSecret | null
    estado: ReferenceState
    emitidaEm: Date
    expiraEm: Date
    descarteEm: Date
    messageId: Types.ObjectId | null
    contactId: Types.ObjectId | null
    usadaEm: Date | null
}

const referenceSchema = new Schema<IMarketingWhatsAppReference>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        buttonId: { type: Schema.Types.ObjectId, ref: "MarketingWhatsAppButton", required: true },
        buttonVersao: { type: Number, required: true },
        whatsappNumberId: { type: Schema.Types.ObjectId, required: true },
        canal: { type: String, enum: ["meta", "web"], required: true },
        destinoRef: { type: String, required: true },
        destinoTelefone: { type: String, required: true },
        codigoHash: { type: String, required: true },
        solicitacao: { type: String, required: true },
        manifestacoes: { type: [String], required: true },
        manifestadaEm: { type: Date, required: true },
        visitaEm: { type: Date, required: true },
        visitaId: { type: String, required: true },
        dados: { type: Schema.Types.Mixed, default: null },
        estado: { type: String, enum: REFERENCE_STATES, required: true },
        emitidaEm: { type: Date, required: true },
        expiraEm: { type: Date, required: true },
        descarteEm: { type: Date, required: true },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        usadaEm: { type: Date, default: null },
    },
    { collection: "marketing_whatsapp_references" },
)
referenceSchema.index({ companyId: 1, codigoHash: 1 }, { unique: true })
referenceSchema.index({ companyId: 1, siteId: 1, solicitacao: 1 }, { unique: true })
// Uma mensagem consome no máximo uma referência.
referenceSchema.index({ companyId: 1, messageId: 1 }, { unique: true, partialFilterExpression: { messageId: { $type: "objectId" } } })
referenceSchema.index({ companyId: 1, manifestacoes: 1 })
referenceSchema.index({ companyId: 1, contactId: 1 }, { partialFilterExpression: { contactId: { $type: "objectId" } } })
referenceSchema.index({ estado: 1, manifestadaEm: 1 })
referenceSchema.index({ descarteEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingWhatsAppReference: Model<IMarketingWhatsAppReference> =
    (mongoose.models.MarketingWhatsAppReference as Model<IMarketingWhatsAppReference>) || mongoose.model<IMarketingWhatsAppReference>("MarketingWhatsAppReference", referenceSchema)
