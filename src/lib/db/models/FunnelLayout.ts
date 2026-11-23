import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Ordem das colunas do kanban e automações do funil de uma empresa (`funnel_layouts`, ZC-29; o
 * `task_board_layout` do Opex, um por empresa). `ordem` tem só as colunas do kanban (andamento e
 * venda); Perdido e Opt-out ficam no painel de desfechos. Cada automação aponta para a chave de uma
 * coluna de andamento (`null` = desligada; a de entrada é obrigatória).
 */
export interface IFunnelLayout {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    ordem: string[]
    automacoes: { entrada: string; resposta: string | null; primeiraCotacao: string | null }
    /** Sobe a cada mudança do quadro (colunas, ordem ou automações): valida o cache de leitura de cada instância. */
    versao: number
    createdAt?: Date
    updatedAt?: Date
}

const funnelLayoutSchema = new Schema<IFunnelLayout>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ordem: { type: [String], default: [] },
        automacoes: {
            entrada: { type: String, required: true },
            resposta: { type: String, default: null },
            primeiraCotacao: { type: String, default: null },
        },
        versao: { type: Number, default: 0 },
    },
    { collection: "funnel_layouts", minimize: false },
)

funnelLayoutSchema.plugin(auditPlugin)
funnelLayoutSchema.index({ companyId: 1 }, { unique: true })

export const FunnelLayout: Model<IFunnelLayout> = (mongoose.models.FunnelLayout as Model<IFunnelLayout>) || mongoose.model<IFunnelLayout>("FunnelLayout", funnelLayoutSchema)
