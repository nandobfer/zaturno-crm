import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Consumo das features "por mês" e "por dia" do plano da empresa (ZC-12, `company_plan_usage`). Um documento por
 * empresa, feature e janela (`inicio` = começo do ciclo mensal ou da janela de 24 h). A reserva é atômica (`$inc`
 * condicionado ao saldo). Trocar de plano muda a entrada (`desde`) e, com ela, o `inicio` das janelas: o consumo zera
 * sem apagar nada.
 */
export interface ICompanyPlanUsage {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    feature: string
    inicio: Date
    fim: Date
    total: number
}

const companyPlanUsageSchema = new Schema<ICompanyPlanUsage>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        feature: { type: String, required: true },
        inicio: { type: Date, required: true },
        fim: { type: Date, required: true },
        total: { type: Number, default: 0 },
    },
    { collection: "company_plan_usage", versionKey: false },
)

companyPlanUsageSchema.index({ companyId: 1, feature: 1, inicio: 1 }, { unique: true })

export const CompanyPlanUsage: Model<ICompanyPlanUsage> =
    (mongoose.models.CompanyPlanUsage as Model<ICompanyPlanUsage>) || mongoose.model<ICompanyPlanUsage>("CompanyPlanUsage", companyPlanUsageSchema)
