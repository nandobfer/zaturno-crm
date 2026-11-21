import mongoose, { Schema, type Model } from "mongoose"

/**
 * Configuração GLOBAL do cadastro de novos usuários (`auth_settings`, documento único `_id: "global"`),
 * administrada na integração "Autenticação" (cópia do `PerfixSettings` do dndicas). `defaultRoleId` é o
 * perfil dado a quem se cadastra sozinho (`/sign-up`) ou entra pela primeira vez com o Google; `null`
 * desliga o cadastro. `version` protege contra edição concorrente.
 */
export interface IAuthSettings {
    _id: string
    defaultRoleId: string | null
    version: number
    updatedBy: string | null
    updatedAt: Date | null
}

const authSettingsSchema = new Schema<IAuthSettings>(
    {
        _id: { type: String, required: true },
        defaultRoleId: { type: String, default: null },
        version: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "auth_settings", versionKey: false },
)

export const AUTH_SETTINGS_ID = "global"

export const AuthSettings: Model<IAuthSettings> =
    (mongoose.models.AuthSettings as Model<IAuthSettings>) || mongoose.model<IAuthSettings>("AuthSettings", authSettingsSchema)
