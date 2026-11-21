import { Company } from "@/lib/db/models/Company"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * "Empresa de entrada" e "Filial de entrada" saíram do cadastro (#12): o contato não identificado nasce sem filial
 * em toda empresa que cadastrou o número. Apaga os campos gravados e o índice `entrada_1`. Idempotente: sem os
 * campos nem o índice, nada muda.
 */
export async function removeCompanyEntry(): Promise<number> {
    const result = await Company.collection.updateMany(
        { $or: [{ entrada: { $exists: true } }, { filialEntradaId: { $exists: true } }] },
        { $unset: { entrada: "", filialEntradaId: "" } },
    )
    if (result.modifiedCount) logger.info({ updated: result.modifiedCount }, "[migration] Empresa e filial de entrada removidas das empresas")
    if (await Company.collection.indexExists("entrada_1")) await Company.collection.dropIndex("entrada_1")
    return result.modifiedCount
}

export const removeCompanyEntryMigration: Migration = {
    name: "remove-company-entry",
    async run() {
        try {
            await removeCompanyEntry()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao remover a empresa e a filial de entrada das empresas")
        }
    },
}
