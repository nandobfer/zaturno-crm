import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Intenção de checkout (ZC-23, `billing_checkout_intents`): o pedido de assinatura do plano ou de um bloco
 * de vagas antes do pagamento. Uma pendente por empresa e tipo — um clique igual reaproveita a URL, um
 * diferente substitui (o checkout antigo é excluído no gateway). Nunca conta como vaga nem ativa plano.
 */
export type BillingIntentType = "plano" | "vagas"
export type BillingIntentState = "criando" | "pendente" | "concluida" | "substituida" | "falha"

export interface IBillingCheckoutIntent {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    gateway: string
    modo: string
    tipo: BillingIntentType
    planoId: string
    planoNome: string
    ciclo: "mensal" | "anual"
    versao: number
    quantidade: number
    precoCentavos: number
    productId: string | null
    customerId: string | null
    externalId: string | null
    checkoutId: string | null
    url: string | null
    estado: BillingIntentState
    /** Troca de ciclo: assinatura de plano que esta compra vai substituir. */
    substituiAssinaturaId: Types.ObjectId | null
    criadaPor: string
    createdAt: Date
    updatedAt: Date
}

const billingCheckoutIntentSchema = new Schema<IBillingCheckoutIntent>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        gateway: { type: String, required: true },
        modo: { type: String, required: true },
        tipo: { type: String, enum: ["plano", "vagas"], required: true },
        planoId: { type: String, required: true },
        planoNome: { type: String, required: true },
        ciclo: { type: String, enum: ["mensal", "anual"], required: true },
        versao: { type: Number, required: true },
        quantidade: { type: Number, required: true, min: 1 },
        precoCentavos: { type: Number, required: true },
        productId: { type: String, default: null },
        customerId: { type: String, default: null },
        externalId: { type: String, default: null },
        checkoutId: { type: String, default: null },
        url: { type: String, default: null },
        estado: { type: String, enum: ["criando", "pendente", "concluida", "substituida", "falha"], required: true },
        substituiAssinaturaId: { type: Schema.Types.ObjectId, default: null },
        criadaPor: { type: String, required: true },
    },
    { collection: "billing_checkout_intents", versionKey: false, timestamps: true },
)

billingCheckoutIntentSchema.index({ companyId: 1, tipo: 1, estado: 1 })
billingCheckoutIntentSchema.index({ checkoutId: 1 })

export const BillingCheckoutIntent: Model<IBillingCheckoutIntent> =
    (mongoose.models.BillingCheckoutIntent as Model<IBillingCheckoutIntent>) ||
    mongoose.model<IBillingCheckoutIntent>("BillingCheckoutIntent", billingCheckoutIntentSchema)
