import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ config: vi.fn() }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import { getIntegrationDef } from '@/lib/integrations/catalog'
import { getGuideWindow, toGuideWindow } from '@/features/guides/services/guide-window'

describe('tamanho da janela do guia (ZC-24)', () => {
  it('a integração Guias tem largura e altura configuráveis, com padrão maior que o painel antigo (360 px)', () => {
    const fields = getIntegrationDef('guides').publicFields
    expect(fields.map((field) => [field.key, field.kind, field.unit, field.defaultValue])).toEqual([
      ['janelaLargura', 'number', 'px', 440],
      ['janelaAltura', 'number', 'px', 560],
    ])
    for (const field of fields) expect(Number(field.defaultValue)).toBeGreaterThan(360)
  })

  it('valores fora dos limites são trazidos para dentro; ausentes ou inválidos viram o padrão', () => {
    expect(toGuideWindow({ janelaLargura: 600, janelaAltura: 700 })).toEqual({ largura: 600, altura: 700 })
    expect(toGuideWindow({ janelaLargura: 10, janelaAltura: 5000 })).toEqual({ largura: 320, altura: 900 })
    expect(toGuideWindow({ janelaLargura: Number.NaN })).toEqual({ largura: 440, altura: 560 })
    expect(toGuideWindow(null)).toEqual({ largura: 440, altura: 560 })
  })

  it('integração ilegível (banco fora do ar) não derruba o guia: valem os padrões', async () => {
    mocks.config.mockRejectedValueOnce(new Error('fora do ar'))
    await expect(getGuideWindow()).resolves.toEqual({ largura: 440, altura: 560 })
    mocks.config.mockResolvedValueOnce({ janelaLargura: 520, janelaAltura: 640 })
    await expect(getGuideWindow()).resolves.toEqual({ largura: 520, altura: 640 })
  })
})
