import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Histórico de preços por mensagem da Meta no Brasil (`whatsapp_pricing_entries`, ZC-45). Configuração GLOBAL da
 * integração Meta (vale para todas as empresas, sem `companyId`). Nunca sobrescreve: cada alteração é uma entrada nova;
 * o preço de uma data é a entrada mais recente com `vigenteDesde` ≤ data (empate: a criada por último).
 * `item` = categoria de cobrança (maiúsculas) ou `franquia_servico`. `valor: null` = "Sem preço definido".
 */
export interface IWhatsAppPricingEntry {
    _id: Types.ObjectId
    item: string
    valor: number | null
    /** Início do dia de Brasília a partir do qual o valor vale. */
    vigenteDesde: Date
    criadoPor: string | null
    createdAt: Date
}

const pricingEntrySchema = new Schema<IWhatsAppPricingEntry>(
    {
        item: { type: String, required: true },
        valor: { type: Number, default: null },
        vigenteDesde: { type: Date, required: true },
        criadoPor: { type: String, default: null },
        createdAt: { type: Date, default: () => new Date() },
    },
    { collection: "whatsapp_pricing_entries" },
)

pricingEntrySchema.index({ item: 1, vigenteDesde: -1, createdAt: -1 })

export const WhatsAppPricingEntry: Model<IWhatsAppPricingEntry> =
    (mongoose.models.WhatsAppPricingEntry as Model<IWhatsAppPricingEntry>) || mongoose.model<IWhatsAppPricingEntry>("WhatsAppPricingEntry", pricingEntrySchema)
