import { Company } from "@/lib/db/models/Company"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * O "Custo estimado por mensagem" saiu do cadastro da empresa: o custo das campanhas é o REAL da
 * Meta (`get_whatsapp_cost_report`), sem tabela de preços digitada. Apaga o valor gravado.
 * Idempotente: sem empresas com o campo, nada muda.
 */
export async function removeCompanyMessageCost(): Promise<number> {
    const result = await Company.collection.updateMany({ parametros: { $exists: true } }, { $unset: { parametros: "" } })
    if (result.modifiedCount) logger.info({ updated: result.modifiedCount }, "[migration] Custo estimado por mensagem removido das empresas")
    return result.modifiedCount
}

export const removeCompanyMessageCostMigration: Migration = {
    name: "remove-company-message-cost",
    async run() {
        try {
            await removeCompanyMessageCost()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao remover o custo estimado por mensagem das empresas")
        }
    },
}
