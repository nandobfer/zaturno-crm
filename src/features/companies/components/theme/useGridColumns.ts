"use client"

import { useEffect, useState, type RefObject } from "react"

/** Sem medida (primeira pintura ou ambiente sem layout), a grade usa 8 colunas. */
const DEFAULT_COLUMNS = 8
const MIN_COLUMNS = 4

/** Colunas que cabem na largura do contêiner, para células de `cell` px (botão + espaço); acompanha o redimensionamento. */
export function useGridColumns(ref: RefObject<HTMLElement | null>, cell: number): number {
    const [columns, setColumns] = useState(DEFAULT_COLUMNS)
    useEffect(() => {
        const node = ref.current
        if (!node || typeof ResizeObserver === "undefined") return
        const measure = () => {
            const width = node.clientWidth
            if (width > 0) setColumns(Math.max(MIN_COLUMNS, Math.floor((width + 8) / cell)))
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        return () => observer.disconnect()
    }, [ref, cell])
    return columns
}
