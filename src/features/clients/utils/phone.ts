/**
 * Telefone em E.164 só com dígitos (`5541999999999`), com a normalização do canal WhatsApp:
 * números com prefixo `55` e 10
 * dígitos nacionais (DDD + 8) recebem o `9` após o DDD. Assim o celular do cadastro casa com
 * o `channelUserId` das mensagens recebidas.
 */

export interface NormalizedPhone {
    /** E.164 só com dígitos, ou `null` se não for um telefone reconhecível. */
    e164: string | null
    /** Serve para WhatsApp: celular brasileiro (DDD + 9 + 8 dígitos) ou internacional plausível. */
    whatsappValido: boolean
}

const INVALID: NormalizedPhone = { e164: null, whatsappValido: false }

const VALID_DDD = /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])$/

/** Canonicaliza como o canal WhatsApp (insere o 9 em 55 + 10 dígitos). */
export function canonicalizeChannelNumber(digits: string): string {
    if (digits.startsWith("55") && digits.length === 12) return `${digits.slice(0, 4)}9${digits.slice(4)}`
    return digits
}

export function normalizePhone(raw: string | number | null | undefined): NormalizedPhone {
    if (raw === null || raw === undefined) return INVALID
    const text = String(raw).trim()
    if (!text) return INVALID
    const international = text.startsWith("+") || text.startsWith("00")
    let digits = text.replace(/\D/g, "")
    if (text.startsWith("00")) digits = digits.slice(2)
    digits = digits.replace(/^0+/, "")

    // Sem código do país (DDD + número): assume Brasil.
    if (!international && (digits.length === 10 || digits.length === 11)) digits = `55${digits}`

    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
        const ddd = digits.slice(2, 4)
        if (!VALID_DDD.test(ddd)) return INVALID
        const local = digits.slice(4)
        if (local.length === 8) {
            // Fixo (2–5) não recebe WhatsApp; celular antigo (6–9) ganha o 9, como no canal WhatsApp.
            const mobile = /^[6-9]/.test(local)
            return { e164: canonicalizeChannelNumber(digits), whatsappValido: mobile }
        }
        return { e164: digits, whatsappValido: local.startsWith("9") }
    }

    if (digits.startsWith("55")) return INVALID
    if (international && digits.length >= 8 && digits.length <= 15) return { e164: digits, whatsappValido: digits.length >= 10 }
    return INVALID
}

export function formatPhone(e164: string): string {
    const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(e164)
    if (match) return `+55 (${match[1]}) ${match[2]}-${match[3]}`
    return `+${e164}`
}

/**
 * Fixo gravado no formato do canal WhatsApp: 55 + DDD + 9 inserido + 8 dígitos começando com 2–5.
 * Só fixo chega a 13 dígitos sem ser WhatsApp — celular de 13 dígitos sempre é válido.
 */
const CANONICAL_LANDLINE = /^55(\d{2})9([2-5]\d{7})$/

export type ContactPhoneKind = "whatsapp" | "fixo" | "invalido"

/** O que o número do contato é, para exibir: celular de WhatsApp, telefone fixo ou outro número sem WhatsApp. */
export function contactPhoneKind(e164: string, whatsappValido: boolean): ContactPhoneKind {
    if (whatsappValido) return "whatsapp"
    return CANONICAL_LANDLINE.test(e164) ? "fixo" : "invalido"
}

export const CONTACT_PHONE_HINT: Record<Exclude<ContactPhoneKind, "whatsapp">, string> = {
    fixo: "Telefone fixo: não recebe campanha por WhatsApp",
    invalido: "Não é um celular de WhatsApp: não recebe campanha",
}

/**
 * Número do contato para exibir. O CRM grava no formato do canal WhatsApp (todo número de 8 dígitos
 * ganha o 9, inclusive fixo), o que faz um fixo parecer celular; aqui o fixo volta ao original.
 * O valor gravado não muda (é o que casa com o canal WhatsApp).
 */
export function formatContactPhone(e164: string, whatsappValido: boolean): string {
    const landline = whatsappValido ? null : CANONICAL_LANDLINE.exec(e164)
    return formatPhone(landline ? `55${landline[1]}${landline[2]}` : e164)
}

const LANDLINE = /^55(\d{2})([2-5]\d{7})$/

/**
 * Telefone fixo brasileiro (DDD + 8 dígitos começando com 2–5) em E.164 **sem** o 9 inserido no
 * celular — o fixo não é canal de WhatsApp, então fica como o número real. `null` se não for fixo.
 */
export function normalizeLandline(raw: string | number | null | undefined): string | null {
    if (raw === null || raw === undefined) return null
    let digits = String(raw).replace(/\D/g, "").replace(/^0+/, "")
    if (digits.length === 10) digits = `55${digits}`
    const match = LANDLINE.exec(digits)
    return match && VALID_DDD.test(match[1]!) ? digits : null
}
