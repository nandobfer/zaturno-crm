import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Pagamentos confirmados das assinaturas (ZC-23, `billing_payments`). Único por gateway + `paymentId`:
 * o reenvio manual de um evento (que chega com `id` novo) não registra a mesma cobrança duas vezes.
 */
export interface IBillingPayment {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    gateway: string
    subscriptionLocalId: Types.ObjectId
    paymentId: string
    valorCentavos: number
    pagoEm: Date
    eventId: string
    createdAt: Date
}

const billingPaymentSchema = new Schema<IBillingPayment>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        gateway: { type: String, required: true },
        subscriptionLocalId: { type: Schema.Types.ObjectId, required: true },
        paymentId: { type: String, required: true },
        valorCentavos: { type: Number, required: true },
        pagoEm: { type: Date, required: true },
        eventId: { type: String, required: true },
    },
    { collection: "billing_payments", versionKey: false, timestamps: { createdAt: true, updatedAt: false } },
)

billingPaymentSchema.index({ gateway: 1, paymentId: 1 }, { unique: true })

export const BillingPayment: Model<IBillingPayment> =
    (mongoose.models.BillingPayment as Model<IBillingPayment>) || mongoose.model<IBillingPayment>("BillingPayment", billingPaymentSchema)
