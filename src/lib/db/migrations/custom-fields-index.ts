import { CustomField } from "@/lib/db/models/CustomField"
import type { Migration } from "./index"

/**
 * Índices de `custom_fields` (ADR 0002): chave única por empresa e entidade, e a ordem. Criados
 * explicitamente: o autoIndex do Mongoose não roda para modelos compilados antes da conexão. Idempotente.
 */
export const customFieldsIndexMigration: Migration = {
    name: "custom-fields-index",
    run: async () => {
        await CustomField.createIndexes()
    },
}
