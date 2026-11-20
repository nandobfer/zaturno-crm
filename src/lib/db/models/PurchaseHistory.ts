import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Histórico de compras — `purchase_history` (issue #125). Agregado MENSAL por cliente, item da fonte,
 * filial e mês, gravado pela fonte do histórico (planilha ou API de entrada). Guarda a chave bruta do
 * item (`chaves.sku`): o produto do CRM é casado NA LEITURA (`purchase-history-service.ts`), então
 * produto cadastrado depois vale sem regravar. Vale só o que é da fonte dona atual.
 */
export type PurchaseOrigin = "planilha" | "api"

export interface IPurchaseHistory {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    fonteId: Types.ObjectId
    origem: PurchaseOrigin
    clientId: Types.ObjectId
    filialId: Types.ObjectId
    /** Identificador do item na fonte (SKU). */
    itemRef: string
    chaves: { sku: string | null }
    /** `AAAA-MM` (Brasília). */
    mes: string
    quantidade: number
    ultimaCompraEm: Date | null
    gravadoEm: Date
}

const purchaseHistorySchema = new Schema<IPurchaseHistory>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        fonteId: { type: Schema.Types.ObjectId, ref: "DataSource", required: true },
        origem: { type: String, enum: ["planilha", "api"], required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
        itemRef: { type: String, required: true },
        chaves: {
            sku: { type: String, default: null },
        },
        mes: { type: String, required: true },
        quantidade: { type: Number, required: true },
        ultimaCompraEm: { type: Date, default: null },
        gravadoEm: { type: Date, required: true },
    },
    { collection: "purchase_history" },
)

purchaseHistorySchema.index({ companyId: 1, fonteId: 1, clientId: 1, filialId: 1, itemRef: 1, mes: 1 }, { unique: true })
purchaseHistorySchema.index({ companyId: 1, fonteId: 1, filialId: 1, mes: 1 })
purchaseHistorySchema.index({ companyId: 1, fonteId: 1, "chaves.sku": 1, mes: 1 })

export const PurchaseHistory: Model<IPurchaseHistory> = (mongoose.models.PurchaseHistory as Model<IPurchaseHistory>) || mongoose.model<IPurchaseHistory>("PurchaseHistory", purchaseHistorySchema)
