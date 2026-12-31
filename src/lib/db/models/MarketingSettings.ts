import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONSENT_PURPOSES, type ConsentPurpose } from "@/features/marketing/constants"

/** Configuração de Marketing da empresa (`marketing_settings`, um documento por empresa; ZC-93). Nasce desligada. */
export interface IMarketingConsentText {
    versao: number
    finalidade: ConsentPurpose
    texto: string
    criadoEm: Date
    criadoPor: string
}

export interface IMarketingSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    ativo: boolean
    ativadoEm: Date | null
    indicadores?: { qualificados: string[]; demonstracoes: string[] }
    finalidades: ConsentPurpose[]
    /** Todas as versões dos textos; vale a maior de cada finalidade. */
    textos: IMarketingConsentText[]
    /** Protege a edição concorrente. */
    versao: number
    /** Muda a cada envio à Meta: põe o desligamento em disputa com ele (ZC-100). Não é edição. */
    usos: number
    updatedBy: string | null
    updatedAt: Date | null
}

const settingsSchema = new Schema<IMarketingSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ativo: { type: Boolean, default: false },
        ativadoEm: { type: Date, default: null },
        indicadores: { type: new Schema({qualificados: [String], demonstracoes: [String]}, {_id:false}), default: undefined },
        finalidades: { type: [{ type: String, enum: CONSENT_PURPOSES }], default: () => ["atribuicao"] },
        textos: {
            type: [
                new Schema<IMarketingConsentText>(
                    {
                        versao: { type: Number, required: true },
                        finalidade: { type: String, enum: CONSENT_PURPOSES, required: true },
                        texto: { type: String, required: true },
                        criadoEm: { type: Date, required: true },
                        criadoPor: { type: String, required: true },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        versao: { type: Number, default: 0 },
        usos: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "marketing_settings" },
)
settingsSchema.index({ companyId: 1 }, { unique: true })

export const MarketingSettings: Model<IMarketingSettings> =
    (mongoose.models.MarketingSettings as Model<IMarketingSettings>) || mongoose.model<IMarketingSettings>("MarketingSettings", settingsSchema)
