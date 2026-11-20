import mongoose, { Schema, type Model, type Types } from "mongoose"
import { PAYMENT_CONDITION_VALUE_MODES, type PaymentConditionValueMode } from "@/features/products/constants"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Condição de pagamento da empresa — `payment_conditions` (ADR 0004). A `chave` é a coluna dos
 * preços no produto (`products.precos[].valores.{chave}`) e nunca muda; `a_vista` é a base (preço
 * cheio), criada sob demanda e não arquivável. Arquivar tira das telas e mantém os preços gravados.
 */
export interface IPaymentCondition {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    chave: string
    rotulo: string
    parcelas: number
    valorInformado: PaymentConditionValueMode
    ordem: number
    arquivadoEm: Date | null
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const paymentConditionSchema = new Schema<IPaymentCondition>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        chave: { type: String, required: true },
        rotulo: { type: String, trim: true, required: true },
        parcelas: { type: Number, required: true, min: 1 },
        valorInformado: { type: String, enum: PAYMENT_CONDITION_VALUE_MODES, required: true },
        ordem: { type: Number, default: 0 },
        arquivadoEm: { type: Date, default: null },
    },
    { collection: "payment_conditions" },
)

paymentConditionSchema.plugin(auditPlugin)
paymentConditionSchema.index({ companyId: 1, chave: 1 }, { unique: true })
paymentConditionSchema.index({ companyId: 1, ordem: 1 })

export const PaymentCondition: Model<IPaymentCondition> =
    (mongoose.models.PaymentCondition as Model<IPaymentCondition>) || mongoose.model<IPaymentCondition>("PaymentCondition", paymentConditionSchema)
