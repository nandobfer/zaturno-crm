import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { DomainError } from "@/lib/auth/company-route"
import { deriveSubkey } from "@/lib/crypto/secretBox"

/** Assinaturas e impressões das rotas públicas dos sites (ZC-94), com subchaves separadas por finalidade. */
function subkey(purpose: string): Buffer {
    const key = deriveSubkey(`marketing-site:${purpose}`)
    if (!key) throw new DomainError(503, "Recebimento indisponível no momento. Tente novamente mais tarde.", "UNAVAILABLE")
    return key
}

const mac = (purpose: string, value: string) => createHmac("sha256", subkey(purpose)).update(value).digest("base64url")

export function safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a)
    const right = Buffer.from(b)
    return left.length === right.length && timingSafeEqual(left, right)
}

export type SignedPurpose = "sessao" | "consentimento" | "credencial" | "complemento"

export function signPayload(purpose: SignedPurpose, payload: Record<string, unknown>): string {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
    return `${body}.${mac(purpose, body)}`
}

/** Conteúdo assinado pelo CRM para esta finalidade, ou `null` se foi alterado. */
export function readSigned<T>(purpose: SignedPurpose, token: string): T | null {
    const [body, signature, extra] = token.split(".")
    if (!body || !signature || extra !== undefined || !safeEqual(signature, mac(purpose, body))) return null
    try {
        return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T
    } catch {
        return null
    }
}

/** Impressão com chave, separada por empresa: não permite descobrir o valor nem cruzar empresas. */
export const fingerprint = (purpose: "telefone" | "conteudo" | "trafego" | "referencia", companyId: string, value: string) => mac(purpose, `${companyId}:${value}`)

/** Base do código da referência (ZC-97): repetir a solicitação reproduz o código, que por isso nunca é gravado. */
export const referenceDigest = (companyId: string, seed: string): Buffer => createHmac("sha256", subkey("referencia-codigo")).update(`${companyId}:${seed}`).digest()

/** Sem a chave de criptografia, `null`: revogar e eliminar nunca podem depender dela. */
export const fingerprintIfAvailable = (...args: Parameters<typeof fingerprint>) => (deriveSubkey("marketing-site:disponivel") ? fingerprint(...args) : null)

export const hashCredential = (value: string) => createHash("sha256").update(value).digest("hex")
export const opaqueId = (bytes = 16) => randomBytes(bytes).toString("base64url")
