import type { AssistantFileRef, AssistantPart, AssistantStepPart } from "./types"

/**
 * Agrupamento de renderização das partes da resposta (ZC-25): passos seguidos SEM confirmação viram um bloco de
 * atividade (uma linha só na tela); o passo com confirmação continua como card e quebra o bloco. O formato gravado
 * (`parts`) não muda, então o histórico aparece igual.
 */

export type AssistantSegment =
    | { kind: "text"; key: string; text: string }
    | { kind: "activity"; key: string; steps: AssistantStepPart[] }
    | { kind: "confirmation"; key: string; step: AssistantStepPart }
    | { kind: "file"; key: string; step: AssistantStepPart; file: AssistantFileRef }

export function groupAssistantParts(parts: readonly AssistantPart[]): AssistantSegment[] {
    const segments: AssistantSegment[] = []
    parts.forEach((part, index) => {
        if (part.type === "text") {
            segments.push({ kind: "text", key: `text-${index}`, text: part.text })
            return
        }
        if (part.confirmation) {
            segments.push({ kind: "confirmation", key: part.id, step: part })
            return
        }
        const last = segments.at(-1)
        if (last?.kind === "activity") last.steps.push(part)
        else segments.push({ kind: "activity", key: part.id, steps: [part] })
        // Arquivo gerado (relatório em PDF ou planilha): o passo continua na linha de atividade e o cartão vem logo depois.
        if (part.arquivo) segments.push({ kind: "file", key: `file-${part.id}`, step: part, file: part.arquivo })
    })
    return segments
}

export interface ActivitySummary {
    /** Passo atual: o último do bloco. */
    current: AssistantStepPart
    count: number
    /** Código da falha mais recente do bloco (continua visível depois que outros passos dão certo). */
    failureCode: string | null
}

export function summarizeActivity(steps: readonly AssistantStepPart[]): ActivitySummary {
    const failed = steps.findLast((step) => step.state === "error")
    return { current: steps.at(-1)!, count: steps.length, failureCode: failed ? (failed.errorCode ?? "generic") : null }
}
