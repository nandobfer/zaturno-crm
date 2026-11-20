/**
 * Larguras do painel do cliente em coluna ao lado da conversa (GO-DEV-900): o divisor entre os
 * dois respeita as mínimas de cada coluna; sem espaço para as duas mínimas, o painel vira modal.
 */
export const CHAT_MIN_WIDTH = 420
export const PANEL_MIN_WIDTH = 320
export const PANEL_DEFAULT_WIDTH = 380
export const PANEL_DEFAULT_WIDTH_XL = 440
export const RESIZE_STEP = 16
export const RESIZE_STEP_LARGE = 64

export interface WidthBounds {
    min: number
    max: number
}

/** A área (conversa + painel) comporta as duas larguras mínimas. */
export function canDockPanel(areaWidth: number): boolean {
    return areaWidth >= CHAT_MIN_WIDTH + PANEL_MIN_WIDTH
}

/** Limites do painel: no mínimo 320px e no máximo o que deixa 420px para a conversa. */
export function panelWidthBounds(areaWidth: number): WidthBounds {
    return { min: PANEL_MIN_WIDTH, max: Math.max(PANEL_MIN_WIDTH, Math.floor(areaWidth) - CHAT_MIN_WIDTH) }
}

export function clampWidth(width: number, bounds: WidthBounds): number {
    return Math.min(bounds.max, Math.max(bounds.min, Math.round(width)))
}

export function clampPanelWidth(width: number, areaWidth: number): number {
    return clampWidth(width, panelWidthBounds(areaWidth))
}
