/** Texto sem acento, minúsculo e com espaços únicos. */
export function normalizeText(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}

const ACCENT_CLASSES: Record<string, string> = {
    a: "[aáàâãä]",
    e: "[eéèêë]",
    i: "[iíìîï]",
    o: "[oóòôõö]",
    u: "[uúùûü]",
    c: "[cç]",
    n: "[nñ]",
}

/** Código/SKU entra na busca a partir de 2 caracteres; com 1, a busca é só no nome. */
export const MIN_CODE_SEARCH = 2

/**
 * Busca em memória: o termo (sem acento, minúsculo) casa no nome e, a partir de 2 caracteres, também
 * nos demais campos (código, SKU, descrição...). Termo vazio casa tudo.
 */
export function matchesSearch(term: string, nome: string, ...others: (string | null | undefined)[]): boolean {
    const normalized = normalizeText(term)
    if (!normalized) return true
    const fields = normalized.length < MIN_CODE_SEARCH ? [nome] : [nome, ...others]
    return normalizeText(fields.filter(Boolean).join(" ")).includes(normalized)
}

/** Regex literal (escapada) do termo, para `$regex` com `$options: "i"`. */
export function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&")
}

/**
 * Dígitos do termo quando ele é um telefone (4+ dígitos e nada além de espaço, parênteses, traço,
 * ponto e `+`): "(11) 99999-0001", "+55 11 99999 0001" → só dígitos. Telefones são gravados só com
 * dígitos (E.164), então a busca por trecho casa em qualquer formato. `null` se não for telefone.
 */
export function phoneDigits(term: string | null | undefined): string | null {
    const compact = (term ?? "").replace(/[\s().+-]/g, "")
    return compact.length >= 4 && /^\d+$/.test(compact) ? compact : null
}

/**
 * Padrão de regex (string, para `$regex` com `$options: "i"`) que encontra o termo em qualquer
 * trecho do campo, sem diferenciar acento nem maiúsculas. Caracteres especiais são escapados.
 * `null` para termo vazio.
 */
export function accentInsensitivePattern(term: string | null | undefined): string | null {
    const normalized = normalizeText(term ?? "")
    if (!normalized) return null
    return [...normalized]
        .map((char) => ACCENT_CLASSES[char] ?? escapeRegex(char))
        .join("")
}
