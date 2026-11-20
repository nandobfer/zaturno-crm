import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { CONNECTOR_IDS, DATA_ENTITIES } from "@/features/data-sources/constants"

/**
 * Fonte de dados de uma empresa (`data_sources`, ADR 0001): o conector (API de entrada,
 * planilha), as entidades que ela alimenta e os parâmetros do conector. Uma fonte dona por entidade
 * na empresa (o serviço garante). `sincronizacao` guarda, por entidade, a última execução concluída
 * (base do incremental) e a última falha (limpa no próximo sucesso).
 */
const syncStateSchema = new Schema(
    {
        sincronizadoEm: { type: Date, default: null },
        falha: {
            type: new Schema({ em: { type: Date, required: true }, erro: { type: String, required: true } }, { _id: false }),
            default: null,
        },
    },
    { _id: false },
)

const dataSourceSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conector: { type: String, enum: CONNECTOR_IDS, required: true },
        nome: { type: String, trim: true, required: true, maxlength: 60 },
        entidades: { type: [{ type: String, enum: DATA_ENTITIES }], default: [] },
        /** Parâmetros do conector (ex.: painéis ligados). */
        parametros: { type: Schema.Types.Mixed, default: {} },
        ativo: { type: Boolean, default: true },
        sincronizacao: { type: Map, of: syncStateSchema, default: {} },
    },
    { collection: "data_sources", minimize: false },
)

dataSourceSchema.plugin(auditPlugin)
dataSourceSchema.index({ companyId: 1, conector: 1 }, { unique: true })
dataSourceSchema.index({ companyId: 1, entidades: 1 })

export type IDataSource = InferSchemaType<typeof dataSourceSchema> & { _id: Types.ObjectId }

export const DataSource: Model<IDataSource> =
    (mongoose.models.DataSource as Model<IDataSource>) || mongoose.model<IDataSource>("DataSource", dataSourceSchema)
