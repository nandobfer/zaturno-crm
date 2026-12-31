import type { Model } from "mongoose"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import type { Migration } from "./index"
import { ensureIndexes, specsOf, type IndexSpec } from "./marketing-origin"

/** Índices dos formulários da Meta (ZC-96), criados e aguardados no boot: a unicidade é o que impede a reentrega de duplicar. Idempotente. */
export function leadAdsIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingMetaPage, MarketingMetaForm, MarketingMetaReceipt] as unknown as Model<never>[]
    return models.map((model) => ({ model, specs: specsOf(model) }))
}

export const marketingMetaLeadAdsMigration: Migration = {
    name: "marketing-meta-lead-ads",
    run: () => ensureIndexes(leadAdsIndexPlan()),
}
