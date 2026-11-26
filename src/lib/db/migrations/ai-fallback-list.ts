import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

type Settings = Record<string, unknown>

const isRecord = (value: unknown): value is Settings => Boolean(value) && typeof value === "object" && !Array.isArray(value)

/** Um nível (uso ou `jev`): o antigo `fallback` vira `fallbacks` (`{...}` → `[{...}]`; `null`/ausente → `[]`). */
function convertLevel(level: Settings): { next: Settings; changed: boolean } {
    if (Array.isArray(level.fallbacks) && !("fallback" in level)) return { next: level, changed: false }
    const { fallback, ...rest } = level
    const fallbacks = Array.isArray(level.fallbacks) ? level.fallbacks : isRecord(fallback) ? [fallback] : []
    return { next: { ...rest, fallbacks }, changed: true }
}

/** Configuração de um uso já na lista de fallbacks (também a das Decisões com o JEV). Puro, para teste. */
export function toFallbackListSettings(settings: Settings): { next: Settings; changed: boolean } {
    const top = convertLevel(settings)
    if (!isRecord(settings.jev)) return top
    const jev = convertLevel(settings.jev)
    return { next: { ...top.next, jev: jev.next }, changed: top.changed || jev.changed }
}

/**
 * Fallback único → lista de fallbacks (ZC-44, #92): cada uso salvo com um provedor de reserva passa a
 * ter uma lista de um item; sem reserva, lista vazia. Nada se perde. Idempotente; só operações
 * diretas no modelo (a leitura também converte, então a migração só limpa o formato antigo do banco).
 */
export async function migrateAiFallbackLists(): Promise<string[]> {
    const docs = (await AiFeatureSettings.find({}).select("feature settings").lean()) as Array<{ feature: string; settings?: Settings | null }>
    const changed: string[] = []
    for (const doc of docs) {
        if (!isRecord(doc.settings)) continue
        const { next, changed: needs } = toFallbackListSettings(doc.settings)
        if (!needs) continue
        await AiFeatureSettings.updateOne({ feature: doc.feature }, { $set: { settings: next } })
        changed.push(doc.feature)
    }
    if (changed.length) logger.info({ features: changed }, "[migration] Fallback dos usos de IA convertido em lista")
    return changed
}

export const aiFallbackListMigration: Migration = {
    name: "ai-fallback-list",
    async run() {
        await migrateAiFallbackLists()
    },
}
