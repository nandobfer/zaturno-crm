import type { GuideStep } from "../schemas"
import { GUIDE_AGENT_VARIABLE } from "../constants"

/** Regras puras do tocador de guias (ZC-24). */

/** Passo exibido: sem "pular", sem elementos, ou com ao menos um elemento (ou o abridor dele) na tela. */
export function isStepShown(step: Pick<GuideStep, "alvos" | "pularSemAlvo">, resolvable: (id: string) => boolean): boolean {
    if (!step.pularSemAlvo || step.alvos.length === 0) return true
    return step.alvos.some(resolvable)
}

export function nextShown(shown: readonly boolean[], from: number): number | null {
    for (let index = from + 1; index < shown.length; index++) if (shown[index]) return index
    return null
}

export function previousShown(shown: readonly boolean[], from: number): number | null {
    for (let index = from - 1; index >= 0; index--) if (shown[index]) return index
    return null
}

export function firstShown(shown: readonly boolean[], from = 0): number | null {
    for (let index = from; index < shown.length; index++) if (shown[index]) return index
    return null
}

/** "2 de 5": posição entre os passos exibidos. */
export function progressOf(shown: readonly boolean[], current: number): { position: number; total: number } {
    const total = shown.filter(Boolean).length
    const position = shown.slice(0, current + 1).filter(Boolean).length
    return { position: Math.max(position, 1), total: Math.max(total, 1) }
}

/** Texto na voz do agente: `{{agente}}` vira o nome configurado. */
export function withAgentName(text: string, agentName: string): string {
    return text.split(GUIDE_AGENT_VARIABLE).join(agentName)
}
