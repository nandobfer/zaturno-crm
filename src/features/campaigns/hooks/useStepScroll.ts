"use client"

import { useCallback, useEffect, useRef } from "react"
import { useReducedMotion } from "framer-motion"
import type { FocusTarget } from "./useCampaignWizard"

const FOCUSABLE = "input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])"

/** Elemento `[data-field]` do campo (ou do campo pai: `agenda.janela.ate` → `agenda`). */
export function findFieldElement(root: ParentNode, field: string): HTMLElement | null {
    const candidates = Array.from(root.querySelectorAll<HTMLElement>("[data-field]"))
    const match = (name: string) => field === name || field.startsWith(`${name}.`)
    return candidates.filter((element) => match(element.dataset.field ?? "")).sort((a, b) => (b.dataset.field ?? "").length - (a.dataset.field ?? "").length)[0] ?? null
}

/**
 * Rolagem do assistente: ao trocar de etapa (Próximo, Voltar ou stepper) a página volta ao topo da
 * etapa (o stepper, quando ele já saiu da tela); vindo de uma linha de "Antes de submeter", depois da
 * troca animada o campo pendente é centralizado e recebe o foco.
 */
export function useStepScroll(stepIndex: number, focus: FocusTarget | null) {
    const anchorRef = useRef<HTMLDivElement>(null)
    const regionRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const mounted = useRef(false)
    const handled = useRef<number | null>(null)

    useEffect(() => {
        if (!mounted.current) {
            mounted.current = true
            return
        }
        const anchor = anchorRef.current
        if (!anchor || typeof anchor.scrollIntoView !== "function") return
        if (anchor.getBoundingClientRect().top < 0) anchor.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" })
    }, [stepIndex, reduceMotion])

    /** Chamado quando a etapa termina de entrar. */
    const onStepShown = useCallback(() => {
        if (!focus || handled.current === focus.key || !regionRef.current) return
        handled.current = focus.key
        const element = findFieldElement(regionRef.current, focus.field)
        if (!element) return
        element.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "auto" : "smooth" })
        const target = element.matches(FOCUSABLE) ? element : element.querySelector<HTMLElement>(FOCUSABLE)
        target?.focus({ preventScroll: true })
    }, [focus, reduceMotion])

    return { anchorRef, regionRef, onStepShown }
}
