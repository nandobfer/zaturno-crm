"use client"

import { createContext, useContext } from "react"

/**
 * Abre o seletor "Visualizar como" do cabeçalho. A casca (`AppShell`) fornece a função só para
 * quem pode simular (administrador real); fora da casca ou para os demais, `null`.
 */
export const SwitchViewContext = createContext<(() => void) | null>(null)

export function useSwitchView(): (() => void) | null {
    return useContext(SwitchViewContext)
}
