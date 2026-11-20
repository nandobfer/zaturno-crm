import { LearningCategory } from "@/lib/db/models/LearningCategory"
import { logger } from "@/lib/logger"
import { normalizeText } from "@/lib/text/search"
import { CATEGORY_SEED } from "@/features/learning/constants"
import type { Migration } from "./index"

/**
 * Categorias iniciais do Aprender (v0.95): Visão geral, Vendas, Marketing, Gestão e Cadastros.
 * Idempotente: cada categoria só é criada se o nome (sem diferenciar maiúsculas) ainda não existir, então rodar de
 * novo não duplica nem desfaz renomeações ou desativações feitas no painel.
 */
export async function seedLearningCategories(): Promise<number> {
    let created = 0
    for (const nome of CATEGORY_SEED) {
        const nomeNormalizado = normalizeText(nome)
        const result = await LearningCategory.updateOne({ nomeNormalizado }, { $setOnInsert: { nome, nomeNormalizado, ativa: true } }, { upsert: true })
        if (result.upsertedCount) created += 1
    }
    return created
}

export const learningCategoriesSeedMigration: Migration = {
    name: "learning-categories-seed",
    async run() {
        const created = await seedLearningCategories()
        if (created) logger.info({ created }, "[migration] Categorias do Aprender criadas")
    },
}
