import mongoose, { Schema, type Model, type Types } from "mongoose"
import { REPORT_FILE_FORMATS, REPORT_ORIGINS, REPORT_TYPES, type ReportFileFormat, type ReportOrigin, type ReportType } from "@/features/reports/constants"

/**
 * Relatório gerado pelo Agente Assistente ou pelo MCP (`report_files`): PDF (ZC-30), XLSX ou CSV (ZC-89). Registro
 * leve de quem pediu, quando, o tipo, o formato, os filtros e o arquivo no storage (`companies/{companyId}/reports/{id}/…`).
 * Só quem gerou baixa (`GET /api/{slug}/reports/{id}/download`). O conteúdo do relatório não é guardado aqui — só no
 * arquivo. Registro anterior à ZC-89 não tem `formato` e é lido como PDF.
 */
export interface IReportFile {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: Types.ObjectId
    tipo: ReportType
    formato?: ReportFileFormat
    titulo: string
    filtros: Array<{ rotulo: string; valor: string }>
    periodo: string | null
    /** Permissões além da do tipo que os dados exigiram (ex.: `dashboard.ranking`); conferidas a cada download. */
    permissoes?: string[]
    arquivo: { key: string; nome: string; size: number; sha256: string; contentType?: string; paginas?: number | null; linhas?: number | null }
    origem: ReportOrigin
    createdAt: Date
}

const reportFileSchema = new Schema<IReportFile>(
    {
        companyId: { type: Schema.Types.ObjectId, required: true, index: true },
        userId: { type: Schema.Types.ObjectId, required: true },
        tipo: { type: String, enum: REPORT_TYPES, required: true },
        formato: { type: String, enum: REPORT_FILE_FORMATS, default: "pdf" },
        titulo: { type: String, required: true },
        filtros: { type: [new Schema({ rotulo: String, valor: String }, { _id: false })], default: [] },
        periodo: { type: String, default: null },
        permissoes: { type: [String], default: [] },
        arquivo: {
            type: new Schema(
                { key: { type: String, required: true }, nome: { type: String, required: true }, size: Number, sha256: String, contentType: String, paginas: { type: Number, default: null }, linhas: { type: Number, default: null } },
                { _id: false },
            ),
            required: true,
        },
        origem: { type: String, enum: REPORT_ORIGINS, required: true },
    },
    { collection: "report_files", timestamps: { createdAt: true, updatedAt: false } },
)

reportFileSchema.index({ companyId: 1, userId: 1, createdAt: -1 })

export const ReportFile: Model<IReportFile> = (mongoose.models.ReportFile as Model<IReportFile>) || mongoose.model<IReportFile>("ReportFile", reportFileSchema)
