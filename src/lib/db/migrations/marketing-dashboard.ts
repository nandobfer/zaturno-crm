import type { Model } from "mongoose"
import { MarketingReconciliation } from "../models/MarketingReconciliation"
import type { Migration } from "./index"
import { ensureIndexes, specsOf } from "./marketing-origin"
export const marketingDashboardMigration: Migration = {
    name: "marketing-dashboard",
    run: () => {
        const model = MarketingReconciliation as unknown as Model<never>
        return ensureIndexes([{ model, specs: specsOf(model) }])
    },
}
