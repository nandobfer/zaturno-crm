import mongoose, { Schema, type Model, type Types } from "mongoose"
import { SPEND_ACTIONS, type SpendAction } from "@/features/whatsapp/costs/constants"

/**
 * Limites mensais de gasto com WhatsApp da empresa (`whatsapp_cost_settings`, ZC-45; um documento por empresa): o
 * limite do total da empresa e o de cada número, cada um com o próprio comportamento ao atingir (R2). Limite `null` =
 * sem limite naquele nível. O limite do plano vem da feature `gasto_whatsapp_mes` do plano em vigor.
 */
export interface ISpendLimit {
    limite: number | null
    aoAtingir: SpendAction
}

export interface INumberSpendLimit extends ISpendLimit {
    whatsappNumberId: Types.ObjectId
}

export interface IWhatsAppCostSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    empresa: ISpendLimit
    numeros: INumberSpendLimit[]
    updatedBy: string | null
    updatedAt: Date
}

const limitFields = {
    limite: { type: Number, default: null },
    aoAtingir: { type: String, enum: SPEND_ACTIONS, default: "so_avisar" },
}

const costSettingsSchema = new Schema<IWhatsAppCostSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        empresa: { type: new Schema(limitFields, { _id: false }), default: () => ({ limite: null, aoAtingir: "so_avisar" }) },
        numeros: {
            type: [new Schema({ whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", required: true }, ...limitFields }, { _id: false })],
            default: [],
        },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "whatsapp_cost_settings" },
)

costSettingsSchema.index({ companyId: 1 }, { unique: true })

export const WhatsAppCostSettings: Model<IWhatsAppCostSettings> =
    (mongoose.models.WhatsAppCostSettings as Model<IWhatsAppCostSettings>) || mongoose.model<IWhatsAppCostSettings>("WhatsAppCostSettings", costSettingsSchema)
