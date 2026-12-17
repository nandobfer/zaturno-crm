import mongoose, { Schema, type Model, type Types } from "mongoose"
import { BOLSAO_MOTIVOS, type BolsaoMotivo } from "@/features/conversations/utils/bolsao"

/**
 * Conversa (`conversations`): UMA por contato por número de WhatsApp da empresa (ZC-37). As respostas saem
 * sempre pelo número da conversa (`whatsappNumberId`; `null` = conversa de empresa que ainda não tinha
 * número). Janela de 24 h a partir da última interação do cliente (mensagem ou clique em botão);
 * `janelaExpiraEm = null` = nunca abriu.
 */
export interface IConversation {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    contactId: Types.ObjectId
    whatsappNumberId: Types.ObjectId | null
    clientId: Types.ObjectId | null
    filialId: Types.ObjectId | null
    responsavelId: Types.ObjectId | null
    assumidaEm: Date | null
    /**
     * Bolsão: sem responsável e enviada ao Bolsão pela regra da carteira. Limpo ao
     * assumir/atribuir; a conversa já atribuída não volta sozinha quando o cliente fica inativo.
     */
    bolsaoDesde?: Date | null
    bolsaoMotivo?: BolsaoMotivo | null
    /**
     * Reserva da conversa da campanha (issue #245): a conversa atribuída pelo envio fica com a vendedora
     * (`userId`) até ela mesma responder. `ate` nasce nulo e é contado da primeira resposta do cliente
     * (`horas` da campanha); vencido sem resposta dela, a conversa vai ao Bolsão. Limpa quando ela responde,
     * quando vence ou quando a conversa já está com outra pessoa.
     */
    reservaCampanha?: { userId: Types.ObjectId; campanhaId: Types.ObjectId; horas: number; ate: Date | null } | null
    /**
     * Agente Vendedor (issue #30): `atendendo` enquanto o agente atende (a conversa fica sem
     * responsável e fora do Bolsão); `passada` depois que ele passou a conversa (até alguém assumir).
     * `atendendo` sem `sessionId` = devolvida ao agente, esperando a mensagem do cliente. `campanhaId` (ZC-90): a espera foi
     * criada pelo envio de uma campanha com alocação "Agente Atendente" (nula na devolução manual).
     */
    agente?: { status: "atendendo" | "passada"; sessionId: Types.ObjectId | null; motivo: string | null; desde: Date; campanhaId?: Types.ObjectId | null } | null
    /** WhatsApp Web (ZC-47, R4 "Pausar por um tempo"): o agente não responde nesta conversa até esta data. */
    agentePausadoAte?: Date | null
    ultimaInteracaoClienteEm: Date | null
    janelaExpiraEm: Date | null
    ultimaMensagemEm: Date | null
    /**
     * ZC-90: chegada no CRM da última mensagem do cliente (relógio do servidor, em milissegundos — `ultimaMensagemEm` da
     * entrada vem da Meta em segundos inteiros). Ordena a entrada contra as saídas do sistema na retomada.
     */
    ultimaEntradaEm?: Date | null
    ultimaMensagemPrevia: string
    /** Tipo da última mensagem (ícone da prévia na lista). */
    ultimaMensagemTipo?: string | null
    vez: "cliente" | "nos" | null
    primeiraRespostaPendenteDesde: Date | null
    naoLidas: Array<{ userId: Types.ObjectId | null; total: number }>
    ultimoOutboundEm: Date | null
    /**
     * Reset do atendimento com as memórias do contato apagadas (ZC-42): o próximo atendimento do Agente Vendedor
     * nesta conversa só herda (`carryOverFrom`) sessões do contato iniciadas a partir desta data.
     */
    herancaDesde?: Date | null
    createdAt?: Date
    updatedAt?: Date
}

const conversationSchema = new Schema<IConversation>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
        whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        assumidaEm: { type: Date, default: null },
        bolsaoDesde: { type: Date, default: null },
        bolsaoMotivo: { type: String, enum: [...BOLSAO_MOTIVOS, null], default: null },
        reservaCampanha: {
            type: new Schema(
                { userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, campanhaId: { type: Schema.Types.ObjectId, ref: "Campaign", required: true }, horas: { type: Number, required: true }, ate: { type: Date, default: null } },
                { _id: false },
            ),
            default: null,
        },
        agente: {
            type: new Schema(
                { status: { type: String, enum: ["atendendo", "passada"], required: true }, sessionId: { type: Schema.Types.ObjectId, ref: "AgentSession", default: null }, motivo: { type: String, default: null }, desde: { type: Date, default: Date.now }, campanhaId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null } },
                { _id: false },
            ),
            default: null,
        },
        agentePausadoAte: { type: Date, default: null },
        ultimaInteracaoClienteEm: { type: Date, default: null },
        janelaExpiraEm: { type: Date, default: null },
        ultimaMensagemEm: { type: Date, default: null },
        ultimaEntradaEm: { type: Date, default: null },
        ultimaMensagemPrevia: { type: String, default: "" },
        ultimaMensagemTipo: { type: String, default: null },
        vez: { type: String, enum: ["cliente", "nos", null], default: null },
        primeiraRespostaPendenteDesde: { type: Date, default: null },
        naoLidas: {
            type: [new Schema({ userId: { type: Schema.Types.ObjectId, default: null }, total: { type: Number, default: 0 } }, { _id: false })],
            default: [],
        },
        ultimoOutboundEm: { type: Date, default: null },
        herancaDesde: { type: Date, default: null },
        createdAt: { type: Date, default: Date.now, immutable: true },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "conversations" },
)

conversationSchema.index({ companyId: 1, contactId: 1, whatsappNumberId: 1 }, { unique: true })
conversationSchema.index({ companyId: 1, whatsappNumberId: 1, ultimaMensagemEm: -1 })
conversationSchema.index({ companyId: 1, filialId: 1, responsavelId: 1, ultimaMensagemEm: -1 })
conversationSchema.index({ companyId: 1, janelaExpiraEm: 1 })
conversationSchema.index({ companyId: 1, clientId: 1 })
conversationSchema.index({ companyId: 1, bolsaoDesde: 1, filialId: 1 })
conversationSchema.index({ companyId: 1, "agente.status": 1 })
// Reserva da conversa da campanha (issue #245): rotina de vencimento.
conversationSchema.index({ companyId: 1, "reservaCampanha.ate": 1 }, { partialFilterExpression: { "reservaCampanha.ate": { $type: "date" } } })

export const Conversation: Model<IConversation> =
    (mongoose.models.Conversation as Model<IConversation>) || mongoose.model<IConversation>("Conversation", conversationSchema)
