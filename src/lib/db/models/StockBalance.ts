import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Saldo de estoque — `stock_balances` (issue #116). Um por produto e filial da empresa, gravado pela
 * fonte do estoque (API de entrada ou planilha). Só `disponivel` é obrigatório; `atualizadoEm` é a
 * última gravação (mais de 24 h = Desatualizado). A situação é calculada na leitura
 * (`features/stock/utils/stock-status.ts`).
 */
export interface IStockBalance {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    productId: Types.ObjectId
    branchId: Types.ObjectId
    disponivel: number
    reservado: number | null
    emTransito: number | null
    /** Dia da chegada do que está em trânsito (meio-dia UTC do dia `AAAA-MM-DD`). */
    previsaoChegada: Date | null
    estoqueMinimo: number | null
    atualizadoEm: Date
    fonteId: Types.ObjectId | null
    origem: "api" | "planilha"
    createdAt?: Date
    updatedAt?: Date
}

const stockBalanceSchema = new Schema<IStockBalance>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
        disponivel: { type: Number, required: true, min: 0 },
        reservado: { type: Number, default: null, min: 0 },
        emTransito: { type: Number, default: null, min: 0 },
        previsaoChegada: { type: Date, default: null },
        estoqueMinimo: { type: Number, default: null, min: 0 },
        atualizadoEm: { type: Date, required: true },
        fonteId: { type: Schema.Types.ObjectId, ref: "DataSource", default: null },
        origem: { type: String, enum: ["api", "planilha"], required: true },
    },
    { collection: "stock_balances" },
)

stockBalanceSchema.plugin(auditPlugin)
stockBalanceSchema.index({ companyId: 1, productId: 1, branchId: 1 }, { unique: true })
stockBalanceSchema.index({ companyId: 1, branchId: 1, disponivel: 1 })

export const StockBalance: Model<IStockBalance> = (mongoose.models.StockBalance as Model<IStockBalance>) || mongoose.model<IStockBalance>("StockBalance", stockBalanceSchema)
