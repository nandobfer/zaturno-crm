import { AgentSession } from "@/lib/db/models/AgentSession"
import type { Migration } from "./index"

/**
 * Índice único da mensagem que abriu o atendimento do Agente Atendente (ZC-90, `aberturaMensagemId`): é ele que impede
 * dois executores do encaminhamento da mesma mensagem (rotina e reentrega, ou um que perdeu a reserva) de abrirem dois
 * atendimentos. Criado explicitamente — o autoIndex do Mongoose não roda para modelos compilados antes da conexão
 * (`bufferCommands: false`) — e conferido no banco: sem ele, a migração falha, o `dbConnect()` falha e nenhuma mensagem
 * recebida é encaminhada. Um índice equivalente já presente (mesma chave, único e com o mesmo filtro parcial, com
 * qualquer nome — ex.: o nome automático `companyId_1_aberturaMensagemId_1`) é aceito sem recriar. Idempotente.
 */
export const AGENT_SESSION_OPENING_INDEX = "companyId_1_aberturaMensagemId_1"
const KEY = { companyId: 1, aberturaMensagemId: 1 } as const
const PARTIAL = { aberturaMensagemId: { $type: "objectId" } } as const

interface IndexInfo {
    name?: string
    key?: Record<string, unknown>
    unique?: boolean
    partialFilterExpression?: Record<string, unknown>
}

/** Mesma chave (na mesma ordem), único e com o mesmo filtro parcial. */
export function isOpeningIndex(index: IndexInfo): boolean {
    return (
        JSON.stringify(Object.entries(index.key ?? {})) === JSON.stringify(Object.entries(KEY)) &&
        index.unique === true &&
        JSON.stringify(index.partialFilterExpression ?? null) === JSON.stringify(PARTIAL)
    )
}

/** Código do Mongo para coleção inexistente (banco novo, sem `agent_sessions` ainda). */
const NAMESPACE_NOT_FOUND = 26

/** Índices da coleção; coleção inexistente = nenhum (o `createIndex` cria a coleção junto). */
const listIndexes = async (): Promise<IndexInfo[]> => {
    try {
        return (await AgentSession.collection.listIndexes().toArray()) as IndexInfo[]
    } catch (error) {
        if ((error as { code?: number }).code === NAMESPACE_NOT_FOUND) return []
        throw error
    }
}

export const agentSessionOpeningIndexMigration: Migration = {
    name: "agent-session-opening-index",
    run: async () => {
        if ((await listIndexes()).some(isOpeningIndex)) return
        await AgentSession.collection.createIndex(KEY, { name: AGENT_SESSION_OPENING_INDEX, unique: true, partialFilterExpression: PARTIAL })
        if (!(await listIndexes()).some(isOpeningIndex)) throw new Error(`Índice único ${AGENT_SESSION_OPENING_INDEX} ausente em agent_sessions`)
    },
}
