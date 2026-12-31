import { createHash, createHmac } from "crypto"
import { formatContactPhone } from "@/features/clients/utils/phone"
import type { ConversionEnvelope } from "../conversions/destination-contract"
import type { Clicks } from "./resolve"

/** Traduz o contrato comum para a Data Manager API. Só roda no servidor; o resultado nunca é gravado nem registrado em log. */

export interface GoogleEvent {
    transactionId: string
    eventTimestamp: string
    eventSource: "WEB" | "MESSAGE" | "OTHER"
    consent: { adUserData: "CONSENT_GRANTED" }
    adIdentifiers?: Clicks
    userData?: { userIdentifiers: Array<{ phoneNumber: string }> }
    conversionValue?: number
    currency?: string
}

export interface GoogleDestination {
    loginId: string
    contaId: string
    acaoId: string
}

/**
 * Estável para a mesma ocorrência e ação, em qualquer tentativa, conexão ou revisão: é por ele que o Google não conta de
 * novo. Opaco: não revela ids do CRM.
 */
export const transactionIdOf = (conversionId: string, { contaId, acaoId }: Pick<GoogleDestination, "contaId" | "acaoId">) =>
    createHmac("sha256", "zaturno:google-ads:v1").update(`${conversionId}:${contaId}:${acaoId}`).digest("hex").slice(0, 40)

/** SHA-256 do E.164 real (com `+`): o fixo volta a ficar sem o 9 que o cadastro insere. */
export const hashPhone = (celular: string, whatsappValido: boolean) => createHash("sha256").update(`+${formatContactPhone(celular, whatsappValido).replace(/\D/g, "")}`).digest("hex")

function eventSource({ evento, origem }: ConversionEnvelope): GoogleEvent["eventSource"] {
    if (evento.acontecimento === "submissao_site" || origem.canalConversao === "site") return "WEB"
    return origem.canalConversao === "whatsapp" ? "MESSAGE" : "OTHER"
}

export function buildEvent(envelope: ConversionEnvelope, destination: Pick<GoogleDestination, "contaId" | "acaoId">, signals: { clique: Clicks | null; telefoneHash: string | null }): GoogleEvent {
    return {
        transactionId: transactionIdOf(envelope.identidade.ocorrenciaId, destination),
        eventTimestamp: envelope.momento.ocorridaEm.toISOString(),
        eventSource: eventSource(envelope),
        // A autorização registrada cobre a medição; a personalização de anúncios não foi pedida ao contato.
        consent: { adUserData: "CONSENT_GRANTED" },
        ...(signals.clique ? { adIdentifiers: signals.clique } : {}),
        ...(signals.telefoneHash ? { userData: { userIdentifiers: [{ phoneNumber: signals.telefoneHash }] } } : {}),
        ...(envelope.valor ? { conversionValue: envelope.valor.total, currency: envelope.valor.moeda } : {}),
    }
}

const account = (accountId: string) => ({ accountType: "GOOGLE_ADS", accountId })

export const buildIngestBody = ({ loginId, contaId, acaoId }: GoogleDestination, events: readonly GoogleEvent[], validateOnly: boolean) => ({
    destinations: [{ loginAccount: account(loginId), operatingAccount: account(contaId), productDestinationId: acaoId }],
    events,
    encoding: "HEX",
    validateOnly,
})
