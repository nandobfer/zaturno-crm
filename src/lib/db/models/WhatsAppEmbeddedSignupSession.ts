import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { EMBEDDED_SIGNUP_FINISH_EVENTS, type EmbeddedSignupFinishEvent } from "@/features/whatsapp/embedded-signup/types"

/**
 * Conexão pendente do Cadastro incorporado (`whatsapp_embedded_signup_sessions`, ZC-81): o code da Meta já foi trocado
 * pelo token, mas o número tem verificação em duas etapas definida fora do Zaturno e a tela precisa pedir o PIN. Guarda
 * o token cifrado, presa à empresa e ao usuário, e some sozinha pelo índice TTL de `expiraEm` (30 min) ou ao concluir/
 * desistir. Nunca aparece como número da empresa.
 */

export const EMBEDDED_SIGNUP_SESSION_TTL_MS = 30 * 60 * 1000

export interface IWhatsAppEmbeddedSignupSession {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: Types.ObjectId
    wabaId: string
    phoneNumberId: string
    evento: EmbeddedSignupFinishEvent
    rotulo: string | null
    appId: string
    accessToken: EncryptedSecret
    tentativas: number
    expiraEm: Date
    createdAt: Date
    updatedAt: Date
}

const sessionSchema = new Schema<IWhatsAppEmbeddedSignupSession>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        wabaId: { type: String, required: true, trim: true },
        phoneNumberId: { type: String, required: true, trim: true },
        evento: { type: String, enum: EMBEDDED_SIGNUP_FINISH_EVENTS, required: true },
        rotulo: { type: String, default: null, trim: true },
        appId: { type: String, required: true, trim: true },
        accessToken: { type: Schema.Types.Mixed, required: true },
        tentativas: { type: Number, default: 0 },
        expiraEm: { type: Date, required: true },
    },
    { collection: "whatsapp_embedded_signup_sessions", timestamps: true, minimize: false },
)

sessionSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const WhatsAppEmbeddedSignupSession: Model<IWhatsAppEmbeddedSignupSession> =
    (mongoose.models.WhatsAppEmbeddedSignupSession as Model<IWhatsAppEmbeddedSignupSession>) ||
    mongoose.model<IWhatsAppEmbeddedSignupSession>("WhatsAppEmbeddedSignupSession", sessionSchema)
