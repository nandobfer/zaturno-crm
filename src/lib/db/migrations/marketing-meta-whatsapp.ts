import type { Model } from "mongoose"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingMetaDeparture } from "@/lib/db/models/MarketingMetaDeparture"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import type { Migration } from "./index"
import { ensureIndexes, specsOf, type IndexSpec } from "./marketing-origin"

/**
 * Índices da Meta Ads — WhatsApp (ZC-100), criados e aguardados no boot: a unicidade do envio lógico é o que impede
 * mandar o mesmo resultado duas vezes à Meta. Idempotente; aceita índice equivalente com outro nome.
 */
export function metaWhatsAppIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingMetaWhatsAppConnection, MarketingConversionEvidence, MarketingMetaDispatch, MarketingMetaDeparture, MarketingConversionDelivery] as unknown as Model<never>[]
    return models.map((model) => ({ model, specs: specsOf(model) }))
}

export const marketingMetaWhatsAppMigration: Migration = {
    name: "marketing-meta-whatsapp",
    run: () => ensureIndexes(metaWhatsAppIndexPlan()),
}
