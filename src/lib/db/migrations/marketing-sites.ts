import type { Model } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingRateBucket } from "@/lib/db/models/MarketingRateBucket"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingTransfer } from "@/lib/db/models/MarketingTransfer"
import { MarketingWebManifestation } from "@/lib/db/models/MarketingWebManifestation"
import type { Migration } from "./index"
import { ensureIndexes, hasField, specsOf, type IndexSpec } from "./marketing-origin"

/**
 * Índices dos sites e formulários (ZC-94), criados e aguardados no boot: a unicidade do envio e do lead que ele criou é
 * o que impede duplicar oportunidade. Idempotente. Nenhuma empresa recebe site nem formulário.
 */
export function siteIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingSite, MarketingForm, MarketingSubmission, MarketingWebManifestation, MarketingTransfer, MarketingRateBucket] as unknown as Model<never>[]
    const extended: Array<[Model<never>, RegExp]> = [
        [Lead as unknown as Model<never>, /^(submissaoOrigemId|submissoesAbsorvidas)$/],
        [MarketingConsent as unknown as Model<never>, /^(submissaoId|manifestacaoId)$/],
        [MarketingInteraction as unknown as Model<never>, /^(campanha\.nome|web\.)/],
    ]
    return [...models.map((model) => ({ model, specs: specsOf(model) })), ...extended.map(([model, fields]) => ({ model, specs: specsOf(model, hasField(fields)) }))]
}

export const marketingSitesMigration: Migration = {
    name: "marketing-sites",
    run: () => ensureIndexes(siteIndexPlan()),
}
