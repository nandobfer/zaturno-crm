import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { READ_RECEIPT_MODES, type ReadReceiptMode } from "@/features/whatsapp/numbers/constants"
import { DEFAULT_PHONE_REPLY_MINUTES, DEFAULT_PHONE_REPLY_MODE, PHONE_REPLY_MODES, type PhoneReplyMode } from "@/features/whatsapp/evolution/constants"

/**
 * Instâncias de WhatsApp Web da empresa (`whatsapp_web_instances`, ZC-47), conectadas pela Evolution API. O `_id` é
 * usado como `whatsappNumberId` em conversas, mensagens e configurações de envio, ao lado dos números da Meta
 * (`whatsapp_numbers`): um `ObjectId` não se repete entre coleções. Excluir é lógico (`removidaEm`): as conversas
 * antigas continuam sabendo que eram do WhatsApp Web. O segredo do webhook fica cifrado e nunca sai do servidor.
 */

export interface IWhatsAppWebQr {
    mode: "qr" | "pairing"
    base64: string | null
    code: string | null
    pairingCode: string | null
    count: number
    generatedAt: Date
}

export interface IWhatsAppWebLastEvent {
    at: Date
    event: string
    ok: boolean
    message: string | null
}

export interface IWhatsAppWebInstance {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    rotulo: string
    /** Nome da instância no servidor da Evolution (`zt_{_id}`), único no servidor. */
    evolutionName: string
    ativo: boolean
    removidaEm: Date | null
    webhookSecret: EncryptedSecret | null
    webhookRegisteredAt: Date | null
    webhookError: string | null
    /** `open` | `connecting` | `close` | `refused` (Evolution). */
    state: string
    ownerJid: string | null
    /** Número conectado (só dígitos). */
    numero: string | null
    profileName: string | null
    profilePictureUrl: string | null
    profileFetchedAt: Date | null
    qr: IWhatsAppWebQr | null
    qrLimitReached: boolean
    /** Celular já conectado em outra instância ou cadastrado na Meta: a conexão foi desfeita. */
    conflito: { motivo: string; em: Date } | null
    lastEvent: IWhatsAppWebLastEvent | null
    confirmacaoLeitura: ReadReceiptMode
    digitando: boolean
    /** R4: o que acontece quando alguém responde pelo celular. */
    respostaCelular: { modo: PhoneReplyMode; minutos: number }
    /** Mensagens recebidas ao vivo criam e avançam leads (decisão do dono: configurável, padrão ligado). */
    criaLeads: boolean
    createdBy: Types.ObjectId | null
    updatedBy: Types.ObjectId | null
    createdAt: Date
    updatedAt: Date
}

const whatsAppWebInstanceSchema = new Schema<IWhatsAppWebInstance>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        rotulo: { type: String, required: true, trim: true },
        evolutionName: { type: String, required: true, trim: true },
        ativo: { type: Boolean, default: true },
        removidaEm: { type: Date, default: null },
        webhookSecret: { type: Schema.Types.Mixed, default: null },
        webhookRegisteredAt: { type: Date, default: null },
        webhookError: { type: String, default: null },
        state: { type: String, default: "close" },
        ownerJid: { type: String, default: null },
        numero: { type: String, default: null },
        profileName: { type: String, default: null },
        profilePictureUrl: { type: String, default: null },
        profileFetchedAt: { type: Date, default: null },
        qr: { type: Schema.Types.Mixed, default: null },
        qrLimitReached: { type: Boolean, default: false },
        conflito: { type: Schema.Types.Mixed, default: null },
        lastEvent: { type: Schema.Types.Mixed, default: null },
        confirmacaoLeitura: { type: String, enum: READ_RECEIPT_MODES, default: "nao_enviar" },
        digitando: { type: Boolean, default: false },
        respostaCelular: {
            modo: { type: String, enum: PHONE_REPLY_MODES, default: DEFAULT_PHONE_REPLY_MODE },
            minutos: { type: Number, default: DEFAULT_PHONE_REPLY_MINUTES },
        },
        criaLeads: { type: Boolean, default: true },
        createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
        updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    { collection: "whatsapp_web_instances", timestamps: true, minimize: false },
)

whatsAppWebInstanceSchema.index({ companyId: 1, ativo: 1 })
whatsAppWebInstanceSchema.index({ companyId: 1, numero: 1 })
whatsAppWebInstanceSchema.index({ evolutionName: 1 }, { unique: true })

export const WhatsAppWebInstance: Model<IWhatsAppWebInstance> =
    (mongoose.models.WhatsAppWebInstance as Model<IWhatsAppWebInstance>) ||
    mongoose.model<IWhatsAppWebInstance>("WhatsAppWebInstance", whatsAppWebInstanceSchema)

/** Ids de mensagens já recebidas pelo webhook (`{instanceId}:{msgId}`), por 7 dias: evento repetido é descartado. */
interface IWhatsAppWebSeenEvent {
    _id: string
    receivedAt: Date
}
const seenEventSchema = new Schema<IWhatsAppWebSeenEvent>({ _id: { type: String, required: true }, receivedAt: { type: Date, required: true } }, { collection: "whatsapp_web_seen_events", versionKey: false })
seenEventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600, name: "received_ttl" })
export const WhatsAppWebSeenEvent: Model<IWhatsAppWebSeenEvent> =
    (mongoose.models.WhatsAppWebSeenEvent as Model<IWhatsAppWebSeenEvent>) || mongoose.model<IWhatsAppWebSeenEvent>("WhatsAppWebSeenEvent", seenEventSchema)

/**
 * Tarefa de "Sincronizar histórico" de uma instância (uma ativa por instância): lida por fatias, com trava temporária
 * (`leaseUntil`) e cursor; retomada pelo tick do agendador quando a fatia anterior parou no meio.
 */
export interface IWhatsAppWebHistorySync {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    instanceId: Types.ObjectId
    status: "pendente" | "executando" | "concluida" | "falhou"
    /** Conversas individuais a importar (JIDs), lidas no início. */
    chats: string[]
    cursor: { chat: number; page: number }
    conversas: number
    mensagens: number
    leaseUntil: Date | null
    erro: string | null
    startedBy: Types.ObjectId | null
    finishedAt: Date | null
    createdAt: Date
    updatedAt: Date
}
const historySyncSchema = new Schema<IWhatsAppWebHistorySync>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        instanceId: { type: Schema.Types.ObjectId, required: true },
        status: { type: String, enum: ["pendente", "executando", "concluida", "falhou"], default: "pendente" },
        chats: { type: [String], default: [] },
        cursor: { chat: { type: Number, default: 0 }, page: { type: Number, default: 1 } },
        conversas: { type: Number, default: 0 },
        mensagens: { type: Number, default: 0 },
        leaseUntil: { type: Date, default: null },
        erro: { type: String, default: null },
        startedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
        finishedAt: { type: Date, default: null },
    },
    { collection: "whatsapp_web_history_syncs", timestamps: true, minimize: false },
)
historySyncSchema.index({ companyId: 1, instanceId: 1, createdAt: -1 })
historySyncSchema.index({ status: 1, leaseUntil: 1 })
/** Uma sincronização ativa por instância, garantida pelo banco (cliques simultâneos, duas abas, MCP + tela). */
export const HISTORY_SYNC_ACTIVE_STATUSES = ["pendente", "executando"] as const
historySyncSchema.index(
    { companyId: 1, instanceId: 1 },
    { unique: true, name: "one_active_per_instance", partialFilterExpression: { status: { $in: [...HISTORY_SYNC_ACTIVE_STATUSES] } } },
)
export const WhatsAppWebHistorySync: Model<IWhatsAppWebHistorySync> =
    (mongoose.models.WhatsAppWebHistorySync as Model<IWhatsAppWebHistorySync>) ||
    mongoose.model<IWhatsAppWebHistorySync>("WhatsAppWebHistorySync", historySyncSchema)
