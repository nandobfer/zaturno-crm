"use client"

import { useEffect, type RefObject } from "react"

/** Variável CSS lida pelo `<Toaster />` (`src/components/ui/toast.tsx`) como distância do topo. */
export const TOAST_TOP_VAR = "--app-toast-top"
const GAP_PX = 8

/**
 * Faz os avisos (sonner) começarem abaixo da barra superior da casca: mede a borda inferior do
 * topo (faixa "Visualizar como" + cabeçalho) e grava em `--app-toast-top`. Acompanha a faixa que
 * entra, sai ou quebra linha (`ResizeObserver`) e o redimensionamento da janela. Ao desmontar,
 * remove a variável e os avisos voltam à distância padrão (telas sem a casca).
 */
export function useToastTopOffset(topBarRef: RefObject<HTMLElement | null>) {
    useEffect(() => {
        const element = topBarRef.current
        if (!element) return
        const root = document.documentElement
        const update = () => {
            const bottom = Math.max(0, Math.round(element.getBoundingClientRect().bottom))
            root.style.setProperty(TOAST_TOP_VAR, `${bottom + GAP_PX}px`)
        }
        update()
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update)
        observer?.observe(element)
        window.addEventListener("resize", update)
        return () => {
            observer?.disconnect()
            window.removeEventListener("resize", update)
            root.style.removeProperty(TOAST_TOP_VAR)
        }
    }, [topBarRef])
}
