/**
 * Variáveis numeradas dos templates do WhatsApp (`{{1}}`, `{{2}}`...). Funções puras usadas pelo
 * schema, pelo formulário e pela prévia. O cabeçalho e o corpo numeram de forma independente
 * (cada um começa em `{{1}}`), como na Meta.
 */

/** Qualquer `{{...}}` (numerada ou não) — para detectar variáveis nomeadas, que não usamos. */
export const ANY_VARIABLE = /\{\{\s*([^{}]*?)\s*\}\}/g
/** Só variáveis numeradas. */
export const NUMBERED_VARIABLE = /\{\{\s*(\d+)\s*\}\}/g

/** Conteúdo de cada `{{...}}` na ordem em que aparece (com repetições). */
export function variableTokens(text: string): string[] {
    return [...text.matchAll(ANY_VARIABLE)].map((match) => match[1] ?? "")
}

/** Números das variáveis numeradas, sem repetição, em ordem crescente. */
export function variableNumbers(text: string): number[] {
    const numbers = new Set([...text.matchAll(NUMBERED_VARIABLE)].map((match) => Number(match[1])))
    return [...numbers].sort((a, b) => a - b)
}

/** Maior número usado (0 sem variáveis). */
export function maxVariable(text: string): number {
    const numbers = variableNumbers(text)
    return numbers.length ? numbers[numbers.length - 1]! : 0
}

/** `true` quando os números usados são exatamente 1..n. */
export function isSequential(text: string): boolean {
    return variableNumbers(text).every((value, index) => value === index + 1)
}

/**
 * Compacta a numeração depois de remover uma variável (`{{1}} {{3}}` → `{{1}} {{2}}`), mantendo a
 * ordem numérica e levando os exemplos junto (`examples[n - 1]` é o exemplo de `{{n}}`).
 */
export function compactVariables(text: string, examples: readonly string[]): { text: string; examples: string[] } {
    const numbers = variableNumbers(text)
    const map = new Map(numbers.map((value, index) => [value, index + 1]))
    return {
        text: text.replace(NUMBERED_VARIABLE, (_match, raw: string) => `{{${map.get(Number(raw)) ?? raw}}}`),
        examples: numbers.map((value) => examples[value - 1] ?? ""),
    }
}

/** Troca cada `{{n}}` pelo exemplo (ou deixa `{{n}}` quando não há exemplo). */
export function fillVariables(text: string, examples: readonly (string | undefined)[]): string {
    return text.replace(NUMBERED_VARIABLE, (match, raw: string) => {
        const example = examples[Number(raw) - 1]?.trim()
        return example ? example : match
    })
}

/** `examples[]` do formulário → `{ "1": "Ana" }` do contrato, só para as variáveis usadas. */
export function examplesRecord(text: string, examples: readonly string[]): Record<string, string> | undefined {
    const numbers = variableNumbers(text)
    if (numbers.length === 0) return undefined
    return Object.fromEntries(numbers.map((value) => [String(value), (examples[value - 1] ?? "").trim()]))
}

/** `{ "1": "Ana" }` do contrato → `examples[]` do formulário. */
export function examplesArray(record: Record<string, string> | undefined): string[] {
    if (!record) return []
    const result: string[] = []
    for (const [key, value] of Object.entries(record)) {
        const index = Number(key)
        if (Number.isInteger(index) && index > 0) result[index - 1] = value
    }
    return Array.from(result, (value) => value ?? "")
}
