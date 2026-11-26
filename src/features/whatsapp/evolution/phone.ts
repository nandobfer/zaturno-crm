/**
 * Número de telefone legível a partir dos dígitos do WhatsApp (puro, copiado do Opex).
 * - Brasil, celular (13 dígitos): `+55 (41) 9 8455-6795`;
 * - Brasil, fixo (12 dígitos): `+55 (41) 3333-4444`;
 * - outros países: `+<DDI><resto>`.
 * Entrada sem dígitos devolve `null`.
 */
export function formatPhoneNumber(raw: string | null | undefined): string | null {
    const digits = (raw ?? "").replace(/\D/g, "")
    if (!digits) return null
    if (digits.startsWith("55") && digits.length === 13) return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 5)} ${digits.slice(5, 9)}-${digits.slice(9)}`
    if (digits.startsWith("55") && digits.length === 12) return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`
    return `+${digits}`
}

/** Mesmos dígitos de telefone, tolerando o 9º dígito dos celulares brasileiros (`55 31 9xxxx-xxxx` = `55 31 xxxx-xxxx`). */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
    const x = (a ?? "").replace(/\D/g, "")
    const y = (b ?? "").replace(/\D/g, "")
    if (!x || !y) return false
    if (x === y) return true
    const drop9 = (value: string) => (value.startsWith("55") && value.length === 13 && value[4] === "9" ? `${value.slice(0, 4)}${value.slice(5)}` : value)
    return drop9(x) === drop9(y)
}
