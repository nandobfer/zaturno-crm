import mongoose, { Schema, type Model, type Types } from "mongoose"
import { personIdOrNull } from "@/lib/db/person-id"

/**
 * Pílulas da linha do tempo (`conversation_events`), intercaladas com as mensagens por data. As
 * `agente_*` são do Agente Vendedor e só aparecem para a equipe (o cliente nunca as recebe).
 */
export const CONVERSATION_EVENT_TYPES = [
    "assumida",
    "devolvida",
    "etapa",
    "opt_out",
    "botao",
    "falha_envio",
    "consentimento",
    "vinculada",
    "atribuida_auto",
    "bolsao",
    "atribuida",
    "transferida",
    "agente_inicio",
    "agente_passagem",
    "agente_encerrado",
    "agente_resumo",
    "agente_memoria",
    "agente_devolvida",
    "agente_cotacao",
    /** ZC-69: o agente não respondeu por reconhecer remetente automático (uma por mensagem ignorada). */
    "agente_robo",
    /** Quem não é o responsável respondeu: uma vez depois da última mensagem do responsável. */
    "resposta_outro",
] as const
export type ConversationEventType = (typeof CONVERSATION_EVENT_TYPES)[number]

export interface IConversationEvent {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversationId: Types.ObjectId
    tipo: ConversationEventType
    dados: Record<string, unknown>
    userId: Types.ObjectId | null
    em: Date
}

const conversationEventSchema = new Schema<IConversationEvent>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
        tipo: { type: String, enum: CONVERSATION_EVENT_TYPES, required: true },
        dados: { type: Schema.Types.Mixed, default: {} },
        userId: { type: Schema.Types.ObjectId, ref: "User", default: null, set: personIdOrNull },
        em: { type: Date, default: Date.now },
    },
    { collection: "conversation_events" },
)

conversationEventSchema.index({ companyId: 1, conversationId: 1, em: 1 })

export const ConversationEvent: Model<IConversationEvent> =
    (mongoose.models.ConversationEvent as Model<IConversationEvent>) || mongoose.model<IConversationEvent>("ConversationEvent", conversationEventSchema)
