"use client"

import { useRef } from "react"
import { CLIENT_PANEL_TITLE_ID } from "../components/client-panel/ClientDockedPanel"

/**
 * Abrir e fechar o painel do cliente pelo cabeçalho da conversa (GO-DEV-900). O nome do contato
 * abre; com o painel já aberto em coluna, só leva o foco até ele. Fechar devolve o foco ao botão
 * do painel no cabeçalho.
 */
export function useClientPanelControls(panelOpen: boolean, docked: boolean | null, onPanelOpenChange: (open: boolean) => void) {
    const panelButtonRef = useRef<HTMLButtonElement>(null)
    const openPanel = () => {
        if (panelOpen && docked) document.getElementById(CLIENT_PANEL_TITLE_ID)?.focus()
        else onPanelOpenChange(true)
    }
    const closePanel = () => {
        onPanelOpenChange(false)
        panelButtonRef.current?.focus()
    }
    return { panelButtonRef, openPanel, closePanel }
}
