import mongoose, { Schema, type Model } from "mongoose"

/**
 * Planos da página inicial (`platform_plans`, documento único `_id: "global"`), administrados na integração "Planos"
 * (ZC-9). Recurso GLOBAL da plataforma (sem empresa). A ordem da lista é a ordem de exibição; `version` protege contra
 * edição concorrente.
 */
export interface PlatformPlanDoc {
    id: string
    nome: string
    publico: string
    preco: number
    periodo: "mensal" | "anual"
    beneficios: string[]
    destaque: boolean
    ativo: boolean
}

export interface IPlatformPlans {
    _id: string
    planos: PlatformPlanDoc[]
    version: number
    updatedBy: string | null
    updatedAt: Date | null
}

const planSchema = new Schema<PlatformPlanDoc>(
    {
        id: { type: String, required: true },
        nome: { type: String, required: true },
        publico: { type: String, default: "" },
        preco: { type: Number, required: true },
        periodo: { type: String, enum: ["mensal", "anual"], required: true },
        beneficios: { type: [String], default: [] },
        destaque: { type: Boolean, default: false },
        ativo: { type: Boolean, default: true },
    },
    { _id: false },
)

const platformPlansSchema = new Schema<IPlatformPlans>(
    {
        _id: { type: String, required: true },
        planos: { type: [planSchema], default: [] },
        version: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "platform_plans", versionKey: false },
)

export const PLATFORM_PLANS_ID = "global"

export const PlatformPlans: Model<IPlatformPlans> =
    (mongoose.models.PlatformPlans as Model<IPlatformPlans>) || mongoose.model<IPlatformPlans>("PlatformPlans", platformPlansSchema)
