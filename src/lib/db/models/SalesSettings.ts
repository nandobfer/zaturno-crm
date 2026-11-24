import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Preferências de vendas da empresa (`sales_settings`, uma por empresa). Sem documento, valem os
 * padrões: o histórico do cliente exibe e contabiliza as cotações e propostas canceladas.
 * `envioDocumentos` (ZC-37): número de WhatsApp de propostas e cotações e a regra quando o cliente já tem
 * conversa (`conversa_recente` = a conversa mais recente em número ativo; `numero_configurado` = sempre o número).
 */
export const DOCUMENT_SEND_RULES = ["conversa_recente", "numero_configurado"] as const
export type DocumentSendRule = (typeof DOCUMENT_SEND_RULES)[number]

export interface ISalesSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    historicoCliente: { exibirCanceladas: boolean }
    envioDocumentos?: { whatsappNumberId: Types.ObjectId | null; regra: DocumentSendRule } | null
    updatedAt?: Date
}

const salesSettingsSchema = new Schema<ISalesSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        historicoCliente: {
            type: new Schema({ exibirCanceladas: { type: Boolean, default: true } }, { _id: false }),
            default: () => ({ exibirCanceladas: true }),
        },
        envioDocumentos: {
            type: new Schema(
                { whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", default: null }, regra: { type: String, enum: DOCUMENT_SEND_RULES, default: "conversa_recente" } },
                { _id: false },
            ),
            default: null,
        },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "sales_settings" },
)

salesSettingsSchema.index({ companyId: 1 }, { unique: true })

export const SalesSettings: Model<ISalesSettings> = (mongoose.models.SalesSettings as Model<ISalesSettings>) || mongoose.model<ISalesSettings>("SalesSettings", salesSettingsSchema)
