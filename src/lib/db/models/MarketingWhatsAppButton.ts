import mongoose, { Schema, type Model, type Types } from "mongoose"

/** Botão de WhatsApp de um site (`marketing_whatsapp_buttons`, ZC-97): onde está na página, o número e a mensagem inicial. */
export interface IMarketingWhatsAppButton {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    siteId: Types.ObjectId
    identificador: string
    nome: string
    seletor: string
    /** Número da Meta ou instância de WhatsApp Web, sempre resolvido pelo diretório de números. */
    whatsappNumberId: Types.ObjectId
    mensagem: string
    ativo: boolean
    /** Última vez que o script encontrou o botão numa página. */
    detectadoEm: Date | null
    /** Desde quando a configuração atual está no ar: o script precisa ter falado com o CRM depois disso para acusar a falta do botão. */
    configuradoEm: Date
    emitidas: number
    vinculadas: number
    ultimoVinculoEm: Date | null
    versao: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const buttonSchema = new Schema<IMarketingWhatsAppButton>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        identificador: { type: String, required: true, immutable: true },
        nome: { type: String, required: true },
        seletor: { type: String, default: "" },
        whatsappNumberId: { type: Schema.Types.ObjectId, required: true },
        mensagem: { type: String, default: "" },
        ativo: { type: Boolean, default: false },
        detectadoEm: { type: Date, default: null },
        configuradoEm: { type: Date, required: true },
        emitidas: { type: Number, default: 0 },
        vinculadas: { type: Number, default: 0 },
        ultimoVinculoEm: { type: Date, default: null },
        versao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_whatsapp_buttons" },
)
buttonSchema.index({ companyId: 1, siteId: 1, identificador: 1 }, { unique: true })

export const MarketingWhatsAppButton: Model<IMarketingWhatsAppButton> =
    (mongoose.models.MarketingWhatsAppButton as Model<IMarketingWhatsAppButton>) || mongoose.model<IMarketingWhatsAppButton>("MarketingWhatsAppButton", buttonSchema)
