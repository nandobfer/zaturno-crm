import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONFIRMATION_MODES, FORM_FIELDS, SITE_PROBLEMS, type ConfirmationMode, type FormField, type SiteProblem } from "@/features/marketing/sites/constants"

/** Formulário de um site (`marketing_forms`, ZC-94): mapeamento, confirmação e destino no funil. */
export interface IMarketingForm {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    siteId: Types.ObjectId
    identificador: string
    nome: string
    seletor: string
    confirmacao: ConfirmationMode
    confirmacaoValor: string
    mapeamento: Record<FormField, string>
    filialId: Types.ObjectId | null
    etapa: string
    ativo: boolean
    ultimaSubmissaoEm: Date | null
    /** Problema relatado neste formulário: só aparece para quem alcança a filial dele. */
    diagnostico?: { categoria: SiteProblem; em: Date } | null
    versao: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const formSchema = new Schema<IMarketingForm>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        identificador: { type: String, required: true, immutable: true },
        nome: { type: String, required: true },
        seletor: { type: String, default: "" },
        confirmacao: { type: String, enum: CONFIRMATION_MODES, required: true },
        confirmacaoValor: { type: String, default: "" },
        mapeamento: { type: new Schema(Object.fromEntries(FORM_FIELDS.map((field) => [field, { type: String, default: "" }])), { _id: false }), required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        etapa: { type: String, required: true },
        ativo: { type: Boolean, default: false },
        ultimaSubmissaoEm: { type: Date, default: null },
        diagnostico: { type: new Schema({ categoria: { type: String, enum: SITE_PROBLEMS, required: true }, em: { type: Date, required: true } }, { _id: false }), default: null },
        versao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_forms" },
)
formSchema.index({ companyId: 1, siteId: 1, identificador: 1 }, { unique: true })

export const MarketingForm: Model<IMarketingForm> = (mongoose.models.MarketingForm as Model<IMarketingForm>) || mongoose.model<IMarketingForm>("MarketingForm", formSchema)
