import { accentInsensitivePattern, escapeRegex, MIN_CODE_SEARCH } from "@/lib/text/search"

/**
 * Busca da lista de campanhas (issue #74): nome sem diferenciar acento nem maiúsculas e, a partir de
 * 2 caracteres, trecho do código ("04", "0004" e "cmp-0004" encontram CMP-0004). `null` sem termo.
 */
export function campaignSearchFilter(busca: string | null | undefined): Record<string, unknown> | null {
    const nome = accentInsensitivePattern(busca)
    if (!nome) return null
    const term = busca!.trim()
    const codigo = term.length >= MIN_CODE_SEARCH ? [{ codigo: { $regex: escapeRegex(term), $options: "i" } }] : []
    return { $or: [{ nome: { $regex: nome, $options: "i" } }, ...codigo] }
}
