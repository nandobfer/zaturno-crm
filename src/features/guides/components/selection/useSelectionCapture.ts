"use client"

import { useEffect, useRef, useState } from "react"
import { GUIDE_ATTRIBUTE } from "../../catalog/targets"

const TOOLBAR_SELECTOR = "[data-guide-toolbar]"

function guideIdOf(target: EventTarget | null): string | null {
    if (!(target instanceof Element) || target.closest(TOOLBAR_SELECTOR)) return null
    return target.closest(`[${GUIDE_ATTRIBUTE}]`)?.getAttribute(GUIDE_ATTRIBUTE) ?? null
}

/**
 * Captura do modo de seleção (ZC-24): na fase de captura, o toque/clique num elemento identificado é consumido
 * (`preventDefault` + `stopPropagation` em `pointerdown`, `mousedown` e `click`, porque abas e menus agem já no
 * `pointerdown`) e vira escolha; o resto da tela segue normal. Devolve o id sob o ponteiro.
 */
export function useSelectionCapture(enabled: boolean, selectable: (id: string) => boolean, onPick: (id: string) => void): string | null {
    const [hovered, setHovered] = useState<string | null>(null)
    const pickRef = useRef(onPick)
    const selectableRef = useRef(selectable)
    useEffect(() => {
        pickRef.current = onPick
        selectableRef.current = selectable
    })

    useEffect(() => {
        if (!enabled) return
        const swallow = (event: Event) => {
            const id = guideIdOf(event.target)
            if (!id) return
            event.preventDefault()
            event.stopPropagation()
            if (event.type === "click" && selectableRef.current(id)) pickRef.current(id)
        }
        const hover = (event: Event) => setHovered(guideIdOf(event.target))
        const types = ["pointerdown", "mousedown", "click"] as const
        types.forEach((type) => document.addEventListener(type, swallow, true))
        document.addEventListener("mouseover", hover, true)
        return () => {
            types.forEach((type) => document.removeEventListener(type, swallow, true))
            document.removeEventListener("mouseover", hover, true)
        }
    }, [enabled])

    return enabled ? hovered : null
}
