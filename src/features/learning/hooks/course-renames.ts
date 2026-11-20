/**
 * Endereços (slugs) que ESTA aba acabou de trocar. Depois de salvar, o tempo real e a invalidação refazem a consulta
 * do endereço antigo, que agora devolve 404; durante a navegação para o endereço novo a tela não deve piscar
 * "Curso não encontrado". Vale por poucos segundos.
 */
const RENAMED_TTL_MS = 15_000
const renamed = new Map<string, number>()

export function markRenamed(oldSlug: string): void {
    renamed.set(oldSlug, Date.now() + RENAMED_TTL_MS)
}

export function isRecentlyRenamed(slug: string): boolean {
    const until = renamed.get(slug)
    if (until === undefined) return false
    if (until < Date.now()) {
        renamed.delete(slug)
        return false
    }
    return true
}

/** Só para testes: esquece os endereços trocados. */
export function clearRenamed(): void {
    renamed.clear()
}
