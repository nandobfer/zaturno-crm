"use client"

import { useEffect } from "react"
import { formatPageTitle } from "../page-titles"

/**
 * Aba do navegador com o nome do registro nas telas de detalhe ("{Nome} · Zaturno"). Enquanto o dado
 * não chega (`name` vazio), vale o título genérico do `metadata` da rota.
 */
export function useDocumentTitle(name: string | null | undefined): void {
    useEffect(() => {
        const trimmed = name?.trim()
        if (trimmed) document.title = formatPageTitle(trimmed)
    }, [name])
}
