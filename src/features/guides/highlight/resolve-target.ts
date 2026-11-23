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

/** Marca das camadas do próprio realce e do painel do guia: mudanças dentro delas não disparam nova busca. */
export const GUIDE_OVERLAY_ATTRIBUTE = "data-guide-overlay"

/**
 * Só mudanças estruturais trocam QUAL elemento é realçado (nó entrou/saiu, aba/seção abriu ou fechou, marca trocada).
 * `style` e `class` ficam de fora de propósito: as animações infinitas do Framer Motion (halo do botão do assistente,
 * pulso do realce) mudam `style` a cada quadro, e observá-las fazia a busca ser cancelada e remarcada para sempre. A
 * posição não depende disto: é relida a cada quadro por `useHighlightTargets`.
 */
export const STRUCTURE_ATTRIBUTES = ["hidden", "aria-hidden", "inert", "data-state", GUIDE_ATTRIBUTE] as const

const insideOverlay = (node: Node) => {
    const element = node instanceof Element ? node : node.parentElement
    return Boolean(element?.closest(`[${GUIDE_OVERLAY_ATTRIBUTE}]`))
}

/** Observa mudanças estruturais do `body`, ignorando as que acontecem dentro das camadas do realce. */
export function observeStructure(onChange: () => void): () => void {
    if (typeof MutationObserver === "undefined") return () => {}
    const observer = new MutationObserver((records) => {
        if (records.some((record) => !insideOverlay(record.target))) onChange()
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: [...STRUCTURE_ATTRIBUTES] })
    return () => observer.disconnect()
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
            stop()
            clearTimeout(timer)
            resolve(resolveAll())
        }
        // O MutationObserver já entrega as mudanças em lote (uma chamada por tarefa); só as estruturais contam.
        const stop = observeStructure(() => {
            if (resolveAll().every((item) => item.state !== "missing")) finish()
        })
        const timer = setTimeout(finish, timeoutMs)
        signal?.addEventListener("abort", finish, { once: true })
    })
}
