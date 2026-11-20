/**
 * Máscara dos campos de quantidade em pt-BR (GO-DEV-764): só dígitos e vírgula, ponto de milhar
 * automático e até 2 casas decimais (nenhuma no inteiro). Sinal de menos, letras e notação
 * científica nunca entram. Módulo puro, usado pelo `NumberInput`.
 */

/** Casas decimais aceitas pela máscara: inteiro (0) ou decimal (até 2). */
export type NumberMaskDecimals = 0 | 2

/** Máximo de dígitos na parte inteira (mantém o valor exato em ponto flutuante). */
export const NUMBER_MASK_MAX_DIGITS = 15

const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")

/**
 * Texto digitado → texto mascarado: "3500" → "3.500", "1234,567" → "1.234,56" (decimal) e
 * "12,5" → "125" (inteiro: a vírgula é ignorada). Pontos de milhar do próprio texto são refeitos.
 */
export function maskNumberTextBR(text: string, decimais: NumberMaskDecimals): string {
    const clean = text.replace(/[^\d,]/g, "")
    const commaAt = decimais > 0 ? clean.indexOf(",") : -1
    const integerRaw = (commaAt >= 0 ? clean.slice(0, commaAt) : clean).replace(/\D/g, "")
    const integer = integerRaw.replace(/^0+(?=\d)/, "").slice(0, NUMBER_MASK_MAX_DIGITS)
    if (commaAt < 0) return groupThousands(integer)
    const fraction = clean.slice(commaAt + 1).replace(/\D/g, "").slice(0, decimais)
    return `${groupThousands(integer || "0")},${fraction}`
}

/**
 * Texto colado → texto mascarado. Descarta notação científica e sinal; aceita "1.234,56",
 * "1234.56" e "1.234" (ponto seguido de 3 dígitos é milhar). No inteiro, a parte decimal é
 * descartada: "-3,5e9" → "3" (inteiro) ou "3,5" (decimal).
 */
export function pastedNumberTextBR(text: string, decimais: NumberMaskDecimals): string {
    let clean = text.replace(/[eE][+-]?\d*/g, "").replace(/[^\d.,]/g, "")
    if (!clean.includes(",") && clean.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(clean)) {
        const lastDot = clean.lastIndexOf(".")
        clean = `${clean.slice(0, lastDot).replace(/\./g, "")},${clean.slice(lastDot + 1)}`
    }
    if (decimais === 0 && clean.includes(",")) clean = clean.slice(0, clean.indexOf(","))
    return maskNumberTextBR(clean, decimais)
}

/**
 * O texto tem caractere que os campos de quantidade e de valor recusam (sinal, letra, notação
 * científica, símbolo) — o que justifica avisar o usuário (GO-DEV-849). Dígitos, ponto, vírgula,
 * espaço e o prefixo "R$" não contam: são separadores ou formato aceito ao colar.
 */
export function hasRejectedNumberChars(text: string): boolean {
    return /[^\d.,\s]/.test(text.replace(/R\$/gi, ""))
}

/** Número gravado → texto pt-BR sem notação científica e com o sinal: -3.5e9 → "-3.500.000.000". */
export function numberToTextBR(value: number): string {
    return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 20 }).format(value)
}
