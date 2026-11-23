import type { GuideAction, GuideContent, GuideStep } from "@/features/guides/schemas"
import { guideContentSchema } from "@/features/guides/schemas"
import { newNonce } from "@/features/guides/utils/selection-bridge"

/** Valores novos do editor de guias (ZC-24). */
export function newStep(): GuideStep {
    return { id: newNonce(), titulo: "", texto: "", alvos: [], pularSemAlvo: false, acoes: [] }
}

export function newAction(): GuideAction {
    return { rotulo: "", destino: "", complemento: "" }
}

/** Mesmo conteúdo da vigente depois do schema (o servidor recusa publicar igual). */
export function sameGuideContent(a: GuideContent | null | undefined, b: GuideContent | null | undefined): boolean {
    if (!a || !b) return false
    const left = guideContentSchema.safeParse(a)
    const right = guideContentSchema.safeParse(b)
    return left.success && right.success && JSON.stringify(left.data) === JSON.stringify(right.data)
}
