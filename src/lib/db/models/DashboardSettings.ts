import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configurações dos dashboards da empresa (`dashboard_settings`, uma por empresa). Nada de negócio
 * fica fixo no código: cada empresa define os seus indicadores de volume (nome, unidade e as
 * categorias de produto que entram) e o prazo para considerar uma mensagem "não entregue".
 */
export interface IVolumeIndicator {
    _id: Types.ObjectId
    nome: string
    unidade: string
    categorias: string[]
    ativo: boolean
}

export interface IDashboardSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    prazoNaoEntregueHoras: number
    indicadoresVolume: IVolumeIndicator[]
    /** Aba "Agente Vendedor": regra da carteira (ausência = padrão). Documentos antigos podem ter `funil`, não lido. */
    agenteVendedor?: { carteira: "lead" | "destino" | "filial" } | null
    updatedAt?: Date
}

const volumeIndicatorSchema = new Schema<IVolumeIndicator>({
    nome: { type: String, required: true, trim: true },
    unidade: { type: String, required: true, trim: true },
    categorias: { type: [String], default: [] },
    ativo: { type: Boolean, default: true },
})

const dashboardSettingsSchema = new Schema<IDashboardSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        prazoNaoEntregueHoras: { type: Number, default: 24, min: 1, max: 168 },
        indicadoresVolume: { type: [volumeIndicatorSchema], default: [] },
        agenteVendedor: {
            type: new Schema(
                { carteira: { type: String, enum: ["lead", "destino", "filial"], default: "lead" } },
                { _id: false },
            ),
            default: null,
        },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "dashboard_settings" },
)

dashboardSettingsSchema.index({ companyId: 1 }, { unique: true })

export const DashboardSettings: Model<IDashboardSettings> =
    (mongoose.models.DashboardSettings as Model<IDashboardSettings>) || mongoose.model<IDashboardSettings>("DashboardSettings", dashboardSettingsSchema)
