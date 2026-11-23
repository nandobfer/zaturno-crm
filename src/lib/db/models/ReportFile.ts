import mongoose, { Schema, type Model, type Types } from "mongoose"
import { REPORT_ORIGINS, REPORT_TYPES, type ReportOrigin, type ReportType } from "@/features/reports/constants"

/**
 * Relatório em PDF gerado pelo Agente Assistente ou pelo MCP (`report_files`, ZC-30): registro leve de quem pediu,
 * quando, o tipo, os filtros e o arquivo no storage (`companies/{companyId}/reports/{id}/…`). Só quem gerou baixa
 * (`GET /api/{slug}/reports/{id}/pdf`). O conteúdo do relatório não é guardado aqui — só no PDF.
 */
export interface IReportFile {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: Types.ObjectId
    tipo: ReportType
    titulo: string
    filtros: Array<{ rotulo: string; valor: string }>
    periodo: string | null
    arquivo: { key: string; nome: string; size: number; sha256: string; paginas: number }
    origem: ReportOrigin
    createdAt: Date
}

const reportFileSchema = new Schema<IReportFile>(
    {
        companyId: { type: Schema.Types.ObjectId, required: true, index: true },
        userId: { type: Schema.Types.ObjectId, required: true },
        tipo: { type: String, enum: REPORT_TYPES, required: true },
        titulo: { type: String, required: true },
        filtros: { type: [new Schema({ rotulo: String, valor: String }, { _id: false })], default: [] },
        periodo: { type: String, default: null },
        arquivo: {
            type: new Schema({ key: { type: String, required: true }, nome: { type: String, required: true }, size: Number, sha256: String, paginas: Number }, { _id: false }),
            required: true,
        },
        origem: { type: String, enum: REPORT_ORIGINS, required: true },
    },
    { collection: "report_files", timestamps: { createdAt: true, updatedAt: false } },
)

reportFileSchema.index({ companyId: 1, userId: 1, createdAt: -1 })

export const ReportFile: Model<IReportFile> = (mongoose.models.ReportFile as Model<IReportFile>) || mongoose.model<IReportFile>("ReportFile", reportFileSchema)
