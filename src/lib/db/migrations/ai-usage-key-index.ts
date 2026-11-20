import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import type { Migration } from "./index"

/**
 * Índice do filtro por chave de API na aba Consumo (`provider + apiKeyId + createdAt`). Criado
 * explicitamente: o autoIndex do Mongoose não roda para modelos compilados antes da conexão. Idempotente.
 */
export const aiUsageKeyIndexMigration: Migration = {
    name: "ai-usage-key-index",
    run: async () => {
        await AiUsageLog.createIndexes()
    },
}
