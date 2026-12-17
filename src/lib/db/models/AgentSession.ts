import mongoose, { Schema, type Model, type Types } from "mongoose"
import {
    HANDOFF_REASONS,
    INFO_ORIGINS,
    NOT_OFFERED_REASONS,
    PLAY_SITUATIONS,
    PLAYS,
    SEGMENTS,
    SESSION_END_REASONS,
    SESSION_STATUSES,
    type HandoffReason,
    type InfoOrigin,
    type NotOfferedReason,
    type Play,
    type PlaySituation,
    type Segment,
    type SessionEndReason,
    type SessionStatus,
} from "@/features/sales-agent/constants"

export interface AgentQualifiedInfo {
    perguntaId: string | null
    informacao: string
    valor: string
    origem: InfoOrigin
    /** Valor lido de foto só vale depois que o cliente confirma. */
    confirmada: boolean
}

export interface AgentChosenProduct {
    productId: Types.ObjectId
    nome: string
    quantidade: number | null
    /** Veio de uma oferta extra aceita. */
    ofertaExtra: boolean
}

export interface AgentPlayRecord {
    jogada: Play
    situacao: PlaySituation
    motivo: NotOfferedReason | null
    detalhe: string
}

/** Resumo gravado na passagem (ou ao assumir) — também mostrado na nota da conversa. */
export interface AgentHandoffSummary {
    necessidade: string
    objecoes: string[]
    opcoesApresentadas: string[]
    texto: string
}

/** Ferramenta usada pelo agente (busca, interpretação), resumida — volta ao prompt nos próximos turnos. */
export interface AgentToolRecord {
    ferramenta: string
    entrada: string
    resultado: string
    em: string
}

/**
 * Atendimento do Agente Vendedor (`agent_sessions`): um por abertura (nova mensagem depois de um
 * encerramento abre outro, que herda do anterior do mesmo contato a qualificação, os produtos
 * apresentados e as ferramentas usadas — a sessão do contato é persistente). `turno` é o token da
 * resposta em preparo: assumir a conversa ou uma nova mensagem trocam o token e a resposta antiga
 * é descartada.
 */
export interface IAgentSession {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversationId: Types.ObjectId
    contactId: Types.ObjectId
    clientId: Types.ObjectId | null
    leadId: Types.ObjectId | null
    filialId: Types.ObjectId | null
    /** Campanha cuja mensagem o cliente respondeu ao abrir o atendimento (mesma regra do lead da campanha). */
    campanhaId?: Types.ObjectId | null
    status: SessionStatus
    segmento: Segment
    grupo: "jogadas" | "controle"
    perfilIndisponivel: boolean
    qualificacao: AgentQualifiedInfo[]
    considerados: Types.ObjectId[]
    escolhidos: AgentChosenProduct[]
    jogadas: AgentPlayRecord[]
    ofertaExtraFeita: boolean
    contadores: { foraEscopo: number; naoEntendeu: number; semAvanco: number; midiaNaoSuportada: number; mensagensCliente: number; mensagensAgente: number }
    ferramentas: AgentToolRecord[]
    /** Valores em reais consultados pelo agente neste atendimento (os únicos que ele pode citar). */
    precos: number[]
    /** Cotações enviadas pelo agente neste atendimento (chave dos itens). */
    cotacoes: string[]
    motivo: HandoffReason | null
    assunto: string | null
    destino: { tipo: "vendedor" | "bolsao"; userId: Types.ObjectId | null; nome: string | null } | null
    encerramento: SessionEndReason | null
    encerradoPor: Types.ObjectId | null
    /** Cotação montada na passagem ou a última enviada pelo agente. */
    quoteId: Types.ObjectId | null
    resumo: AgentHandoffSummary | null
    turno: { token: string | null; desde: Date | null }
    apresentado: boolean
    iniciadoEm: Date
    ultimaMensagemEm: Date
    encerradoEm: Date | null
    /**
     * ZC-90: mensagem recebida que abriu o atendimento. Única por empresa: dois executores do encaminhamento da mesma
     * mensagem (rotina e reentrega, ou um que perdeu a reserva) não abrem dois atendimentos — o segundo devolve a cota.
     */
    aberturaMensagemId?: Types.ObjectId | null
}

const qualifiedSchema = new Schema<AgentQualifiedInfo>(
    { perguntaId: { type: String, default: null }, informacao: String, valor: String, origem: { type: String, enum: INFO_ORIGINS, default: "texto" }, confirmada: { type: Boolean, default: true } },
    { _id: false },
)
const chosenSchema = new Schema<AgentChosenProduct>({ productId: { type: Schema.Types.ObjectId, ref: "Product" }, nome: String, quantidade: { type: Number, default: null }, ofertaExtra: { type: Boolean, default: false } }, { _id: false })
const playSchema = new Schema<AgentPlayRecord>(
    { jogada: { type: String, enum: PLAYS }, situacao: { type: String, enum: PLAY_SITUATIONS }, motivo: { type: String, enum: [...NOT_OFFERED_REASONS, null], default: null }, detalhe: { type: String, default: "" } },
    { _id: false },
)

const agentSessionSchema = new Schema<IAgentSession>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        campanhaId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null },
        status: { type: String, enum: SESSION_STATUSES, default: "ativo" },
        segmento: { type: String, enum: SEGMENTS, default: "prospect" },
        grupo: { type: String, enum: ["jogadas", "controle"], default: "jogadas" },
        perfilIndisponivel: { type: Boolean, default: false },
        qualificacao: { type: [qualifiedSchema], default: [] },
        considerados: { type: [Schema.Types.ObjectId], default: [] },
        escolhidos: { type: [chosenSchema], default: [] },
        jogadas: { type: [playSchema], default: [] },
        ofertaExtraFeita: { type: Boolean, default: false },
        contadores: {
            foraEscopo: { type: Number, default: 0 },
            naoEntendeu: { type: Number, default: 0 },
            semAvanco: { type: Number, default: 0 },
            midiaNaoSuportada: { type: Number, default: 0 },
            mensagensCliente: { type: Number, default: 0 },
            mensagensAgente: { type: Number, default: 0 },
        },
        ferramentas: { type: [new Schema<AgentToolRecord>({ ferramenta: String, entrada: String, resultado: String, em: String }, { _id: false })], default: [] },
        precos: { type: [Number], default: [] },
        cotacoes: { type: [String], default: [] },
        motivo: { type: String, enum: [...HANDOFF_REASONS, null], default: null },
        assunto: { type: String, default: null },
        destino: { type: Schema.Types.Mixed, default: null },
        encerramento: { type: String, enum: [...SESSION_END_REASONS, null], default: null },
        encerradoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
        quoteId: { type: Schema.Types.ObjectId, ref: "Quote", default: null },
        resumo: { type: Schema.Types.Mixed, default: null },
        turno: { token: { type: String, default: null }, desde: { type: Date, default: null } },
        apresentado: { type: Boolean, default: false },
        iniciadoEm: { type: Date, default: Date.now },
        ultimaMensagemEm: { type: Date, default: Date.now },
        encerradoEm: { type: Date, default: null },
        aberturaMensagemId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    },
    { collection: "agent_sessions", minimize: false },
)

agentSessionSchema.index({ companyId: 1, conversationId: 1, status: 1 })
agentSessionSchema.index({ companyId: 1, iniciadoEm: -1, filialId: 1 })
agentSessionSchema.index({ companyId: 1, campanhaId: 1, iniciadoEm: -1 })
agentSessionSchema.index({ companyId: 1, quoteId: 1 })
agentSessionSchema.index({ companyId: 1, leadId: 1, iniciadoEm: -1 })
// Criado e conferido pela migração `agent-session-opening-index` (o autoIndex não é garantido).
agentSessionSchema.index({ companyId: 1, aberturaMensagemId: 1 }, { name: "agent_session_opening_message_unique", unique: true, partialFilterExpression: { aberturaMensagemId: { $type: "objectId" } } })

export const AgentSession: Model<IAgentSession> = (mongoose.models.AgentSession as Model<IAgentSession>) || mongoose.model<IAgentSession>("AgentSession", agentSessionSchema)
