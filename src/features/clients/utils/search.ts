/** Texto de busca normalizado (sem acento, minúsculo, espaços únicos) — campo `busca`. */

export function normalizeSearch(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}

export function buildClientSearch(input: {
    razaoSocial: string
    nomeFantasia?: string | null
    documento?: string | null
    cidade?: string | null
}): string {
    return normalizeSearch([input.razaoSocial, input.nomeFantasia ?? "", input.documento ?? "", input.cidade ?? ""].join(" "))
}

/** Regex segura (escapada) para buscar por prefixo/trecho no campo `busca`. */
export function searchRegex(term: string): RegExp | null {
    const normalized = normalizeSearch(term)
    if (!normalized) return null
    const digits = term.replace(/\D/g, "")
    const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    // Documento digitado com máscara também encontra (busca pelos dígitos).
    return new RegExp(digits.length >= 4 && digits.length === term.replace(/[\s./-]/g, "").length ? digits : escaped)
}
