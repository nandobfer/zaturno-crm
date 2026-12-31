import { createHash } from "crypto"
import type { ConversionSignals } from "../../../sites/schemas"
import type { MatchData } from "./payload"

/** Sinais da Meta Ads (ZC-99): o que pode ser guardado do visitante e como cada dado sai. Puro, só servidor. */

export interface StoredSignals {
    pagina: string | null
    navegador: string | null
    fbc: string | null
    fbp: string | null
    /** E-mail digitado no próprio formulário; o contato do CRM não tem e-mail. */
    email?: string | null
    /** Pixel e evento que o site declarou medir com o identificador do envio. */
    pixel: { id: string; evento: string } | null
}

const FBP = /^fb\.\d\.\d{10,13}\.\d{1,20}$/
const FBC = /^fb\.\d\.\d{10,13}\.[\w-]{1,400}$/
/** E-mail, telefone ou documento no caminho. */
const PERSONAL = /@|\d{8,}/

const matching = (value: string | null | undefined, pattern: RegExp) => (value && pattern.test(value) ? value : null)

/** Só o endereço autorizado do site e um caminho sem dado pessoal; na dúvida, `null` e o evento não sai. */
export function safePage(value: string | null | undefined, origens: readonly string[]): string | null {
    if (!value) return null
    try {
        const url = new URL(value)
        if (url.username || url.password || !origens.includes(url.origin)) return null
        const path = decodeURIComponent(url.pathname)
        // Telefone com separadores também conta.
        if (PERSONAL.test(path) || PERSONAL.test(path.replace(/[\s().+-]/g, ""))) return null
        return `${url.origin}${url.pathname}`
    } catch {
        return null
    }
}

export const protectSignals = (input: ConversionSignals, origens: readonly string[]): StoredSignals => ({
    pagina: safePage(input.pagina, origens),
    navegador: input.navegador?.trim() || null,
    fbc: matching(input.fbc, FBC),
    fbp: matching(input.fbp, FBP),
    pixel: input.pixel ?? null,
})

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")

export function hashedEmail(email: string | null | undefined): string | null {
    const value = email?.trim().toLowerCase() ?? ""
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? sha256(value) : null
}

/** O CRM guarda o celular com o código do país e só dígitos, como a Meta pede. */
export function hashedPhone(phone: string | null | undefined): string | null {
    const digits = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "")
    return /^\d{8,15}$/.test(digits) ? sha256(digits) : null
}

/** Sem sinais do visitante, só o contato: navegador e cookies de outra pessoa nunca entram. */
export function matchData(contact: { celular?: string | null; email?: string | null } | null, signals: StoredSignals | null): MatchData {
    const em = hashedEmail(contact?.email ?? signals?.email)
    const ph = hashedPhone(contact?.celular)
    return {
        ...(em ? { em: [em] as [string] } : {}),
        ...(ph ? { ph: [ph] as [string] } : {}),
        ...(signals?.fbc ? { fbc: signals.fbc } : {}),
        ...(signals?.fbp ? { fbp: signals.fbp } : {}),
        ...(signals?.navegador ? { client_user_agent: signals.navegador } : {}),
    }
}
