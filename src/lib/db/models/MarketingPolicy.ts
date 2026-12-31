import mongoose, { Schema, type Model, type Types } from "mongoose"
import { RETENTION_FIELDS, type RetentionTerms } from "@/features/marketing/constants"

/**
 * Política GLOBAL dos prazos de Marketing (`marketing_policy`, documento único; ZC-93). `revisoes` guarda todas as
 * alterações: é dela que saem as reduções confirmadas, então uma ampliação posterior não as desfaz.
 */
export const MARKETING_POLICY_ID = "global"

export interface IMarketingPolicy {
    _id: string
    versao: number
    prazos: RetentionTerms
    revisoes: Array<{ versao: number; prazos: RetentionTerms; em: Date; por: string }>
    /** Última versão cujas reduções a rotina já gravou nos vencimentos. */
    aplicadaVersao: number
    /** Passagem única pelas mensagens antigas (retirada dos dados do clique), em lotes. */
    saneamento?: { cursor: Types.ObjectId | null; concluidoEm: Date | null } | null
    updatedAt: Date | null
}

const termsSchema = new Schema<RetentionTerms>(Object.fromEntries(RETENTION_FIELDS.map((field) => [field, { type: Number, required: true }])), { _id: false })

const policySchema = new Schema<IMarketingPolicy>(
    {
        _id: { type: String, required: true },
        versao: { type: Number, default: 0 },
        prazos: { type: termsSchema, required: true },
        revisoes: { type: [new Schema({ versao: { type: Number, required: true }, prazos: { type: termsSchema, required: true }, em: { type: Date, required: true }, por: { type: String, required: true } }, { _id: false })], default: [] },
        aplicadaVersao: { type: Number, default: 0 },
        saneamento: { type: new Schema({ cursor: { type: Schema.Types.ObjectId, default: null }, concluidoEm: { type: Date, default: null } }, { _id: false }), default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "marketing_policy" },
)

export const MarketingPolicy: Model<IMarketingPolicy> =
    (mongoose.models.MarketingPolicy as Model<IMarketingPolicy>) || mongoose.model<IMarketingPolicy>("MarketingPolicy", policySchema)
