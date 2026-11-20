import type { Types } from "mongoose"
import { Proposal } from "@/lib/db/models/Proposal"
import { ProposalTemplate } from "@/lib/db/models/ProposalTemplate"
import { logger } from "@/lib/logger"
import { ensureDefaultCategory } from "@/features/proposals/services/proposal-category-service"
import type { Migration } from "./index"

/**
 * Categorias de modelos e resultado das propostas (v0.44), idempotente:
 *
 * - toda empresa com modelos sem categoria ganha a categoria padrão "Propostas" (se não tiver
 *   nenhuma) e os modelos sem categoria vão para a primeira categoria (RN-036);
 * - resultados antigos `aceita`/`recusada` passam a `aprovada`/`reprovada` (RN-022).
 */

export async function assignTemplateCategories(): Promise<number> {
    const companies = (await ProposalTemplate.distinct("companyId", { categoryId: null })) as unknown[]
    let updated = 0
    for (const companyId of companies) {
        const [first] = await ensureDefaultCategory(String(companyId))
        if (!first) continue
        const result = await ProposalTemplate.collection.updateMany({ companyId: companyId as Types.ObjectId, categoryId: null }, { $set: { categoryId: first._id } })
        updated += result.modifiedCount ?? 0
    }
    return updated
}

export async function renameLegacyResults(): Promise<number> {
    // Pela coleção: os valores antigos não fazem parte do tipo do modelo.
    const approved = await Proposal.collection.updateMany({ "resposta.situacao": "aceita" }, { $set: { "resposta.situacao": "aprovada" } })
    const rejected = await Proposal.collection.updateMany({ "resposta.situacao": "recusada" }, { $set: { "resposta.situacao": "reprovada" } })
    return (approved.modifiedCount ?? 0) + (rejected.modifiedCount ?? 0)
}

export const proposalCategoriesMigration: Migration = {
    name: "proposal-categories",
    async run() {
        try {
            const modelos = await assignTemplateCategories()
            const resultados = await renameLegacyResults()
            if (modelos || resultados) logger.info({ modelos, resultados }, "[migration] Categorias dos modelos e resultados das propostas ajustados")
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao ajustar as categorias dos modelos")
        }
    },
}
