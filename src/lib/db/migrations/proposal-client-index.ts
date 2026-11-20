import { Proposal } from "@/lib/db/models/Proposal"
import type { Migration } from "./index"

/**
 * Índice de `proposals` por cliente (histórico na página do cliente). Criado explicitamente: o
 * autoIndex do Mongoose não roda para modelos compilados antes da conexão. Idempotente.
 */
export const proposalClientIndexMigration: Migration = {
    name: "proposal-client-index",
    run: async () => {
        await Proposal.createIndexes()
    },
}
