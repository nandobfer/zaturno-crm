import { describe, expect, it } from 'vitest'
import { clampFabPosition, DEFAULT_FAB_POSITION, maximizedPanelOffsets, moveFabByKey, parseFabPosition, positionFromRect, serializeFabPosition } from '@/features/assistant/fab-position'

const VIEWPORT = { width: 1280, height: 800 }

/**
 * Onde o popover expandido fica na janela, pela convenção do floating-ui (`side="top"`, `align="end"`): a base
 * termina `sideOffset` px acima do topo do FAB e a lateral direita sai da borda direita do FAB, empurrada para a
 * esquerda por `alignOffset`.
 */
function maximizedEdges(position: { right: number; bottom: number }, viewport: { width: number; height: number }) {
  const { sideOffset, alignOffset } = maximizedPanelOffsets(position)
  const fabTop = viewport.height - position.bottom - 56
  const fabRight = viewport.width - position.right
  return { bottomGap: viewport.height - (fabTop - sideOffset), rightGap: viewport.width - (fabRight - alignOffset) }
}

describe('posição do FAB do assistente', () => {
  it('expandido: o painel ocupa a janela com 24 px de folga na posição padrão (o cabeçalho nunca sai pelo topo)', () => {
    const edges = maximizedEdges(DEFAULT_FAB_POSITION, VIEWPORT)
    expect(edges).toEqual({ bottomGap: 24, rightGap: 24 })
    // Altura `100vh - 48px` a partir da base: o topo fica a 24 px da borda superior.
    expect(VIEWPORT.height - edges.bottomGap - (VIEWPORT.height - 48)).toBe(24)
  })

  it('expandido: mesma folga com o FAB arrastado para qualquer lugar e em qualquer janela', () => {
    expect(maximizedEdges({ right: 300, bottom: 400 }, VIEWPORT)).toEqual({ bottomGap: 24, rightGap: 24 })
    expect(maximizedEdges({ right: 16, bottom: 600 }, { width: 900, height: 700 })).toEqual({ bottomGap: 24, rightGap: 24 })
  })

  it('nasce no canto inferior direito', () => {
    expect(DEFAULT_FAB_POSITION).toEqual({ right: 24, bottom: 24 })
  })

  it('nunca sai da janela (inclusive quando a janela encolhe)', () => {
    expect(clampFabPosition({ right: -50, bottom: 5000 }, VIEWPORT)).toEqual({ right: 16, bottom: 800 - 56 - 16 })
    expect(clampFabPosition({ right: 1000, bottom: 600 }, { width: 400, height: 500 })).toEqual({ right: 400 - 56 - 16, bottom: 500 - 56 - 16 })
  })

  it('valor guardado inválido cai no padrão (null); válido volta igual', () => {
    expect(parseFabPosition('lixo')).toBeNull()
    expect(parseFabPosition('{"right":"a","bottom":1}')).toBeNull()
    expect(parseFabPosition(serializeFabPosition({ right: 100.4, bottom: 200.6 }))).toEqual({ right: 100, bottom: 201 })
  })

  it('soltar depois de arrastar: o retângulo vira o deslocamento do canto inferior direito', () => {
    expect(positionFromRect({ left: 944, top: 444, right: 1000, bottom: 500 }, VIEWPORT)).toEqual({ right: 280, bottom: 300 })
  })

  it('soltar ainda com a escala do arraste (1,08) não desloca a posição salva', () => {
    const half = (56 * 1.08) / 2
    expect(positionFromRect({ left: 972 - half, top: 472 - half, right: 972 + half, bottom: 472 + half }, VIEWPORT)).toEqual({ right: 280, bottom: 300 })
  })

  it('setas movem pelo teclado, sem sair da janela; outra tecla não move', () => {
    expect(moveFabByKey({ right: 24, bottom: 24 }, 'ArrowLeft', 16, VIEWPORT)).toEqual({ right: 40, bottom: 24 })
    expect(moveFabByKey({ right: 24, bottom: 24 }, 'ArrowDown', 16, VIEWPORT)).toEqual({ right: 24, bottom: 16 })
    expect(moveFabByKey({ right: 24, bottom: 24 }, 'Enter', 16, VIEWPORT)).toBeNull()
  })
})
