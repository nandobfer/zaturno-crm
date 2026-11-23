import { createHmac, timingSafeEqual } from "crypto"
import type { DeliveryHeaders } from "../types"

/**
 * Verificação da entrega do webhook do AbacatePay (`/pages/notificacoes/seguranca`):
 *
 * 1. Segredo: `X-Webhook-Secret` (ou `?webhookSecret=` na URL), comparado em tempo constante contra
 *    todos os segredos aceitos (o atual e, durante a troca, o anterior), sem retorno antecipado.
 * 2. Integridade: `X-Webhook-Signature` = HMAC-SHA256 em base64 do corpo BRUTO com a chave pública
 *    fixa do AbacatePay (a mesma para todas as contas; não é o segredo nem a chave `pk_`).
 */

export const ABACATEPAY_WEBHOOK_PUBLIC_KEY =
    "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9"

function safeEqual(a: string, b: string): boolean {
    const A = Buffer.from(a, "utf8")
    const B = Buffer.from(b, "utf8")
    if (A.length !== B.length) {
        // Compara contra si mesmo para gastar o mesmo tempo e responde falso.
        timingSafeEqual(A, A)
        return false
    }
    return timingSafeEqual(A, B)
}

export function abacateSignatureOf(rawBody: Buffer): string {
    return createHmac("sha256", ABACATEPAY_WEBHOOK_PUBLIC_KEY).update(rawBody).digest("base64")
}

export function receivedSecret(headers: DeliveryHeaders, url: string): string {
    const header = headers.get("x-webhook-secret")
    if (header) return header
    try {
        return new URL(url).searchParams.get("webhookSecret") ?? ""
    } catch {
        return ""
    }
}

export function verifyAbacateDelivery(input: {
    rawBody: Buffer
    headers: DeliveryHeaders
    url: string
    secrets: readonly string[]
}): boolean {
    const received = receivedSecret(input.headers, input.url)
    let secretOk = false
    for (const secret of input.secrets) {
        if (!secret) continue
        // Sem retorno antecipado: todos os candidatos são comparados.
        if (safeEqual(received, secret)) secretOk = true
    }
    const signature = input.headers.get("x-webhook-signature") ?? ""
    const signatureOk = signature.length > 0 && safeEqual(abacateSignatureOf(input.rawBody), signature)
    return Boolean(received) && secretOk && signatureOk
}
