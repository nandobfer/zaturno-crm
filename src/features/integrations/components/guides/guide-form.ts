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

/** Chave estável de um conteúdo (chaves ordenadas): compara o formulário com o que veio do servidor. */
export function contentKey(value: unknown): string {
    const sort = (item: unknown): unknown =>
        Array.isArray(item) ? item.map(sort) : item && typeof item === "object" ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, sort((item as Record<string, unknown>)[key])])) : item
    return JSON.stringify(sort(value ?? null))
}

/** Mesmo conteúdo da vigente depois do schema (o servidor recusa publicar igual). */
export function sameGuideContent(a: GuideContent | null | undefined, b: GuideContent | null | undefined): boolean {
    if (!a || !b) return false
    const left = guideContentSchema.safeParse(a)
    const right = guideContentSchema.safeParse(b)
    return left.success && right.success && JSON.stringify(left.data) === JSON.stringify(right.data)
}
