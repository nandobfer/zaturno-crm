import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CREDENTIAL_OPERATIONS, SITE_PROBLEMS, type CredentialOperation, type SiteProblem } from "@/features/marketing/sites/constants"

/** Site da empresa que envia formulários ao CRM (`marketing_sites`, ZC-94). A credencial fica só como hash. */
export interface IMarketingSite {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    /** Identificador público da instalação. */
    publicId: string
    nome: string
    origens: string[]
    ativo: boolean
    credencial: { prefixo: string; hash: string; criadaEm: Date; criadaPor: string } | null
    /** Confirmação em aberto de uma operação na credencial: uso único, presa à pessoa e à sessão. */
    confirmacaoCredencial?: { hash: string; operacao: CredentialOperation; sessao: string; expiraEm: Date } | null
    detectadoEm: Date | null
    ultimaComunicacaoEm: Date | null
    ultimaSubmissaoEm: Date | null
    problema: { categoria: SiteProblem; em: Date } | null
    versao: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const siteSchema = new Schema<IMarketingSite>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        publicId: { type: String, required: true, immutable: true },
        nome: { type: String, required: true },
        origens: { type: [String], required: true },
        ativo: { type: Boolean, default: false },
        credencial: {
            type: new Schema({ prefixo: { type: String, required: true }, hash: { type: String, required: true }, criadaEm: { type: Date, required: true }, criadaPor: { type: String, required: true } }, { _id: false }),
            default: null,
        },
        confirmacaoCredencial: {
            type: new Schema({ hash: { type: String, required: true }, operacao: { type: String, enum: CREDENTIAL_OPERATIONS, required: true }, sessao: { type: String, required: true }, expiraEm: { type: Date, required: true } }, { _id: false }),
            default: null,
        },
        detectadoEm: { type: Date, default: null },
        ultimaComunicacaoEm: { type: Date, default: null },
        ultimaSubmissaoEm: { type: Date, default: null },
        problema: { type: new Schema({ categoria: { type: String, enum: SITE_PROBLEMS, required: true }, em: { type: Date, required: true } }, { _id: false }), default: null },
        versao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_sites" },
)
siteSchema.index({ publicId: 1 }, { unique: true })
siteSchema.index({ companyId: 1, createdAt: 1 })

export const MarketingSite: Model<IMarketingSite> = (mongoose.models.MarketingSite as Model<IMarketingSite>) || mongoose.model<IMarketingSite>("MarketingSite", siteSchema)
