import mongoose, { Schema, type Model, type Types } from "mongoose"
import { PRODUCT_ORIGINS, type ProductOrigin } from "@/features/products/constants"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Produto — `products`. Catálogo da empresa: cadastro manual, planilha ou API de entrada (pelo
 * `sku`, único na empresa). Preços por UF e vigência em `precos` (ADR 0004; leitura sempre por
 * `resolvePrice`, `features/products/pricing.ts`); as ofertas aplicam desconto sobre o preço base.
 * Nada é apagado quando há oferta usando o produto: desative (`ativo: false`).
 */

export interface IProductImage {
    key: string
    contentType: string
    atualizadoEm: Date
}

/** Preço de uma UF (`"*"` = Todas as UFs) a partir de um dia, por chave de condição de pagamento. */
export interface IProductPrice {
    uf: string
    vigenteDesde: Date
    valores: Record<string, number>
    /** Importação de tabela de preços que gravou a linha (cancelar agendamento); `null` = tela/API. */
    importacaoId: Types.ObjectId | null
}

export interface IProductOriginInfo {
    tipo: ProductOrigin
    /** Cadastro (manual) ou última gravação pela planilha/API. */
    em: Date
}

export interface IProduct {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    sku: string
    nome: string
    descricao: string
    categoria: string
    unidade: string
    precos: IProductPrice[]
    origem: IProductOriginInfo
    /** Campos personalizados da empresa (`custom_fields` com entidade `produtos`): `{ chave: valor }`. */
    campos?: Record<string, unknown>
    imagem: IProductImage | null
    ativo: boolean
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const imageSchema = new Schema<IProductImage>(
    {
        key: { type: String, required: true },
        contentType: { type: String, required: true },
        atualizadoEm: { type: Date, required: true },
    },
    { _id: false },
)

const priceSchema = new Schema<IProductPrice>(
    {
        uf: { type: String, required: true, uppercase: true, match: /^(\*|[A-Z]{2})$/ },
        vigenteDesde: { type: Date, required: true },
        // Objeto simples (não Map): igual em documento e em `.lean()`; validado pelo Zod na entrada.
        valores: { type: Schema.Types.Mixed, required: true },
        importacaoId: { type: Schema.Types.ObjectId, default: null },
    },
    { _id: false },
)

const originSchema = new Schema<IProductOriginInfo>(
    {
        tipo: { type: String, enum: PRODUCT_ORIGINS, required: true },
        em: { type: Date, required: true },
    },
    { _id: false },
)

const productSchema = new Schema<IProduct>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 60 },
        nome: { type: String, required: true, trim: true, maxlength: 160 },
        descricao: { type: String, trim: true, default: "" },
        categoria: { type: String, trim: true, default: "" },
        unidade: { type: String, trim: true, default: "un" },
        precos: { type: [priceSchema], default: [] },
        origem: { type: originSchema, required: true },
        campos: { type: Schema.Types.Mixed, default: {} },
        imagem: { type: imageSchema, default: null },
        ativo: { type: Boolean, default: true },
    },
    { collection: "products" },
)

productSchema.plugin(auditPlugin)
productSchema.index({ companyId: 1, sku: 1 }, { unique: true })
productSchema.index({ companyId: 1, ativo: 1, nome: 1 })

export const Product: Model<IProduct> = (mongoose.models.Product as Model<IProduct>) || mongoose.model<IProduct>("Product", productSchema)
