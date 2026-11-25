/**
 * Documento do cliente (CNPJ ou CPF), guardado só com dígitos e com dígito verificador válido.
 * Funções puras, usadas pelo schema (formulário e API) e pela importação.
 */

export type DocumentKind = "cnpj" | "cpf"

export const onlyDigits = (value: string) => value.replace(/\D/g, "")

const allSameDigit = (digits: string) => /^(\d)\1+$/.test(digits)

function cpfCheckDigit(base: string, startWeight: number): number {
    let sum = 0
    for (let i = 0; i < base.length; i += 1) sum += Number(base[i]) * (startWeight - i)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
}

export function isValidCpf(value: string): boolean {
    const digits = onlyDigits(value)
    if (digits.length !== 11 || allSameDigit(digits)) return false
    const d1 = cpfCheckDigit(digits.slice(0, 9), 10)
    const d2 = cpfCheckDigit(digits.slice(0, 10), 11)
    return d1 === Number(digits[9]) && d2 === Number(digits[10])
}

function cnpjCheckDigit(base: string): number {
    const weights = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const sum = base.split("").reduce((acc, digit, index) => acc + Number(digit) * weights[index]!, 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
}

export function isValidCnpj(value: string): boolean {
    const digits = onlyDigits(value)
    if (digits.length !== 14 || allSameDigit(digits)) return false
    const d1 = cnpjCheckDigit(digits.slice(0, 12))
    const d2 = cnpjCheckDigit(digits.slice(0, 13))
    return d1 === Number(digits[12]) && d2 === Number(digits[13])
}

export function documentKind(value: string): DocumentKind | null {
    const digits = onlyDigits(value)
    if (digits.length === 14) return "cnpj"
    if (digits.length === 11) return "cpf"
    return null
}

/** Documento só com dígitos se válido (CNPJ ou CPF); senão `null`. */
export function normalizeDocument(value: string | number | null | undefined): string | null {
    if (value === null || value === undefined) return null
    let digits = onlyDigits(String(value))
    // Planilhas costumam perder zeros à esquerda de documentos numéricos.
    if (typeof value === "number" && digits.length < 14 && digits.length > 11) digits = digits.padStart(14, "0")
    if (typeof value === "number" && digits.length < 11) digits = digits.padStart(11, "0")
    if (digits.length === 14 && isValidCnpj(digits)) return digits
    if (digits.length === 11 && isValidCpf(digits)) return digits
    return null
}

/**
 * Tipo de pessoa do cliente: o gravado (ZC-43) prevalece; registro antigo, sem o campo, é deduzido do documento
 * (CPF → pessoa física; CNPJ ou sem documento → pessoa jurídica).
 */
export function clientTipoPessoa(client: { tipoPessoa?: string | null; documento?: string | null }): "pf" | "pj" {
    if (client.tipoPessoa === "pf" || client.tipoPessoa === "pj") return client.tipoPessoa
    return client.documento && documentKind(client.documento) === "cpf" ? "pf" : "pj"
}

/** Documento com máscara; sem documento (cliente cadastrado sem CNPJ/CPF) devolve `""`. */
export function formatDocument(value: string | null | undefined): string {
    if (!value) return ""
    const digits = onlyDigits(value)
    if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")
    return value
}

const DOCUMENT_MASKS: Record<DocumentKind, { size: number; separators: Record<number, string> }> = {
    // 000.000.000-00
    cpf: { size: 11, separators: { 3: ".", 6: ".", 9: "-" } },
    // 00.000.000/0000-00
    cnpj: { size: 14, separators: { 2: ".", 5: ".", 8: "/", 12: "-" } },
}

/** Máscara progressiva enquanto o usuário digita (descarta o que não é dígito e o excedente). */
export function maskDocument(value: string, kind: DocumentKind): string {
    const { size, separators } = DOCUMENT_MASKS[kind]
    const digits = onlyDigits(value).slice(0, size)
    let masked = ""
    for (let index = 0; index < digits.length; index += 1) masked += (index > 0 && separators[index] ? separators[index] : "") + digits[index]
    return masked
}
