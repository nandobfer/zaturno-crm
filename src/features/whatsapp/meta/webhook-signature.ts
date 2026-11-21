import { createHmac, timingSafeEqual } from "crypto"
import type { SecretGroup } from "./app-secret-index"

/**
 * `X-Hub-Signature-256` = `sha256=` + HMAC-SHA256 hex do corpo bruto com o App Secret. A Meta não
 * diz qual app assinou: compara com cada segredo candidato em tempo constante (sem retorno antecipado).
 */

const SIGNATURE_FORMAT = /^sha256=[0-9a-f]{64}$/

export const isWellFormedSignature = (header: string | null | undefined): header is string => typeof header === "string" && SIGNATURE_FORMAT.test(header)

export function signatureMatches(rawBody: Buffer, header: string, secrets: readonly string[]): boolean {
    const received = Buffer.from(header)
    let matched = false
    for (const secret of secrets) {
        const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`)
        if (expected.length === received.length && timingSafeEqual(expected, received)) matched = true
    }
    return matched
}

/** Aceita só se cada grupo de origem tiver ao menos um segredo que bate com a assinatura. */
export function isAuthenticWebhook(rawBody: Buffer, header: string | null | undefined, groups: readonly SecretGroup[]): boolean {
    if (!isWellFormedSignature(header) || groups.length === 0) return false
    return groups.every((group) => group.secrets.length > 0 && signatureMatches(rawBody, header, group.secrets))
}
