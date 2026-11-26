import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Histórico de compras por item guardado no CRM (`client_purchases`, issue #45): base do Agente
 * Classificador e do filtro "Comprou o produto". Origem `crm`: itens da cotação aceita na conversão do
 * lead (`chave` = cotação:item). Reabrir o lead convertido apaga os itens dela.
 * Guarda só os últimos 24 meses. `productId` liga ao catálogo pelo SKU; `null` = fora do catálogo.
 */
const clientPurchaseSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        origem: { type: String, enum: ["crm"], required: true },
        chave: { type: String, required: true },
        data: { type: Date, required: true },
        /** Cotação (CRM): cada valor distinto é uma compra. */
        nota: { type: String, default: null },
        codigo: { type: String, default: null },
        productId: { type: Schema.Types.ObjectId, ref: "Product", default: null },
        descricao: { type: String, default: "" },
        quantidade: { type: Number, default: 0 },
        valor: { type: Number, default: 0 },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        quoteId: { type: Schema.Types.ObjectId, ref: "Quote", default: null },
    },
    { collection: "client_purchases" },
)

clientPurchaseSchema.index({ companyId: 1, origem: 1, chave: 1 }, { unique: true })
clientPurchaseSchema.index({ companyId: 1, clientId: 1, data: -1 })
clientPurchaseSchema.index({ companyId: 1, productId: 1, data: -1 })
clientPurchaseSchema.index({ companyId: 1, data: -1 })

export type IClientPurchase = InferSchemaType<typeof clientPurchaseSchema> & { _id: Types.ObjectId }

export const ClientPurchase: Model<IClientPurchase> =
    (mongoose.models.ClientPurchase as Model<IClientPurchase>) || mongoose.model<IClientPurchase>("ClientPurchase", clientPurchaseSchema)
