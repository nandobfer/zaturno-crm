"use client"

import { createContext, useContext } from "react"

/**
 * Abaixo de `xl` não há espaço para a coluna de logs ao lado do formulário: o botão do cabeçalho
 * abre os logs na janela (`IntegrationDebugDialog`), a mesma da lista de integrações.
 */
export const DEBUG_DIALOG_MEDIA_QUERY = "(max-width: 1279px)"

export interface IntegrationDebugToggle {
    /** Modo debug salvo na integração (`data.debugMode`): sem ele, o botão fica desabilitado. */
    available: boolean
    open: boolean
    toggle: () => void
    /** `id` da coluna de logs, alvo do `aria-controls` do botão; ausente quando a coluna não está aberta (janela, fechada). */
    panelId?: string
}

const IntegrationDebugToggleContext = createContext<IntegrationDebugToggle | null>(null)

export const IntegrationDebugToggleProvider = IntegrationDebugToggleContext.Provider

/** Abrir/fechar dos logs da integração; `null` fora do editor da integração. */
export function useIntegrationDebugToggle(): IntegrationDebugToggle | null {
    return useContext(IntegrationDebugToggleContext)
}
