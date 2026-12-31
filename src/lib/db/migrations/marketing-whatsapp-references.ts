import type { Model } from "mongoose"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import { MarketingWhatsAppReference } from "@/lib/db/models/MarketingWhatsAppReference"
import type { Migration } from "./index"
import { ensureIndexes, hasField, specsOf, type IndexSpec } from "./marketing-origin"

/**
 * Índices dos botões e das referências do WhatsApp (ZC-97), criados e aguardados no boot: a unicidade da referência, da
 * solicitação e da mensagem é o que impede emitir ou vincular duas vezes. Idempotente. Nenhuma empresa recebe botão.
 */
export function whatsappReferenceIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingWhatsAppButton, MarketingWhatsAppReference] as unknown as Model<never>[]
    const extended: Array<[Model<never>, RegExp]> = [
        [MarketingConsent as unknown as Model<never>, /^(referenciaId|manifestacoes)$/],
        [MarketingInteraction as unknown as Model<never>, /^vinculo\./],
    ]
    return [...models.map((model) => ({ model, specs: specsOf(model) })), ...extended.map(([model, fields]) => ({ model, specs: specsOf(model, hasField(fields)) }))]
}

export const marketingWhatsAppReferencesMigration: Migration = {
    name: "marketing-whatsapp-references",
    run: () => ensureIndexes(whatsappReferenceIndexPlan()),
}
