import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Último acesso do usuário a cada empresa (`company_accesses`, uma linha por usuário + empresa).
 * Preferência de navegação (sem auditoria): alimenta "Acessados recentemente", o "último acesso"
 * dos cartões da tela de seleção e a ordem do seletor de empresa.
 */
const companyAccessSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ultimoAcesso: { type: Date, required: true },
    },
    { collection: "company_accesses" },
)

companyAccessSchema.index({ userId: 1, companyId: 1 }, { unique: true })
companyAccessSchema.index({ companyId: 1 })

export type ICompanyAccess = InferSchemaType<typeof companyAccessSchema> & { _id: Types.ObjectId }

export const CompanyAccess: Model<ICompanyAccess> =
    (mongoose.models.CompanyAccess as Model<ICompanyAccess>) || mongoose.model<ICompanyAccess>("CompanyAccess", companyAccessSchema)
