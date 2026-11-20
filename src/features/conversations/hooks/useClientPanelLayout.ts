"use client"

import { useCallback, useState, type RefObject } from "react"
import { useElementWidth } from "@/hooks/useElementWidth"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { canDockPanel, clampPanelWidth, PANEL_DEFAULT_WIDTH, PANEL_DEFAULT_WIDTH_XL, panelWidthBounds, type WidthBounds } from "../utils/client-panel-width"

/** A partir daqui o painel do cliente pode virar coluna e a lista recolhe; abaixo, modal. */
export const CLIENT_PANEL_DOCK_QUERY = "(min-width: 1024px)"
export const CLIENT_PANEL_XL_QUERY = "(min-width: 1280px)"

export interface ClientPanelSize {
    width: number
    bounds: WidthBounds
    onWidthChange: (width: number) => void
    onResetWidth: () => void
}

/**
 * Formato e largura do painel do cliente (GO-DEV-900). Coluna só com tela ≥1024px E área (conversa +
 * painel) que comporta as duas mínimas; senão modal. `docked = null` enquanto a largura é
 * desconhecida (hidratação). A largura arrastada vale enquanto o painel está aberto (inclusive ao
 * trocar de conversa) e volta à inicial quando ele fecha; é sempre reajustada aos limites atuais.
 */
export function useClientPanelLayout(areaRef: RefObject<HTMLElement | null>, panelOpen: boolean): { docked: boolean | null; size: ClientPanelSize } {
    const wide = useMediaQuery(CLIENT_PANEL_DOCK_QUERY)
    const xl = useMediaQuery(CLIENT_PANEL_XL_QUERY)
    const areaWidth = useElementWidth(areaRef)
    const [chosen, setChosen] = useState<number | null>(null)
    if (!panelOpen && chosen !== null) setChosen(null)

    const docked = wide === null || areaWidth === null ? null : wide && canDockPanel(areaWidth)
    const area = areaWidth ?? 0
    const initial = xl ? PANEL_DEFAULT_WIDTH_XL : PANEL_DEFAULT_WIDTH
    const onResetWidth = useCallback(() => setChosen(null), [])
    return {
        docked,
        size: {
            width: clampPanelWidth(chosen ?? initial, area),
            bounds: panelWidthBounds(area),
            onWidthChange: setChosen,
            onResetWidth,
        },
    }
}
