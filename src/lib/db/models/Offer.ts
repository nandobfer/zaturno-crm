import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { DISCOUNT_TYPES, type DiscountType } from "@/features/offers/constants"

/**
 * Oferta — `offers`. Promoção da empresa com vigência, filiais e um ou mais produtos, cada um com
 * o seu desconto (percentual, valor ou preço promocional fixo). O preço final é calculado sobre o
 * preço ATUAL do produto (`finalPrice`); a cotação o congela. A situação exibida (vigente, agendada,
 * encerrada, inativa) vem de `ativa` + vigência (fim `null` = indeterminada, nunca encerra). Cadastro manual, planilha ou API de entrada
 * (`codigo`, único na empresa; gerado `OF-0001` quando o cadastro não informa).
 */

/**
 * Linha de preço do produto na oferta (#267): uma UF ou "Todas as UFs" (`"*"`), o desconto do à vista
 * (`null` = o da tabela) e o valor final das demais condições pela chave (ausente = o da tabela).
 */
export interface IOfferLine {
    uf: string
    desconto: { tipo: DiscountType; valor: number } | null
    condicoes: Record<string, number>
}

export interface IOfferItem {
    _id: Types.ObjectId
    productId: Types.ObjectId
    /**
     * Desconto do à vista na linha "Todas as UFs" (`null` sem ela). Nas ofertas gravadas antes das
     * linhas é o único preço do item; leia sempre por `itemLines` (`features/offers/lines.ts`).
     */
    desconto?: { tipo: DiscountType; valor: number } | null
    linhas?: IOfferLine[]
}

export interface IOffer {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    codigo: string
    nome: string
    descricao: string
    ativa: boolean
    /** `fim: null` = vigência indeterminada (vale a partir do início, sem término). */
    vigencia: { inicio: Date; fim: Date | null }
    /** Filiais da empresa ou `"todas"`. */
    filiais: Types.ObjectId[] | "todas"
    itens: IOfferItem[]
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const discountSchema = new Schema(
    {
        tipo: { type: String, enum: DISCOUNT_TYPES, required: true },
        valor: { type: Number, required: true, min: 0 },
    },
    { _id: false },
)

const lineSchema = new Schema<IOfferLine>(
    {
        uf: { type: String, required: true },
        desconto: { type: discountSchema, default: null },
        condicoes: { type: Schema.Types.Mixed, default: {} },
    },
    { _id: false, minimize: false },
)

const itemSchema = new Schema<IOfferItem>({
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    desconto: { type: discountSchema, default: null },
    linhas: { type: [lineSchema], default: undefined },
})

const offerSchema = new Schema<IOffer>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        codigo: { type: String, required: true, trim: true, maxlength: 60 },
        nome: { type: String, required: true, trim: true, maxlength: 160 },
        descricao: { type: String, trim: true, default: "" },
        ativa: { type: Boolean, default: true },
        vigencia: {
            inicio: { type: Date, required: true },
            fim: { type: Date, default: null },
        },
        filiais: { type: Schema.Types.Mixed, default: "todas" },
        itens: { type: [itemSchema], default: [] },
    },
    { collection: "offers" },
)

offerSchema.plugin(auditPlugin)
offerSchema.index({ companyId: 1, codigo: 1 }, { unique: true })
offerSchema.index({ companyId: 1, ativa: 1, "vigencia.fim": 1 })
offerSchema.index({ companyId: 1, "itens.productId": 1 })

export const Offer: Model<IOffer> = (mongoose.models.Offer as Model<IOffer>) || mongoose.model<IOffer>("Offer", offerSchema)
