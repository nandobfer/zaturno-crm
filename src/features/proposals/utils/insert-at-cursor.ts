/** Insere `token` no lugar da seleção do campo e devolve o texto e a nova posição do cursor. */
export function insertAtCursor(text: string, token: string, start: number | null, end: number | null): { text: string; cursor: number } {
    const from = start ?? text.length
    const to = end ?? from
    // A variável dos itens vira a tabela só sozinha na linha: entra em linha própria.
    const block = token === "{{itens}}"
    const before = text.slice(0, from)
    const after = text.slice(to)
    const prefix = block && before && !before.endsWith("\n") ? "\n" : ""
    const suffix = block && after && !after.startsWith("\n") ? "\n" : ""
    const inserted = `${prefix}${token}${suffix}`
    return { text: `${before}${inserted}${after}`, cursor: from + inserted.length }
}
