import type { HighlightRect } from "./useHighlightTargets"

/**
 * Onde fica o painel do passo (ou a legenda do agente), sem cobrir o alvo (ZC-24): ao lado do primeiro alvo quando
 * cabe (abaixo, acima, à direita ou à esquerda, nessa ordem); alvo pequeno demais, sem espaço ou tela estreita →
 * painel fixo no canto inferior que não cobre o alvo (no celular, faixa inferior ou superior).
 */

export interface PanelSize {
    width: number
    height: number
}

export type PanelPlacement = { mode: "anchored"; top: number; left: number } | { mode: "fixed"; corner: "bottom-right" | "bottom-left" | "top-right" | "bottom" | "top" }

const GAP = 14
const MARGIN = 12
const MIN_TARGET = 8

const overlaps = (a: HighlightRect, b: HighlightRect) => a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top

export function panelPlacement(anchor: HighlightRect | null, panel: PanelSize, viewport: { width: number; height: number }, mobile: boolean): PanelPlacement {
    if (mobile) {
        if (!anchor) return { mode: "fixed", corner: "bottom" }
        // Faixa inferior, a menos que o alvo esteja na metade de baixo da tela.
        return { mode: "fixed", corner: anchor.top + anchor.height / 2 > viewport.height / 2 ? "top" : "bottom" }
    }
    const fallback = (): PanelPlacement => {
        if (!anchor) return { mode: "fixed", corner: "bottom-right" }
        const corners = [
            { corner: "bottom-right" as const, rect: { top: viewport.height - panel.height - MARGIN, left: viewport.width - panel.width - MARGIN, ...panel } },
            { corner: "bottom-left" as const, rect: { top: viewport.height - panel.height - MARGIN, left: MARGIN, ...panel } },
            { corner: "top-right" as const, rect: { top: MARGIN, left: viewport.width - panel.width - MARGIN, ...panel } },
        ]
        return { mode: "fixed", corner: (corners.find((item) => !overlaps(item.rect, anchor)) ?? corners[0]!).corner }
    }
    if (!anchor || anchor.width < MIN_TARGET || anchor.height < MIN_TARGET) return fallback()
    const inView = anchor.top + anchor.height > 0 && anchor.top < viewport.height
    if (!inView) return fallback()
    const clampLeft = (left: number) => Math.min(Math.max(left, MARGIN), viewport.width - panel.width - MARGIN)
    const clampTop = (top: number) => Math.min(Math.max(top, MARGIN), viewport.height - panel.height - MARGIN)
    const candidates: { top: number; left: number }[] = [
        { top: anchor.top + anchor.height + GAP, left: clampLeft(anchor.left) },
        { top: anchor.top - panel.height - GAP, left: clampLeft(anchor.left) },
        { top: clampTop(anchor.top), left: anchor.left + anchor.width + GAP },
        { top: clampTop(anchor.top), left: anchor.left - panel.width - GAP },
    ]
    const fits = candidates.find((spot) => spot.top >= MARGIN && spot.left >= MARGIN && spot.top + panel.height <= viewport.height - MARGIN && spot.left + panel.width <= viewport.width - MARGIN && !overlaps({ ...spot, ...panel }, anchor))
    return fits ? { mode: "anchored", ...fits } : fallback()
}
