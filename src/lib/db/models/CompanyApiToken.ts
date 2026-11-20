import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Token da API de entrada de uma empresa (`company_api_tokens`, ADR 0001; STD-027). Guarda só o
 * HASH (SHA-256) — o valor aparece uma única vez, ao gerar — e o prefixo visível para reconhecer o
 * token na tela. `entidades` = o que o token pode enviar. Revogado não volta.
 * Token da EMPRESA: `companyId`. Token do SISTEMA (Administração › Integrações › API do CRM):
 * `companyId: null` e `companyIds` = as empresas escolhidas, uma a uma (nunca "todas").
 */
const companyApiTokenSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        companyIds: { type: [{ type: Schema.Types.ObjectId, ref: "Company" }], default: [] },
        nome: { type: String, trim: true, required: true, maxlength: 60 },
        prefixo: { type: String, required: true },
        hash: { type: String, required: true },
        entidades: { type: [String], default: [] },
        ultimoUsoEm: { type: Date, default: null },
        revogadoEm: { type: Date, default: null },
    },
    { collection: "company_api_tokens" },
)

companyApiTokenSchema.plugin(auditPlugin)
companyApiTokenSchema.index({ companyId: 1, revogadoEm: 1 })
companyApiTokenSchema.index({ companyIds: 1, revogadoEm: 1 })
companyApiTokenSchema.index({ hash: 1 }, { unique: true })

export type ICompanyApiToken = InferSchemaType<typeof companyApiTokenSchema> & { _id: Types.ObjectId }

export const CompanyApiToken: Model<ICompanyApiToken> =
    (mongoose.models.CompanyApiToken as Model<ICompanyApiToken>) || mongoose.model<ICompanyApiToken>("CompanyApiToken", companyApiTokenSchema)
