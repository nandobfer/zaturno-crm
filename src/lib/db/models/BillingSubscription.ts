import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Assinaturas cobradas pelo gateway (ZC-23, `billing_subscriptions`): a do plano da empresa e cada bloco
 * de vagas adicionais. Só nasce no webhook de contratação (checkout não pago não vira registro). O vínculo
 * com a empresa é sempre o `companyId` deste registro (nunca o cliente do gateway, que pode ser
 * compartilhado por duas empresas com o mesmo CNPJ).
 */
export type BillingSubscriptionType = "plano" | "vagas"
export type BillingSubscriptionState = "ativa" | "em_retentativa" | "cancelada" | "encerrada"

export interface BillingPendingChange {
    planoId: string
    planoNome: string
    productId: string
    versao: number
    valorCentavos: number | null
    pedidaEm: Date
    vigenteEm: Date | null
}

export interface IBillingSubscription {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    gateway: string
    modo: string
    tipo: BillingSubscriptionType
    subscriptionId: string
    checkoutId: string | null
    customerId: string | null
    intencaoId: Types.ObjectId | null
    planoId: string
    planoNome: string
    ciclo: "mensal" | "anual"
    versao: number
    productId: string | null
    quantidade: number
    valorCentavos: number
    estado: BillingSubscriptionState
    /** Assinatura de plano que vale para a empresa agora (só uma por empresa). */
    vigente: boolean
    /** Contratação (âncora do período: "a data se repete"). */
    ancora: Date
    periodoInicio: Date
    periodoFim: Date
    proximaCobranca: Date | null
    cancelamentoAgendadoPara: Date | null
    enviadoAoGatewayEm: Date | null
    canceladaEm: Date | null
    causa: string | null
    /** Fim do acesso depois do cancelamento (null enquanto a assinatura renova). */
    acessoAte: Date | null
    trocaPendente: BillingPendingChange | null
    /** Troca de ciclo: assinatura antiga que esta substitui. */
    substituiId: Types.ObjectId | null
    ultimoEventoEm: Date | null
    createdAt: Date
    updatedAt: Date
}

const pendingChangeSchema = new Schema<BillingPendingChange>(
    {
        planoId: { type: String, required: true },
        planoNome: { type: String, required: true },
        productId: { type: String, required: true },
        versao: { type: Number, required: true },
        valorCentavos: { type: Number, default: null },
        pedidaEm: { type: Date, required: true },
        vigenteEm: { type: Date, default: null },
    },
    { _id: false },
)

const billingSubscriptionSchema = new Schema<IBillingSubscription>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        gateway: { type: String, required: true },
        modo: { type: String, required: true },
        tipo: { type: String, enum: ["plano", "vagas"], required: true },
        subscriptionId: { type: String, required: true },
        checkoutId: { type: String, default: null },
        customerId: { type: String, default: null },
        intencaoId: { type: Schema.Types.ObjectId, default: null },
        planoId: { type: String, required: true },
        planoNome: { type: String, required: true },
        ciclo: { type: String, enum: ["mensal", "anual"], required: true },
        versao: { type: Number, required: true },
        productId: { type: String, default: null },
        quantidade: { type: Number, required: true, min: 1 },
        valorCentavos: { type: Number, required: true },
        estado: { type: String, enum: ["ativa", "em_retentativa", "cancelada", "encerrada"], required: true },
        vigente: { type: Boolean, default: false },
        ancora: { type: Date, required: true },
        periodoInicio: { type: Date, required: true },
        periodoFim: { type: Date, required: true },
        proximaCobranca: { type: Date, default: null },
        cancelamentoAgendadoPara: { type: Date, default: null },
        enviadoAoGatewayEm: { type: Date, default: null },
        canceladaEm: { type: Date, default: null },
        causa: { type: String, default: null },
        acessoAte: { type: Date, default: null },
        trocaPendente: { type: pendingChangeSchema, default: null },
        substituiId: { type: Schema.Types.ObjectId, default: null },
        ultimoEventoEm: { type: Date, default: null },
    },
    { collection: "billing_subscriptions", versionKey: false, timestamps: true },
)

billingSubscriptionSchema.index({ gateway: 1, subscriptionId: 1 }, { unique: true })
billingSubscriptionSchema.index({ companyId: 1, tipo: 1, estado: 1 })
billingSubscriptionSchema.index({ checkoutId: 1 })
billingSubscriptionSchema.index({ cancelamentoAgendadoPara: 1, enviadoAoGatewayEm: 1 })
billingSubscriptionSchema.index({ acessoAte: 1, estado: 1 })

export const BillingSubscription: Model<IBillingSubscription> =
    (mongoose.models.BillingSubscription as Model<IBillingSubscription>) ||
    mongoose.model<IBillingSubscription>("BillingSubscription", billingSubscriptionSchema)
