/** CNPJ (módulo PURO): só dígitos, dígitos verificadores, máscara de exibição e mascaramento para log. */

export function onlyDigits(value: string): string {
    return value.replace(/\D+/g, "")
}

function checkDigit(base: string): number {
    const weights = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const sum = base.split("").reduce((acc, digit, index) => acc + Number(digit) * weights[index]!, 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
}

export function isValidCnpj(value: string): boolean {
    const digits = onlyDigits(value)
    if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false
    const first = checkDigit(digits.slice(0, 12))
    const second = checkDigit(digits.slice(0, 12) + String(first))
    return digits.endsWith(`${first}${second}`)
}

/** "12.345.678/0001-90" */
export function formatCnpj(value: string): string {
    const d = onlyDigits(value).slice(0, 14)
    return d
        .replace(/^(\d{2})(\d)/, "$1.$2")
        .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
        .replace(/\.(\d{3})(\d)/, ".$1/$2")
        .replace(/(\d{4})(\d)/, "$1-$2")
}

/** "12.***.***\/0001-**" — o que vai para log, debug e auditoria. */
export function maskCnpj(value: string): string {
    const d = onlyDigits(value)
    if (d.length !== 14) return "***"
    return `${d.slice(0, 2)}.***.***/${d.slice(8, 12)}-**`
}

/** "(11) 98765-4321" */
export function formatCellphone(value: string): string {
    const d = onlyDigits(value).slice(0, 11)
    if (d.length <= 2) return d
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
