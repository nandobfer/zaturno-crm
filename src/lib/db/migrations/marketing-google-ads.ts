import type { Model } from "mongoose"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingGoogleOAuthState } from "@/lib/db/models/MarketingGoogleOAuthState"
import { MarketingGoogleQuota } from "@/lib/db/models/MarketingGoogleQuota"
import { MarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import type { Migration } from "./index"
import { ensureIndexes, hasField, specsOf, type IndexSpec } from "./marketing-origin"

/** Índices do Google Ads (ZC-98), criados e aguardados no boot. Nenhuma empresa recebe conexão nem vínculo. */
export function googleAdsIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingGoogleConnection, MarketingGoogleMapping, MarketingGoogleRequest, MarketingGoogleOAuthState, MarketingGoogleQuota] as unknown as Model<never>[]
    const delivery = MarketingConversionDelivery as unknown as Model<never>
    return [...models.map((model) => ({ model, specs: specsOf(model) })), { model: delivery, specs: specsOf(delivery, hasField(/^google\./)) }]
}

export const marketingGoogleAdsMigration: Migration = {
    name: "marketing-google-ads",
    run: () => ensureIndexes(googleAdsIndexPlan()),
}
