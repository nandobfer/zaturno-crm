import { AgentSession } from "@/lib/db/models/AgentSession"
import type { Migration } from "./index"

/**
 * Índice único da mensagem que abriu o atendimento do Agente Atendente (ZC-90, `aberturaMensagemId`): é ele que impede
 * dois executores do encaminhamento da mesma mensagem (rotina e reentrega, ou um que perdeu a reserva) de abrirem dois
 * atendimentos. Criado explicitamente — o autoIndex do Mongoose não roda para modelos compilados antes da conexão
 * (`bufferCommands: false`) — e conferido no banco: sem ele, a migração falha, o `dbConnect()` falha e nenhuma mensagem
 * recebida é encaminhada. Idempotente.
 */
export const AGENT_SESSION_OPENING_INDEX = "agent_session_opening_message_unique"

export const agentSessionOpeningIndexMigration: Migration = {
    name: "agent-session-opening-index",
    run: async () => {
        await AgentSession.collection.createIndex(
            { companyId: 1, aberturaMensagemId: 1 },
            { name: AGENT_SESSION_OPENING_INDEX, unique: true, partialFilterExpression: { aberturaMensagemId: { $type: "objectId" } } },
        )
        const indexes = (await AgentSession.collection.listIndexes().toArray()) as Array<{ name?: string; unique?: boolean }>
        if (!indexes.some((index) => index.name === AGENT_SESSION_OPENING_INDEX && index.unique === true)) {
            throw new Error(`Índice único ${AGENT_SESSION_OPENING_INDEX} ausente em agent_sessions`)
        }
    },
}
