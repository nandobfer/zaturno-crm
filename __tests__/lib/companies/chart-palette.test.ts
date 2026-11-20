import { describe, expect, it } from 'vitest'
import { brandChartPalette, chartPaletteStyle } from '@/lib/companies/chart-palette'

const HEX = /^#[0-9a-f]{6}$/

describe('paleta dos gráficos', () => {
  it('gerada da marca: seis cores distintas, começando pela cor da empresa', () => {
    const palette = brandChartPalette({ primaria: '#0B57C4' })
    expect(palette).toHaveLength(6)
    expect(palette[0]).toBe('#0b57c4')
    expect(palette.every((color) => HEX.test(color))).toBe(true)
    expect(new Set(palette).size).toBe(6)
  })

  it('marca inválida cai na paleta da plataforma', () => {
    expect(brandChartPalette({ primaria: 'azul' })[0]).toBe('#233362')
  })

  it('variáveis CSS só com cores #rrggbb (sem injeção)', () => {
    expect(chartPaletteStyle(['#ff0000', 'red;}body{', '#00ff00'])).toEqual({ '--chart-1': '#ff0000', '--chart-2': '#00ff00' })
  })
})
