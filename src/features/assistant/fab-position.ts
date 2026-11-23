import { ASSISTANT_FAB_MARGIN, ASSISTANT_FAB_SIZE } from "./constants"

/**
 * Posição do FAB do assistente (módulo PURO): deslocamento do canto INFERIOR DIREITO da janela, em px. Guardada
 * por navegador (`localStorage`); valor inválido cai no padrão; sempre limitada à janela (nunca some da tela).
 */

export interface FabPosition {
    right: number
    bottom: number
}

export const DEFAULT_FAB_POSITION: FabPosition = { right: 24, bottom: 24 }

export function clampFabPosition(position: FabPosition, viewport: { width: number; height: number }, size = ASSISTANT_FAB_SIZE, margin = ASSISTANT_FAB_MARGIN): FabPosition {
    const maxRight = Math.max(margin, viewport.width - size - margin)
    const maxBottom = Math.max(margin, viewport.height - size - margin)
    const clamp = (value: number, max: number) => Math.round(Math.min(max, Math.max(margin, Number.isFinite(value) ? value : margin)))
    return { right: clamp(position.right, maxRight), bottom: clamp(position.bottom, maxBottom) }
}

export function parseFabPosition(raw: string): FabPosition | null {
    try {
        const value = JSON.parse(raw) as Partial<FabPosition> | null
        if (!value || typeof value.right !== "number" || typeof value.bottom !== "number" || !Number.isFinite(value.right) || !Number.isFinite(value.bottom)) return null
        return { right: value.right, bottom: value.bottom }
    } catch {
        return null
    }
}

export const serializeFabPosition = (position: FabPosition) => JSON.stringify({ right: Math.round(position.right), bottom: Math.round(position.bottom) })

/**
 * Posição depois de soltar: o retângulo do botão na janela vira o deslocamento do canto inferior direito. Mede pelo
 * CENTRO do retângulo (menos meio botão), para a escala do arraste (`whileDrag`) não deslocar a posição salva.
 */
export function positionFromRect(rect: { left: number; top: number; right: number; bottom: number }, viewport: { width: number; height: number }, size = ASSISTANT_FAB_SIZE): FabPosition {
    const centerX = (rect.left + rect.right) / 2
    const centerY = (rect.top + rect.bottom) / 2
    return clampFabPosition({ right: viewport.width - centerX - size / 2, bottom: viewport.height - centerY - size / 2 }, viewport, size)
}

/** Setas do teclado movem o FAB (`step` px). */
export function moveFabByKey(position: FabPosition, key: string, step: number, viewport: { width: number; height: number }): FabPosition | null {
    const delta: Record<string, Partial<FabPosition>> = {
        ArrowLeft: { right: position.right + step },
        ArrowRight: { right: position.right - step },
        ArrowUp: { bottom: position.bottom + step },
        ArrowDown: { bottom: position.bottom - step },
    }
    const change = delta[key]
    return change ? clampFabPosition({ ...position, ...change }, viewport) : null
}
