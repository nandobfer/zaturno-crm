import { SalesAgentKnowledgeChunk } from "@/lib/db/models/SalesAgentKnowledgeChunk"
import { SalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { SalesAgentKnowledgeSuggestion } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import type { Migration } from "./index"

/**
 * Índices da base de conhecimento do Agente Vendedor (issue #285): nome único por empresa, trechos com o
 * índice de texto em português (a consulta do agente depende dele) e a impressão digital única das
 * sugestões (recusa não volta). Criados explicitamente: o autoIndex do Mongoose não roda para modelos
 * compilados antes da conexão. Idempotente.
 */
export const salesAgentKnowledgeIndexesMigration: Migration = {
    name: "sales-agent-knowledge-indexes",
    run: async () => {
        await Promise.all([SalesAgentKnowledgeDocument.createIndexes(), SalesAgentKnowledgeChunk.createIndexes(), SalesAgentKnowledgeSuggestion.createIndexes()])
    },
}
