import type { Model } from "mongoose"
import { MarketingMetaConversionLeadsConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import type { Migration } from "./index"
import { ensureIndexes, specsOf } from "./marketing-origin"

export const marketingMetaConversionLeadsMigration: Migration = {
    name: "marketing-meta-conversion-leads",
    run: () => {
        const model = MarketingMetaConversionLeadsConnection as unknown as Model<never>
        return ensureIndexes([{ model, specs: specsOf(model) }])
    },
}
