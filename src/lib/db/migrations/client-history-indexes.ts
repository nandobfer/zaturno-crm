import { Quote } from "@/lib/db/models/Quote"
import { SalesSettings } from "@/lib/db/models/SalesSettings"
import { UserPreference } from "@/lib/db/models/UserPreference"
import type { Migration } from "./index"

/**
 * Índices do histórico do cliente (issue #123): `quotes` por cliente, `sales_settings` (uma por
 * empresa) e `user_preferences` (uma por usuário e empresa). Criados explicitamente: o autoIndex do
 * Mongoose não roda para modelos compilados antes da conexão. Idempotente.
 */
export const clientHistoryIndexesMigration: Migration = {
    name: "client-history-indexes",
    run: async () => {
        await Promise.all([Quote.createIndexes(), SalesSettings.createIndexes(), UserPreference.createIndexes()])
    },
}
