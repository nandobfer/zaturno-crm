import type { Model } from "mongoose"
import { Appointment } from "@/lib/db/models/Appointment"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionRevision } from "@/lib/db/models/MarketingConversionRevision"
import { MarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import type { Migration } from "./index"
import { ensureIndexes, hasField, specsOf, type IndexSpec } from "./marketing-origin"

/**
 * Índices das conversões (ZC-95), criados e aguardados no boot: a unicidade da identidade, da revisão e do processamento
 * é o que impede duplicar com duas execuções simultâneas. Idempotente. Não reconstrói conversões de leads antigos.
 */
export function conversionIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingEventDefinition, MarketingEventVersion, MarketingConversion, MarketingConversionRevision, MarketingConversionDelivery, MarketingConversionAttempt] as unknown as Model<never>[]
    const sources = [LeadEvent, Appointment] as unknown as Model<never>[]
    return [...models.map((model) => ({ model, specs: specsOf(model) })), ...sources.map((model) => ({ model, specs: specsOf(model, hasField(/^marketing\./)) }))]
}

export const marketingConversionsMigration: Migration = {
    name: "marketing-conversions",
    run: () => ensureIndexes(conversionIndexPlan()),
}
