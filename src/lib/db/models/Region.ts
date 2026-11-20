import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Regional de uma empresa (`regions`, dado de negócio: sempre com `companyId`). Agrupa filiais
 * (`branches.regionalId`); usuário vinculado à regional vê as filiais dela (escopo `filial`).
 * Não é excluída: desativar tira o acesso de quem está vinculado por ela.
 */
const regionSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        codigo: {
            type: String,
            required: [true, "Código é obrigatório"],
            trim: true,
            uppercase: true,
            maxlength: [20, "Código não pode exceder 20 caracteres"],
        },
        nome: {
            type: String,
            required: [true, "Nome é obrigatório"],
            trim: true,
            maxlength: [60, "Nome não pode exceder 60 caracteres"],
        },
        ativa: { type: Boolean, default: true },
    },
    { collection: "regions" },
)

regionSchema.plugin(auditPlugin)
regionSchema.index({ companyId: 1, codigo: 1 }, { unique: true })
regionSchema.index({ companyId: 1, nome: 1 }, { unique: true })

export type IRegion = InferSchemaType<typeof regionSchema> & { _id: Types.ObjectId }

export const Region: Model<IRegion> = (mongoose.models.Region as Model<IRegion>) || mongoose.model<IRegion>("Region", regionSchema)
