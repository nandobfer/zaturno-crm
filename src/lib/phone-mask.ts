/**
 * Máscara dos campos de telefone brasileiro (GO-DEV-831): formata ao digitar — fixo
 * `(41) 3333-0000`, celular `(43) 90000-0001` — sem separador sobrando no fim, para o Backspace
 * não travar. Só apresentação: a normalização para E.164 continua nos schemas (`normalizePhone`).
 * Módulo puro, usado pelo `PhoneInput`.
 */

/** DDD + 9 + 8 dígitos. */
const MAX_DIGITS = 11

/**
 * Texto digitado → texto mascarado: "43900000001" → "(43) 90000-0001", "4133330000" →
 * "(41) 3333-0000". Só o texto **colado** com o código do país sem `+` ("55 43 90000-0001") perde
 * o 55: na digitação, o dígito a mais é ignorado — senão o DDD 55 seria descartado.
 * Texto iniciado por `+` ou `0` (internacional, prefixo de operadora) fica sem máscara.
 */
export function maskPhoneBR(text: string, colado = false): string {
    if (/^\s*[+0]/.test(text)) return text.replace(/[^\d+()\s-]/g, "")
    let digits = text.replace(/\D/g, "")
    if (colado && digits.length > MAX_DIGITS && digits.startsWith("55")) digits = digits.slice(2)
    digits = digits.slice(0, MAX_DIGITS)
    if (digits.length <= 2) return digits && `(${digits}`
    const local = digits.slice(2)
    const split = local.length > 8 ? 5 : 4
    const number = local.length > split ? `${local.slice(0, split)}-${local.slice(split)}` : local
    return `(${digits.slice(0, 2)}) ${number}`
}
