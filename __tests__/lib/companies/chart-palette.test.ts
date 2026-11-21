import { describe, expect, it } from 'vitest'
import { brandChartPalette, chartPaletteStyle, companyChartStyle } from '@/lib/companies/chart-palette'
import { derivePlatformTheme, platformThemeCss } from '@/lib/platform-theme/derive'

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
    expect(brandChartPalette({ primaria: 'azul' })[0]).toBe('#00844a')
  })

  it('variáveis CSS só com cores #rrggbb (sem injeção)', () => {
    expect(chartPaletteStyle(['#ff0000', 'red;}body{', '#00ff00'])).toEqual({ '--chart-1': '#ff0000', '--chart-2': '#00ff00' })
  })

  it('dashboard de empresa sem cor válida não fixa --chart-*: herda a paleta do tema salvo da plataforma', () => {
    expect(companyChartStyle({ primaria: 'azul' })).toEqual({})
    expect(companyChartStyle(null)).toEqual({})
    // O <html> recebe a paleta da cor salva na integração Tema (não a do verde de fábrica).
    const saved = derivePlatformTheme('#E53935')
    expect(platformThemeCss(saved)).toContain(`--chart-1: ${saved.chart[0]};`)
    expect(saved.chart[0]).not.toBe(derivePlatformTheme(null).chart[0])
  })

  it('dashboard de empresa com cor: a paleta da empresa no contêiner', () => {
    expect(companyChartStyle({ primaria: '#0B57C4' })).toMatchObject({ '--chart-1': '#0b57c4' })
  })
})
