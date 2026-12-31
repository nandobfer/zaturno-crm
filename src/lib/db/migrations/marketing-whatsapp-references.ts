import type { Model } from "mongoose"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MarketingWebManifestation, type IMarketingWebManifestation } from "@/lib/db/models/MarketingWebManifestation"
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

/** Usos que uma travessia concluída deixava em cada ponta: na saída, criar e resgatar; no destino, conferir e reservar. */
const CROSSING_USES = 2
/** Usos de um envio de formulário: receber e associar. */
const SUBMISSION_USES = 2

/**
 * A ZC-94 concluía a travessia sem gravar o par, mas cada passo contava um uso nas duas manifestações. O que os
 * formulários não explicam mostra quem participou de uma. Só os registros sem `travessias` são avaliados, uma vez: daqui
 * em diante as referências também contam usos, e a travessia nova grava o par.
 */
export async function markPreviousCrossings(): Promise<void> {
    const before = { travessias: { $exists: false } }
    const manifestations = (await MarketingWebManifestation.find(before, "companyId manifestacaoId usos").lean()) as Pick<IMarketingWebManifestation, "_id" | "companyId" | "manifestacaoId" | "usos">[]
    for (const { _id, companyId, manifestacaoId, usos } of manifestations) {
        const submissions = usos < CROSSING_USES ? 0 : await MarketingSubmission.countDocuments({ companyId, "atribuicao.manifestacaoId": manifestacaoId })
        await MarketingWebManifestation.updateOne({ _id, ...before }, { $set: { travessias: [], travessiaAnterior: usos - submissions * SUBMISSION_USES >= CROSSING_USES } })
    }
}

export const marketingWhatsAppReferencesMigration: Migration = {
    name: "marketing-whatsapp-references",
    run: async () => {
        await ensureIndexes(whatsappReferenceIndexPlan())
        await markPreviousCrossings()
    },
}
