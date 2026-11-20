import { brDate, validUntil } from "@/features/proposals/utils/proposal-text"
import { offerWindowIssue, type OfferWindow } from "./offer-window"

/** Linha de validade do PDF da cotação (RN-051): prazo do envio ou, sem prazo, o fim das ofertas. */
export function quoteValidityLine(prazoDias: number | null | undefined, now: Date, window: OfferWindow): { texto: string | null; validaAte: Date | null } {
    if (prazoDias) {
        const validaAte = validUntil(now, prazoDias)
        return { texto: `Válida até ${brDate(validaAte)}`, validaAte }
    }
    if (window.proxima) return { texto: `Preços de oferta válidos até ${brDate(window.proxima.fim)}`, validaAte: null }
    return { texto: null, validaAte: null }
}

/**
 * Prazo da cotação enviada pelo Agente Vendedor: o configurado na aba do agente, mas nunca além do
 * fim da oferta mais próxima (passando, vale o máximo que cabe; menos de 1 dia, sem prazo).
 */
export function agentQuoteDays(window: OfferWindow, prazoDias: number | null, now = new Date()): number | null {
    const issue = offerWindowIssue(window, prazoDias, now)
    if (issue?.code !== "VALIDITY_EXCEEDS_OFFER") return prazoDias
    return issue.maxDias >= 1 ? issue.maxDias : null
}
