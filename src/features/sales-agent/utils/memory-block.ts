/**
 * Bloco das memórias do contato do Simulador (em memória, nada vai ao Engramind) no mesmo formato de
 * linha do contexto `tagged` do Engramind (`#id: texto`), para o agente usar os ids igual ao atendimento
 * real. Módulo puro.
 */
export function formatSimulatedContactBlock(items: ReadonlyArray<{ id: string; texto: string }>): string {
    return items
        .filter((item) => item.texto.trim())
        .map((item) => `#${item.id}: ${item.texto.trim().replace(/\s*\n\s*/g, " ")}`)
        .join("\n")
}
