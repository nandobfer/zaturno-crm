"use client"

import { useEffect, useState, type RefObject } from "react"

/** Largura interna atual do elemento (`clientWidth`, sem bordas; `ResizeObserver`); `null` até a primeira medição. */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number | null {
    const [width, setWidth] = useState<number | null>(null)
    useEffect(() => {
        const element = ref.current
        if (!element) return
        const measure = () => setWidth(element.clientWidth)
        measure()
        if (typeof ResizeObserver !== "function") return
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [ref])
    return width
}
