import { Quote } from "@/lib/db/models/Quote"
import type { Migration } from "./index"

/**
 * Índice de `quotes` por situação e cliente (cotações não fechadas, GO-DEV-968: abertas da empresa e aceitas de
 * cada cliente). Criado explicitamente: o autoIndex do Mongoose não roda para modelos compilados antes da
 * conexão. Idempotente.
 */
export const unclosedQuotesIndexMigration: Migration = {
    name: "unclosed-quotes-index",
    run: async () => {
        await Quote.createIndexes()
    },
}
