import mongoose, { Schema, type Model } from "mongoose"

/**
 * Planos da plataforma (`platform_plans`, documento único `_id: "global"`), administrados na integração "Planos"
 * (ZC-9/ZC-12). Recurso GLOBAL da plataforma (sem empresa). A ordem da lista é a ordem de exibição; `version` protege
 * contra edição concorrente. Cada benefício aponta para uma feature real (`valor: null` = "Ilimitado"); exatamente um
 * plano é o `padrao` (vale para toda empresa sem plano escolhido). `limiares` são os pontos de alerta globais (%).
 */
export interface PlatformPlanBenefitDoc {
    rotulo: string
    feature: string
    valor: number | null
}

export interface PlatformPlanDoc {
    id: string
    nome: string
    publico: string
    precoMensal: number
    precoAnualMensal: number
    precoAnualTotal: number
    beneficios: PlatformPlanBenefitDoc[]
    destaque: boolean
    padrao: boolean
    ativo: boolean
    /**
     * Produtos do plano no gateway, por gateway e modo (ZC-23): `{ [gateway]: { [modo]: { mensal, anual, vaga,
     * historico } } }`. Campo do SERVIDOR (o editor nunca envia): recalculado na gravação e pela sincronização.
     */
    pagamentos?: Record<string, unknown> | null
}

export interface IPlatformPlans {
    _id: string
    planos: PlatformPlanDoc[]
    limiares?: { alerta: number; critico: number } | null
    /** Texto do botão de assinatura dos cards de plano (ZC-23); ausente = "Assinar". */
    textoBotaoAssinatura?: string | null
    /** Contador das gravações da sincronização de produtos (não mexe em `version`, que é do editor). */
    produtosVersao?: number
    version: number
    updatedBy: string | null
    updatedAt: Date | null
}

const benefitSchema = new Schema<PlatformPlanBenefitDoc>(
    {
        rotulo: { type: String, required: true },
        feature: { type: String, required: true },
        valor: { type: Number, default: null },
    },
    { _id: false },
)

const planSchema = new Schema<PlatformPlanDoc>(
    {
        id: { type: String, required: true },
        nome: { type: String, required: true },
        publico: { type: String, default: "" },
        precoMensal: { type: Number, required: true },
        precoAnualMensal: { type: Number, required: true },
        precoAnualTotal: { type: Number, required: true },
        beneficios: { type: [benefitSchema], default: [] },
        destaque: { type: Boolean, default: false },
        padrao: { type: Boolean, default: false },
        ativo: { type: Boolean, default: true },
        pagamentos: { type: Schema.Types.Mixed, default: null },
    },
    { _id: false, minimize: false },
)

const platformPlansSchema = new Schema<IPlatformPlans>(
    {
        _id: { type: String, required: true },
        planos: { type: [planSchema], default: [] },
        limiares: {
            type: new Schema({ alerta: { type: Number, required: true }, critico: { type: Number, required: true } }, { _id: false }),
            default: null,
        },
        textoBotaoAssinatura: { type: String, default: null },
        produtosVersao: { type: Number, default: 0 },
        version: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "platform_plans", versionKey: false },
)

export const PLATFORM_PLANS_ID = "global"

export const PlatformPlans: Model<IPlatformPlans> =
    (mongoose.models.PlatformPlans as Model<IPlatformPlans>) || mongoose.model<IPlatformPlans>("PlatformPlans", platformPlansSchema)
