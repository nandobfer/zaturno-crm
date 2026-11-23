import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { COLUMN_DESCRIPTION_MAX, COLUMN_ICON_KEYS, COLUMN_NAME_MAX, COLUMN_TYPES, type FunnelColumnIcon, type FunnelColumnType } from "@/features/funnel/board"

/**
 * Coluna do funil de uma empresa (`funnel_columns`, ZC-29; um documento por coluna, como o
 * `task_board_columns` do Opex). A `key` é estável (leads, eventos, relatórios, MCP e links usam a
 * chave); nome, cor, ícone, descrição e regras são editáveis. `tipo` é imutável: colunas criadas pela
 * pessoa são `andamento`; `venda`, `perdido` e `opt_out` têm as chaves fixas `convertido`, `perdido` e
 * `opt_out`. A ordem do kanban e as automações ficam em `funnel_layouts`.
 */
export interface IFunnelColumn {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    key: string
    nome: string
    cor: string
    icone: FunnelColumnIcon
    descricao: string
    tipo: FunnelColumnType
    permiteCriacao: boolean
    cancelaCotacoes: boolean
    exigeJustificativa: boolean
    createdAt?: Date
    updatedAt?: Date
}

const funnelColumnSchema = new Schema<IFunnelColumn>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        key: { type: String, required: true },
        nome: { type: String, required: true, trim: true, maxlength: COLUMN_NAME_MAX },
        cor: { type: String, required: true },
        icone: { type: String, enum: COLUMN_ICON_KEYS, required: true },
        descricao: { type: String, trim: true, default: "", maxlength: COLUMN_DESCRIPTION_MAX },
        tipo: { type: String, enum: COLUMN_TYPES, required: true, immutable: true },
        permiteCriacao: { type: Boolean, default: false },
        cancelaCotacoes: { type: Boolean, default: false },
        exigeJustificativa: { type: Boolean, default: false },
    },
    { collection: "funnel_columns", minimize: false },
)

funnelColumnSchema.plugin(auditPlugin)
funnelColumnSchema.index({ companyId: 1, key: 1 }, { unique: true })

export const FunnelColumn: Model<IFunnelColumn> = (mongoose.models.FunnelColumn as Model<IFunnelColumn>) || mongoose.model<IFunnelColumn>("FunnelColumn", funnelColumnSchema)
