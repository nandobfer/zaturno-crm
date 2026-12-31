import { countLeadAds, observeLeadAdsOpportunity } from "@/lib/analytics/metrics"
import type { IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { RECEIPT_REASONS, type ReceiptReason } from "../constants"

/** Fatos dos formulários na telemetria (ZC-96): chamados só por quem gravou a transição. */
export const countReceived = () => countLeadAds("recebido")
export const countRead = () => countLeadAds("consultado")

/** A mesma pendência, encontrada de novo, não conta outra vez. */
export function countPending(before: string | null, motivo: ReceiptReason): void {
    const category = RECEIPT_REASONS[motivo].metrica
    if (!before || RECEIPT_REASONS[before as ReceiptReason]?.metrica !== category) countLeadAds(category)
}

export function countOpportunity(receipt: Pick<IMarketingMetaReceipt, "recebidaEm" | "motivo">, criado: boolean, now: Date): void {
    observeLeadAdsOpportunity(criado, (now.getTime() - receipt.recebidaEm.getTime()) / 1000)
    if (receipt.motivo) countLeadAds("recuperado")
}
