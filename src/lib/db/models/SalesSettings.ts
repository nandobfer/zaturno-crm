import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Preferências de vendas da empresa (`sales_settings`, uma por empresa). Sem documento, valem os
 * padrões: o histórico do cliente exibe e contabiliza as cotações e propostas canceladas.
 */
export interface ISalesSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    historicoCliente: { exibirCanceladas: boolean }
    updatedAt?: Date
}

const salesSettingsSchema = new Schema<ISalesSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        historicoCliente: {
            type: new Schema({ exibirCanceladas: { type: Boolean, default: true } }, { _id: false }),
            default: () => ({ exibirCanceladas: true }),
        },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "sales_settings" },
)

salesSettingsSchema.index({ companyId: 1 }, { unique: true })

export const SalesSettings: Model<ISalesSettings> = (mongoose.models.SalesSettings as Model<ISalesSettings>) || mongoose.model<ISalesSettings>("SalesSettings", salesSettingsSchema)
