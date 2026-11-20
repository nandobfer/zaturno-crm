import { describe, expect, it } from 'vitest'
import { canDockPanel, CHAT_MIN_WIDTH, clampPanelWidth, PANEL_MIN_WIDTH, panelWidthBounds } from '@/features/conversations/utils/client-panel-width'

describe('larguras do painel do cliente em coluna (GO-DEV-900)', () => {
  it('mínimas: conversa 420px e painel 320px', () => {
    expect(CHAT_MIN_WIDTH).toBe(420)
    expect(PANEL_MIN_WIDTH).toBe(320)
  })

  it('só vira coluna quando a área comporta as duas mínimas', () => {
    expect(canDockPanel(739)).toBe(false)
    expect(canDockPanel(740)).toBe(true)
  })

  it('limites: mínimo 320 e máximo o que deixa 420 para a conversa', () => {
    expect(panelWidthBounds(1200)).toEqual({ min: 320, max: 780 })
    expect(panelWidthBounds(740)).toEqual({ min: 320, max: 320 })
  })

  it('reajusta abaixo da mínima, acima da máxima e mantém dentro do intervalo', () => {
    expect(clampPanelWidth(100, 1200)).toBe(320)
    expect(clampPanelWidth(2000, 1200)).toBe(780)
    expect(clampPanelWidth(500, 1200)).toBe(500)
  })
})
