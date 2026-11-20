import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Preferências de um usuário numa empresa (`user_preferences`, uma por usuário e empresa), gravadas
 * no servidor para valer em qualquer navegador. `null` = segue o padrão da empresa.
 */
export interface IUserPreference {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: Types.ObjectId
    historicoCliente: { exibirCanceladas: boolean | null }
    /** Resumo matinal no WhatsApp (issue #90): `false` = o vendedor desligou; `null` = recebe. */
    resumoMatinal?: { receber: boolean | null } | null
    updatedAt?: Date
}

const userPreferenceSchema = new Schema<IUserPreference>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        historicoCliente: {
            type: new Schema({ exibirCanceladas: { type: Boolean, default: null } }, { _id: false }),
            default: () => ({ exibirCanceladas: null }),
        },
        resumoMatinal: {
            type: new Schema({ receber: { type: Boolean, default: null } }, { _id: false }),
            default: null,
        },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "user_preferences" },
)

userPreferenceSchema.index({ companyId: 1, userId: 1 }, { unique: true })

export const UserPreference: Model<IUserPreference> =
    (mongoose.models.UserPreference as Model<IUserPreference>) || mongoose.model<IUserPreference>("UserPreference", userPreferenceSchema)
