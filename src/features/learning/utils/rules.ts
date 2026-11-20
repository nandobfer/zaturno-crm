/** Regras de exclusão e capa (módulo PURO). */

/** Excluir só é permitido com o item em rascunho ou sem ninguém com progresso. */
export function canDeleteItem(status: string, hasProgress: boolean): boolean {
    return status === "rascunho" || !hasProgress
}

export interface CoverSource {
    capa: { key: string } | null
    firstPublishedLessonCoverKey: string | null
}

/** Capa efetiva do curso: a enviada ou, sem ela, a da primeira aula publicada (`null` = capa neutra). */
export function effectiveCourseCoverKey(source: CoverSource): string | null {
    return source.capa?.key ?? source.firstPublishedLessonCoverKey ?? null
}

/** Reordenação: a lista enviada precisa conter exatamente os mesmos ids da lista atual. */
export function sameIdSet(current: readonly string[], requested: readonly string[]): boolean {
    if (current.length !== requested.length) return false
    const set = new Set(current)
    return requested.every((id) => set.has(id)) && new Set(requested).size === requested.length
}
