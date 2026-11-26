import { NO_CLASS, REPURCHASE_STATUSES, type RepurchaseStatus } from "../constants"
import { classLevel } from "./classify-base"

/**
 * Prévia (PURO): quantos clientes ficam em cada classe e em cada situação de recompra, com a situação
 * atual ao lado e quantos sobem ou descem de classe. Não grava nada.
 */

export interface ClassifiedSnapshot {
    classeId: string | null
    recompra: RepurchaseStatus
}

export interface PreviewCounts {
    classes: Array<{ id: string; atual: number; nova: number }>
    recompra: Array<{ status: RepurchaseStatus; atual: number; nova: number }>
    sobem: number
    descem: number
}

export function previewCounts(input: {
    current: ReadonlyMap<string, ClassifiedSnapshot | null>
    next: ReadonlyMap<string, ClassifiedSnapshot>
    currentClasses: readonly { id: string; notaMin: number }[]
    nextClasses: readonly { id: string; notaMin: number }[]
}): PreviewCounts {
    const ids = new Set([...input.currentClasses.map((item) => item.id), ...input.nextClasses.map((item) => item.id), NO_CLASS])
    const classCount = new Map([...ids].map((id) => [id, { atual: 0, nova: 0 }]))
    const repurchase = new Map(REPURCHASE_STATUSES.map((status) => [status, { atual: 0, nova: 0 }]))
    let sobem = 0
    let descem = 0
    for (const [clientId, next] of input.next) {
        const current = input.current.get(clientId) ?? null
        const currentClass = current?.classeId && input.currentClasses.some((item) => item.id === current.classeId) ? current.classeId : null
        classCount.get(currentClass ?? NO_CLASS)!.atual += 1
        classCount.get(next.classeId ?? NO_CLASS)!.nova += 1
        repurchase.get(current?.recompra ?? "sem_ciclo")!.atual += 1
        repurchase.get(next.recompra)!.nova += 1
        const before = classLevel(currentClass, input.currentClasses)
        const after = classLevel(next.classeId, input.nextClasses)
        if (after > before) sobem += 1
        else if (after < before) descem += 1
    }
    return {
        classes: [...classCount].map(([id, value]) => ({ id, ...value })),
        recompra: [...repurchase].map(([status, value]) => ({ status, ...value })),
        sobem,
        descem,
    }
}
