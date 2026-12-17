import { createHash } from "node:crypto"
import type { IAssistantPromptState } from "@/lib/db/models/Assistant"

/**
 * Estabilidade do começo do prompt (ZC-91, cache de prompt). As instruções e a lista de ferramentas são comparadas com as
 * do turno anterior por HASH de cada componente (nunca o texto): o que mudou vai para a métrica do turno como motivo
 * (`empresa`, `memorias`…). O bloco de memórias fica congelado na conversa e só é relido no 1º turno, no corte do
 * histórico ou na troca de empresa — a memória gravada no meio da conversa já está no histórico.
 */

export const PROMPT_COMPONENTS = ["base", "empresa", "memorias", "skills", "catalogo", "ferramentas"] as const
export type PromptComponent = (typeof PROMPT_COMPONENTS)[number]

export const hashOf = (text: string) => createHash("sha256").update(text).digest("hex")

export function promptHashes(components: Record<PromptComponent, string>): Record<PromptComponent, string> {
    return Object.fromEntries(PROMPT_COMPONENTS.map((key) => [key, hashOf(components[key])])) as Record<PromptComponent, string>
}

export interface PromptChange {
    instrucoesMudaram: boolean
    ferramentasMudaram: boolean
    /** Componentes que mudaram; `primeiro-turno` quando não há estado anterior. */
    motivosMudanca: string[]
}

export function comparePromptState(previous: IAssistantPromptState | null | undefined, hashes: Record<PromptComponent, string>): PromptChange {
    if (!previous?.hashes) return { instrucoesMudaram: false, ferramentasMudaram: false, motivosMudanca: ["primeiro-turno"] }
    const changed = PROMPT_COMPONENTS.filter((key) => previous.hashes[key] !== hashes[key])
    return { instrucoesMudaram: changed.some((key) => key !== "ferramentas"), ferramentasMudaram: changed.includes("ferramentas"), motivosMudanca: changed }
}

/**
 * Relê as memórias? Só sem bloco congelado, quando a última leitura falhou sem cache (`memoryOk: false`), na troca de
 * empresa ou quando o histórico foi cortado neste turno.
 */
export function shouldReloadMemories(previous: IAssistantPromptState | null | undefined, companyId: string | null, historyCut: boolean): boolean {
    if (!previous || typeof previous.memoryBlock !== "string" || previous.memoryOk === false) return true
    return historyCut || (previous.memoryCompanyId ?? null) !== companyId
}

/**
 * Bloco de memórias a congelar a partir de uma leitura. Leitura boa (ao vivo ou do cache do Engramind) congela. Falha
 * sem cache (`source: "none"`) não congela a ausência: mantém o bloco anterior da MESMA empresa (nunca o de outra) e
 * marca `memoryOk: false` para o próximo turno tentar de novo.
 */
export function frozenMemoryOf(previous: IAssistantPromptState | null | undefined, companyId: string | null, read: { block: string; source: "live" | "cache" | "none" }): { memoryBlock: string; memoryOk: boolean } {
    if (read.source !== "none") return { memoryBlock: read.block, memoryOk: true }
    const sameCompany = previous && typeof previous.memoryBlock === "string" && (previous.memoryCompanyId ?? null) === companyId
    return { memoryBlock: sameCompany ? previous.memoryBlock : "", memoryOk: false }
}
