import mongoose, { Schema, type Model, type Types } from "mongoose"
import { REQUEST_STATUSES, REQUEST_TYPES, type PortfolioRequestStatus, type PortfolioRequestType } from "@/features/portfolios/constants"

/**
 * Pedido de carteira (issue #88, `portfolio_requests`):
 * - `cliente`: "Pedir para minha carteira" um cliente específico (aguardando → aprovado | recusado);
 * - `mais_clientes`: "Pedir mais clientes" ao gerente (aguardando → atendido | recusado).
 * Índices únicos parciais garantem um pedido aguardando por cliente e um "Pedir mais" por vendedor.
 */
export interface IPortfolioRequest {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    tipo: PortfolioRequestType
    solicitanteId: Types.ObjectId
    clientId: Types.ObjectId | null
    /** Dono do cliente quando o pedido foi feito (pedido de cliente). */
    donoAtualId: Types.ObjectId | null
    /** Filiais de quem decide: a do cliente ou as do vendedor que pediu mais clientes. */
    filialIds: Types.ObjectId[]
    motivo: string
    quantidade: number | null
    cidades: string[]
    status: PortfolioRequestStatus
    decididoPorId: Types.ObjectId | null
    decididoEm: Date | null
    motivoRecusa: string | null
    clientesRecebidos: number
    createdAt: Date
}

const requestSchema = new Schema<IPortfolioRequest>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        tipo: { type: String, enum: [...REQUEST_TYPES], required: true },
        solicitanteId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        donoAtualId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        filialIds: { type: [Schema.Types.ObjectId], ref: "Branch", default: [] },
        motivo: { type: String, required: true, trim: true },
        quantidade: { type: Number, default: null },
        cidades: { type: [String], default: [] },
        status: { type: String, enum: [...REQUEST_STATUSES], default: "aguardando" },
        decididoPorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        decididoEm: { type: Date, default: null },
        motivoRecusa: { type: String, default: null },
        clientesRecebidos: { type: Number, default: 0 },
        createdAt: { type: Date, default: () => new Date(), immutable: true },
    },
    { collection: "portfolio_requests" },
)

requestSchema.index({ companyId: 1, status: 1, createdAt: 1 })
requestSchema.index({ companyId: 1, solicitanteId: 1, createdAt: -1 })
requestSchema.index({ companyId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { tipo: "cliente", status: "aguardando" }, name: "portfolio_request_client_pending" })
requestSchema.index({ companyId: 1, solicitanteId: 1 }, { unique: true, partialFilterExpression: { tipo: "mais_clientes", status: "aguardando" }, name: "portfolio_request_more_pending" })

export const PortfolioRequest: Model<IPortfolioRequest> =
    (mongoose.models.PortfolioRequest as Model<IPortfolioRequest>) || mongoose.model<IPortfolioRequest>("PortfolioRequest", requestSchema)
