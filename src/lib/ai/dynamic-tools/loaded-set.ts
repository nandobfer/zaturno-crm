import type { LoadedTool } from "./types"

/**
 * Conjunto de ferramentas carregadas de uma conversa (funções puras). A ordem do array é a de carga e nunca muda:
 * só se acrescenta no fim (dentro do turno) e só se remove na revalidação ou no LRU (entre turnos).
 */

/** Tira o que deixou de ser permitido (perfil, desligada, servidor) e repetidos, mantendo a ordem. */
export function revalidateLoaded(persisted: readonly LoadedTool[], allowed: ReadonlySet<string>): { loaded: LoadedTool[]; dropped: number } {
    const seen = new Set<string>()
    const loaded: LoadedTool[] = []
    for (const item of persisted) {
        if (!item || typeof item.name !== "string" || seen.has(item.name) || !allowed.has(item.name)) continue
        seen.add(item.name)
        loaded.push({ name: item.name, lastUsedAt: item.lastUsedAt instanceof Date ? item.lastUsedAt : new Date(item.lastUsedAt ?? 0) })
    }
    return { loaded, dropped: persisted.length - loaded.length }
}

/** Acrescenta no fim, sem repetir; o que já estava fica no lugar. */
export function appendLoaded(list: readonly LoadedTool[], names: readonly string[], now: Date): LoadedTool[] {
    const next = [...list]
    const present = new Set(next.map((item) => item.name))
    for (const name of names) {
        if (present.has(name)) continue
        present.add(name)
        next.push({ name, lastUsedAt: now })
    }
    return next
}

/** Marca o uso (para o LRU) sem mexer na ordem. */
export function markUsed(list: readonly LoadedTool[], name: string, now: Date): LoadedTool[] {
    return list.map((item) => (item.name === name ? { name, lastUsedAt: now } : item))
}

/**
 * Teto com LRU: descarta as de uso mais antigo (empate: a carregada antes) e mantém a ordem relativa do resto.
 * Só para gravar no fim do turno — dentro do turno a lista só cresce.
 */
export function trimLru(list: readonly LoadedTool[], cap: number): LoadedTool[] {
    if (list.length <= cap) return [...list]
    const excess = list.length - Math.max(0, cap)
    const victims = new Set(
        list
            .map((item, index) => ({ index, at: item.lastUsedAt.getTime() }))
            .sort((a, b) => a.at - b.at || a.index - b.index)
            .slice(0, excess)
            .map((item) => item.index),
    )
    return list.filter((_, index) => !victims.has(index))
}
