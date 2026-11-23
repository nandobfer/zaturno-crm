import { GUIDE_ATTRIBUTE, guideTargetById } from "../catalog/targets"

/**
 * Resolução dos elementos destacáveis no DOM (ZC-24). Só elementos marcados com `data-guide` contam — o guia e o
 * agente nunca "descobrem" outro elemento. Visível = área maior que zero e nenhum ancestral `hidden`, `aria-hidden`
 * ou `inert`. Alvo escondido (aba, seção ou área do menu fechada, gaveta no celular) é trocado pelo primeiro
 * abridor visível da cadeia do catálogo; quando o alvo aparece, o realce passa para ele.
 */

export type TargetResolution =
    | { id: string; state: "found"; element: HTMLElement }
    | { id: string; state: "opener"; element: HTMLElement; openerId: string }
    | { id: string; state: "missing" }

const selectorOf = (id: string) => `[${GUIDE_ATTRIBUTE}="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id}"]`

export function isVisibleElement(element: Element): boolean {
    if (!(element instanceof HTMLElement)) return false
    if (element.closest("[hidden],[aria-hidden='true'],[inert]")) return false
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
}

export function findVisibleTarget(id: string, root: ParentNode = document): HTMLElement | null {
    for (const element of root.querySelectorAll<HTMLElement>(selectorOf(id))) if (isVisibleElement(element)) return element
    return null
}

/** Alvo visível, ou o primeiro abridor visível da cadeia, ou ausente. */
export function resolveTarget(id: string, root: ParentNode = document): TargetResolution {
    const element = findVisibleTarget(id, root)
    if (element) return { id, state: "found", element }
    const seen = new Set<string>([id])
    let opener = guideTargetById(id)?.abridor
    while (opener && !seen.has(opener)) {
        seen.add(opener)
        const openerElement = findVisibleTarget(opener, root)
        if (openerElement) return { id, state: "opener", element: openerElement, openerId: opener }
        opener = guideTargetById(opener)?.abridor
    }
    return { id, state: "missing" }
}

/** Ids `data-guide` visíveis agora (contexto da tela enviado ao assistente). */
export function visibleGuideIds(root: ParentNode = document, limit = 150): string[] {
    const ids = new Set<string>()
    for (const element of root.querySelectorAll<HTMLElement>(`[${GUIDE_ATTRIBUTE}]`)) {
        const id = element.getAttribute(GUIDE_ATTRIBUTE)
        if (id && !ids.has(id) && isVisibleElement(element)) ids.add(id)
        if (ids.size >= limit) break
    }
    return [...ids]
}

/**
 * Espera curta pelos alvos (lista virtualizada, render tardio): resolve quando todos têm elemento (alvo ou abridor)
 * ou quando o tempo acaba. Cancela pelo `signal`.
 */
export function waitForTargets(ids: readonly string[], timeoutMs: number, signal?: AbortSignal): Promise<TargetResolution[]> {
    const resolveAll = () => ids.map((id) => resolveTarget(id))
    const first = resolveAll()
    if (first.every((item) => item.state !== "missing") || typeof MutationObserver === "undefined") return Promise.resolve(first)
    return new Promise((resolve) => {
        let done = false
        const finish = () => {
            if (done) return
            done = true
            observer.disconnect()
            clearTimeout(timer)
            resolve(resolveAll())
        }
        const observer = new MutationObserver(() => {
            if (resolveAll().every((item) => item.state !== "missing")) finish()
        })
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "inert", "class", "style", GUIDE_ATTRIBUTE] })
        const timer = setTimeout(finish, timeoutMs)
        signal?.addEventListener("abort", finish, { once: true })
    })
}
