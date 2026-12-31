import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { PAGE_STATES, type PageState } from "@/features/marketing/meta-lead-ads/constants"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Página do Facebook conectada pela empresa para receber formulários (`marketing_meta_pages`, ZC-96). O token fica
 * cifrado e nunca sai do servidor; desconectar o apaga e mantém o registro, para a reconexão reencontrar os formulários.
 */
export interface IMarketingMetaPage {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    pageId: string
    nome: string
    accessToken: EncryptedSecret | null
    estado: PageState
    /** Categoria do problema de acesso, sem o texto devolvido pela Meta. */
    problema: string | null
    assinadaEm: Date | null
    verificadaEm: Date | null
    conectadaPor: string
    createdAt?: Date
    updatedAt?: Date
}

const pageSchema = new Schema<IMarketingMetaPage>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        pageId: { type: String, required: true },
        nome: { type: String, required: true },
        accessToken: { type: Schema.Types.Mixed, default: null },
        estado: { type: String, enum: PAGE_STATES, required: true },
        problema: { type: String, default: null },
        assinadaEm: { type: Date, default: null },
        verificadaEm: { type: Date, default: null },
        conectadaPor: { type: String, required: true },
    },
    { collection: "marketing_meta_pages" },
)
pageSchema.plugin(auditPlugin)
pageSchema.index({ companyId: 1, pageId: 1 }, { unique: true })
// O webhook só traz a página: é por ela que se chega às empresas.
pageSchema.index({ pageId: 1 })

export const MarketingMetaPage: Model<IMarketingMetaPage> =
    (mongoose.models.MarketingMetaPage as Model<IMarketingMetaPage>) || mongoose.model<IMarketingMetaPage>("MarketingMetaPage", pageSchema)
