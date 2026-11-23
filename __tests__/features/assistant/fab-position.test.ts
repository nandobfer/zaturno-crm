import { describe, expect, it } from 'vitest'
import { clampFabPosition, DEFAULT_FAB_POSITION, moveFabByKey, parseFabPosition, positionFromRect, serializeFabPosition } from '@/features/assistant/fab-position'

const VIEWPORT = { width: 1280, height: 800 }

describe('posição do FAB do assistente', () => {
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
