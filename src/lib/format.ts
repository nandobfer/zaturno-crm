/**
 * Formatação numérica pt-BR — cópia de `src/lib/format.ts` do Smart Desk (mesmas funções usadas
 * nos campos monetários do formulário de proposta, `MarketProposalDialog`).
 */

/**
 * Formata número no padrão brasileiro (#.###,##)
 *
 * @param value - Valor numérico
 * @param decimals - Casas decimais (padrão: 2)
 * @returns String formatada (ex: 1.234,56)
 */
export function formatNumberBR(value: number, decimals = 2): string {
    return new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    }).format(value)
}

/**
 * Converte entrada de texto "bancária" para número.
 *
 * Remove todos os caracteres não numéricos e aplica a quantidade de casas decimais.
 * Ex: "1234" com decimals=2 => 12.34; com decimals=4 => 0.1234
 */
export function parseBankingInputBR(value: string, decimals = 2): number {
    const digits = value.replace(/\D/g, "")
    if (!digits) return 0

    const divisor = Math.pow(10, Math.max(0, decimals))
    return parseInt(digits, 10) / divisor
}

/** Máximo de dígitos aceitos num campo bancário (mantém o valor exato em ponto flutuante). */
export const BANKING_MAX_DIGITS = 15

export type BankingEditAction = { tipo: "inserir"; digitos: string } | { tipo: "apagar_antes" } | { tipo: "apagar_depois" }

export interface BankingEditResult {
    valor: number
    /** Quantos dígitos ficam à direita do cursor depois da edição (independe da formatação). */
    digitosADireita: number
    /** A edição apagou todos os dígitos significativos (campo que aceita vazio fica vazio). */
    vazio: boolean
}

function digitCount(text: string): number {
    return text.replace(/\D/g, "").length
}

/**
 * Aplica uma edição de teclado a um campo com digitação bancária, respeitando a seleção.
 *
 * - Com seleção, só os dígitos selecionados são trocados (tudo selecionado: a contagem recomeça).
 * - Sem seleção, o dígito entra na posição do cursor (no fim, é a digitação bancária de sempre).
 * - Backspace/Delete removem o dígito vizinho ao cursor, pulando ponto e vírgula, ou os dígitos
 *   selecionados.
 *
 * Retorna `null` quando a edição ultrapassa {@link BANKING_MAX_DIGITS}.
 */
export function applyBankingEdit(text: string, selectionStart: number, selectionEnd: number, action: BankingEditAction, decimals = 2): BankingEditResult | null {
    const digits = text.replace(/\D/g, "")
    const from = digitCount(text.slice(0, Math.min(selectionStart, selectionEnd)))
    let to = digitCount(text.slice(0, Math.max(selectionStart, selectionEnd)))
    let start = from
    let insert = ""
    if (action.tipo === "inserir") insert = action.digitos.replace(/\D/g, "")
    else if (from === to) {
        if (action.tipo === "apagar_antes") start = Math.max(0, from - 1)
        else to = Math.min(digits.length, to + 1)
    }
    const next = (digits.slice(0, start) + insert + digits.slice(to)).replace(/^0+/, "")
    if (next.length > BANKING_MAX_DIGITS) return null
    return { valor: next ? parseInt(next, 10) / Math.pow(10, Math.max(0, decimals)) : 0, digitosADireita: digits.length - to, vazio: !next && !insert }
}

/**
 * Posição no texto formatado que deixa `digitosADireita` dígitos à direita do cursor, logo depois
 * do dígito anterior (o cursor não pula para depois de ponto ou vírgula).
 */
export function caretFromRightDigits(text: string, digitosADireita: number): number {
    if (digitosADireita <= 0) return text.length
    let seen = 0
    for (let index = text.length - 1; index >= 0; index--) {
        if (!/\d/.test(text[index])) continue
        seen++
        if (seen === digitosADireita) {
            let position = index
            while (position > 0 && !/\d/.test(text[position - 1])) position--
            return position
        }
    }
    return 0
}

/**
 * Lê um valor colado num campo em R$ como valor em reais: "4.363,90", "4363,90", "4363.90",
 * "R$ 4.363,90", "4363" e "4.363" (ponto seguido de exatamente 3 dígitos é milhar).
 * Com ponto e vírgula, o separador que vem por último é o decimal. Sem número, retorna `null`.
 */
export function parsePastedAmountBR(text: string, decimals = 2): number | null {
    const clean = text.replace(/[^\d.,]/g, "")
    if (!/\d/.test(clean)) return null
    const lastComma = clean.lastIndexOf(",")
    const lastDot = clean.lastIndexOf(".")
    let decimalAt = -1
    if (lastComma >= 0 && lastDot >= 0) decimalAt = Math.max(lastComma, lastDot)
    else if (lastComma >= 0) decimalAt = lastComma
    else if (lastDot >= 0 && clean.length - lastDot - 1 !== 3) decimalAt = lastDot
    const integer = (decimalAt >= 0 ? clean.slice(0, decimalAt) : clean).replace(/\D/g, "")
    const fraction = decimalAt >= 0 ? clean.slice(decimalAt + 1).replace(/\D/g, "") : ""
    const amount = Number(`${integer || "0"}.${fraction || "0"}`)
    const factor = Math.pow(10, Math.max(0, decimals))
    const rounded = Math.round(amount * factor)
    if (!Number.isFinite(amount) || String(rounded).length > BANKING_MAX_DIGITS) return null
    return rounded / factor
}
