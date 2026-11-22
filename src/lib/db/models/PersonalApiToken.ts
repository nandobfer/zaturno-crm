import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Token pessoal de acesso de agentes ao MCP do Zaturno (`personal_api_tokens`, ZC-19). Dado pessoal e global
 * (sem `companyId`): o token age como o dono, com as empresas, permissões e escopos dele. Guarda só o HASH
 * (SHA-256) — o valor aparece uma única vez, ao gerar — e o prefixo visível. `acesso` e `dominios` deixam o
 * token valer MENOS que a pessoa (nunca mais). Revogado não volta.
 */
const personalApiTokenSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        authId: { type: String, required: true },
        nome: { type: String, trim: true, required: true, maxlength: 60 },
        prefixo: { type: String, required: true },
        hash: { type: String, required: true },
        acesso: { type: String, enum: ["leitura", "escrita"], required: true },
        /** Domínios liberados (`MCP_DOMAINS`); vazio = todos. */
        dominios: { type: [String], default: [] },
        expiraEm: { type: Date, default: null },
        ultimoUsoEm: { type: Date, default: null },
        revogadoEm: { type: Date, default: null },
    },
    { collection: "personal_api_tokens" },
)

personalApiTokenSchema.plugin(auditPlugin)
personalApiTokenSchema.index({ userId: 1, revogadoEm: 1 })
personalApiTokenSchema.index({ hash: 1 }, { unique: true })

export type IPersonalApiToken = InferSchemaType<typeof personalApiTokenSchema> & { _id: Types.ObjectId }

export const PersonalApiToken: Model<IPersonalApiToken> =
    (mongoose.models.PersonalApiToken as Model<IPersonalApiToken>) || mongoose.model<IPersonalApiToken>("PersonalApiToken", personalApiTokenSchema)
