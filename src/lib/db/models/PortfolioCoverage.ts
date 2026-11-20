import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Cobertura temporária da carteira (issue #88, `portfolio_coverages`): o vendedor PROVISÓRIO vê e atende
 * os clientes do TITULAR de `inicio` a `fim` (dias de Brasília `yyyy-MM-dd`, inclusivos). O dono não muda.
 * A situação (agendada, ativa, encerrada) é derivada. `transicoes` marca o que já foi aplicado por completo
 * nas conversas e leads (início e fim); `inicioTentadoEm` diz que o início começou (o fim precisa
 * devolver mesmo que o início não tenha terminado).
 */
export interface IPortfolioCoverage {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    titularId: Types.ObjectId
    provisorioId: Types.ObjectId
    inicio: string
    fim: string
    criadaPorId: Types.ObjectId | null
    encerradaEm: Date | null
    encerradaPorId: Types.ObjectId | null
    cancelada: boolean
    transicoes: { iniciadaEm: Date | null; inicioTentadoEm?: Date | null; finalizadaEm: Date | null }
    createdAt: Date
}

const coverageSchema = new Schema<IPortfolioCoverage>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        titularId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        provisorioId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        inicio: { type: String, required: true },
        fim: { type: String, required: true },
        criadaPorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        encerradaEm: { type: Date, default: null },
        encerradaPorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        cancelada: { type: Boolean, default: false },
        transicoes: {
            type: new Schema({ iniciadaEm: { type: Date, default: null }, inicioTentadoEm: { type: Date, default: null }, finalizadaEm: { type: Date, default: null } }, { _id: false }),
            default: () => ({ iniciadaEm: null, inicioTentadoEm: null, finalizadaEm: null }),
        },
        createdAt: { type: Date, default: () => new Date(), immutable: true },
    },
    { collection: "portfolio_coverages" },
)

coverageSchema.index({ companyId: 1, provisorioId: 1, inicio: 1, fim: 1 })
coverageSchema.index({ companyId: 1, titularId: 1, inicio: 1, fim: 1 })
coverageSchema.index({ companyId: 1, encerradaEm: 1, fim: 1 })

export const PortfolioCoverage: Model<IPortfolioCoverage> =
    (mongoose.models.PortfolioCoverage as Model<IPortfolioCoverage>) || mongoose.model<IPortfolioCoverage>("PortfolioCoverage", coverageSchema)
