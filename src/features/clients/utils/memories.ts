import { MAX_ACTIVE_MEMORIES, MEMORY_MAX, MEMORY_MIN } from "../schemas"
import { normalizeSearch } from "./search"

/**
 * Regras puras das memórias do cliente (FR-030): 10–160 caracteres, no máximo 8 ativas e sem
 * duplicata (comparação normalizada: sem acento, caixa e espaços extras).
 */

export type MemoryRuleViolation = "tamanho" | "limite" | "duplicada"

export const MEMORY_RULE_MESSAGES: Record<MemoryRuleViolation, string> = {
    tamanho: `A memória precisa ter entre ${MEMORY_MIN} e ${MEMORY_MAX} caracteres`,
    limite: `O cliente já tem ${MAX_ACTIVE_MEMORIES} memórias ativas. Arquive uma antes de adicionar outra.`,
    duplicada: "Já existe uma memória ativa igual para este cliente",
}

export const normalizeMemory = (texto: string) => normalizeSearch(texto).replace(/[.!?;,]+$/g, "")

export function checkNewMemory(texto: string, activeTexts: readonly string[]): MemoryRuleViolation | null {
    const trimmed = texto.trim()
    if (trimmed.length < MEMORY_MIN || trimmed.length > MEMORY_MAX) return "tamanho"
    const normalized = normalizeMemory(trimmed)
    if (activeTexts.some((existing) => normalizeMemory(existing) === normalized)) return "duplicada"
    if (activeTexts.length >= MAX_ACTIVE_MEMORIES) return "limite"
    return null
}
