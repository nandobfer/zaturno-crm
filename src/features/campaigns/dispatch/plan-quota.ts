import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { assertQuotaAvailable, consumeQuota, type QuotaReservation } from "@/features/company-plan/services/plan-limits"

/**
 * Limites do plano nas campanhas (ZC-12): "Campanhas por mês" e "Destinatários de campanhas por mês" contam no
 * disparo (a primeira vez que a campanha entra em disparo, `disparo.iniciadoEm`), uma vez por campanha — retomar não
 * conta de novo; abortada depois do disparo continua contando; rascunho e devolvida não contam. Campanha cujo público
 * passa do saldo é bloqueada inteira.
 */

export async function campaignRecipientsCount(campaign: Pick<ICampaign, "_id" | "companyId">): Promise<number> {
    return CampaignRecipient.countDocuments({ companyId: campaign.companyId, campaignId: campaign._id })
}

/** Confere sem consumir (aprovar, retomar uma campanha que ainda não disparou). */
export async function assertCampaignFitsPlan(companyId: string, recipients: number): Promise<void> {
    await assertQuotaAvailable(
        companyId,
        [
            { feature: "campanhas_mes", n: 1 },
            { feature: "destinatarios_mes", n: recipients },
        ],
        { batch: true },
    )
}

/** Consome no disparo; `null` quando a campanha já tinha disparado (não conta de novo). */
export async function consumeCampaignDispatch(campaign: ICampaign, now: Date): Promise<QuotaReservation | null> {
    if (campaign.disparo?.iniciadoEm) return null
    const recipients = await campaignRecipientsCount(campaign)
    return consumeQuota(
        String(campaign.companyId),
        [
            { feature: "campanhas_mes", n: 1 },
            { feature: "destinatarios_mes", n: recipients },
        ],
        { batch: true, now },
    )
}
