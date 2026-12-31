import type { Model } from "mongoose"
import { MarketingActivationAudit } from "@/lib/db/models/MarketingActivationAudit"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import type { Migration } from "./index"
import { ensureIndexes, specsOf, type IndexSpec } from "./marketing-origin"

/**
 * Índices da Meta Ads (ZC-99), criados e aguardados no boot. Os processamentos da ZC-100 não mudam: sem `canal`, continuam
 * sendo da Meta Ads — WhatsApp. Idempotente; aceita índice equivalente com outro nome.
 */
export function metaWebIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingMetaWebConnection, MarketingActivationAudit, MarketingWebConversionEvidence, MarketingSubmission] as unknown as Model<never>[]
    return models.map((model) => ({ model, specs: specsOf(model) }))
}

export const marketingMetaWebMigration: Migration = {
    name: "marketing-meta-web",
    run: () => ensureIndexes(metaWebIndexPlan()),
}
