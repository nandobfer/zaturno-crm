import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Tentativas de envio pelo WhatsApp (`whatsapp_send_attempts`): idempotência de `sendOutbound` e
 * rastreio de cada tentativa (cópia da EVO-06 do orquestrador antigo).
 *
 * Índice único `(companyId, idempotencyKey)`: a mesma chave nunca chega duas vezes ao destinatário.
 * `completed` guarda o resultado (reenvio com a mesma chave devolve o mesmo resultado); falha
 * repetível NÃO fica guardada (libera a chave); `in_progress` com lease vencido pode ser retomado.
 * TTL em `purgeAt` (7 dias). `to`/`wabaId`/`template` alimentam a cota de 24 h das campanhas.
 */

export const SEND_ATTEMPT_STATES = ["in_progress", "completed"] as const
export type SendAttemptState = (typeof SEND_ATTEMPT_STATES)[number]

export interface ISendAttemptResult {
    status: "sent" | "failed"
    providerMessageId?: string | null
    errorCode?: string
    errorMessage?: string
    retryable?: boolean
    metaCode?: number | null
    /**
     * ZC-90: horários do envio aceito, guardados com o resultado (a mesma chave devolve os originais): saída da requisição
     * de envio ao canal (Meta: o `POST /messages`, depois da preparação da mídia e da URL) e logo depois do aceite, antes
     * das gravações seguintes.
     */
    chamadaEm?: Date | null
    aceitoEm?: Date | null
}

export interface IWhatsAppSendAttempt {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    idempotencyKey: string
    messageId: string
    correlationId: string | null
    requestHash: string
    state: SendAttemptState
    leaseUntil: Date | null
    to: string
    phoneNumberId: string | null
    wabaId: string | null
    payloadType: string
    template: boolean
    result: ISendAttemptResult | null
    tentativas: number
    createdAt: Date
    updatedAt: Date
    purgeAt: Date
}

const sendAttemptSchema = new Schema<IWhatsAppSendAttempt>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        idempotencyKey: { type: String, required: true },
        messageId: { type: String, required: true },
        correlationId: { type: String, default: null },
        requestHash: { type: String, required: true },
        state: { type: String, enum: SEND_ATTEMPT_STATES, required: true },
        leaseUntil: { type: Date, default: null },
        to: { type: String, required: true },
        phoneNumberId: { type: String, default: null },
        wabaId: { type: String, default: null },
        payloadType: { type: String, required: true },
        template: { type: Boolean, default: false },
        result: { type: Schema.Types.Mixed, default: null },
        tentativas: { type: Number, default: 1 },
        purgeAt: { type: Date, required: true },
    },
    { collection: "whatsapp_send_attempts", timestamps: true },
)

sendAttemptSchema.index({ companyId: 1, idempotencyKey: 1 }, { unique: true })
sendAttemptSchema.index({ companyId: 1, phoneNumberId: 1, "result.providerMessageId": 1 }, { partialFilterExpression: { "result.providerMessageId": { $type: "string" } } })
sendAttemptSchema.index({ wabaId: 1, template: 1, createdAt: -1 })
sendAttemptSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 })

export const WhatsAppSendAttempt: Model<IWhatsAppSendAttempt> =
    (mongoose.models.WhatsAppSendAttempt as Model<IWhatsAppSendAttempt>) || mongoose.model<IWhatsAppSendAttempt>("WhatsAppSendAttempt", sendAttemptSchema)
