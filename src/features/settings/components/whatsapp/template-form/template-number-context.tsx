"use client"

import { createContext, useContext } from "react"

/** Número cujos templates o formulário edita (ZC-37); `null` = o único ativo da empresa. Lido pelo upload da mídia. */
const TemplateNumberContext = createContext<string | null>(null)

export const TemplateNumberProvider = TemplateNumberContext.Provider

export function useTemplateNumberId(): string | null {
    return useContext(TemplateNumberContext)
}
