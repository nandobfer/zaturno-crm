/**
 * Foco no primeiro campo com erro, na ordem da tela (#76): o primeiro `[aria-invalid="true"]` ou
 * grupo `[data-invalid="true"]` dentro de `root`. A tela rola até ele (sem animação para quem pede
 * movimento reduzido). Como o campo pode surgir só depois de uma troca de aba animada, tenta de
 * novo a cada quadro até `attempts`.
 */

const INVALID_SELECTOR = '[aria-invalid="true"], [data-invalid="true"]'
const FOCUSABLE_SELECTOR = 'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

function prefersReducedMotion(): boolean {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** Elemento que recebe o foco: o próprio controle inválido ou, num grupo, o controle inválido/focável dentro dele. */
export function findFirstInvalid(root: ParentNode): HTMLElement | null {
    const first = root.querySelector<HTMLElement>(INVALID_SELECTOR)
    if (!first) return null
    if (first.getAttribute("aria-invalid") === "true") return first
    return first.querySelector<HTMLElement>('[aria-invalid="true"]') ?? first.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? first
}

/** Foca e rola até o primeiro erro; devolve se encontrou. */
export function focusInvalid(root: ParentNode): boolean {
    const target = findFirstInvalid(root)
    if (!target) return false
    if (!target.matches(FOCUSABLE_SELECTOR) && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1")
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" })
    return true
}

/** Tenta focar o primeiro erro a cada quadro (o campo pode aparecer depois da animação da aba). */
export function focusFirstError(root: ParentNode | null | undefined, attempts = 30): void {
    if (!root || typeof window === "undefined") return
    const nextFrame = typeof window.requestAnimationFrame === "function" ? (fn: () => void) => window.requestAnimationFrame(fn) : (fn: () => void) => window.setTimeout(fn, 16)
    let left = attempts
    const run = () => {
        if (focusInvalid(root) || --left <= 0) return
        nextFrame(run)
    }
    nextFrame(run)
}
