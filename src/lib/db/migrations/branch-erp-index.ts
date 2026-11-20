import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { DataSource } from "@/lib/db/models/DataSource"
import type { Migration } from "./index"

/**
 * Índices das fontes de dados (ADR 0001): filiais, clientes da fonte (`client_externo_codigo`, última compra) e `data_sources`. Criados explicitamente:
 * o autoIndex do Mongoose não roda para modelos compilados antes da conexão. Idempotente.
 */
export const branchErpIndexMigration: Migration = {
    name: "branch-erp-index",
    run: async () => {
        await Branch.createIndexes()
        await Client.createIndexes()
        await DataSource.createIndexes()
    },
}
