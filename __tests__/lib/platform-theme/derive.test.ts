import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PLATFORM_PRIMARY, derivePlatformTheme, platformThemeCss, platformThemeVars } from '@/lib/platform-theme/derive'
import { contrastRatio } from '@/lib/zaturno/whitelabel'
import { PLATFORM_PRIMARY } from '@/lib/companies/theme'

/** Cores amostradas da tela de referência do login (image.png da ZC-3). */
const REFERENCE = { neon: '#29FA94', fundo: '#050E15', campo: '#0B161A', borda: '#1E282E', texto: '#F5F7F6', textoSecundario: '#8F9AA0' }

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** Distância por canal (0–255): a maior diferença entre as duas cores. */
const distance = (a: string, b: string) => Math.max(...rgb(a).map((value, i) => Math.abs(value - rgb(b)[i]!)))

describe('tema da plataforma a partir da cor primária', () => {
  it('a cor de fábrica é o neon da referência e reproduz as cores da tela de entrada', () => {
    expect(DEFAULT_PLATFORM_PRIMARY).toBe(REFERENCE.neon)
    const theme = derivePlatformTheme(null)
    expect(theme.brand.dark.bold).toBe(REFERENCE.neon)
    expect(distance(theme.neutrals['elevation-surface'].dark, REFERENCE.fundo)).toBeLessThanOrEqual(6)
    expect(distance(theme.neutrals['elevation-surface-raised'].dark, REFERENCE.campo)).toBeLessThanOrEqual(6)
    expect(distance(theme.neutrals.border.dark, REFERENCE.borda)).toBeLessThanOrEqual(8)
    expect(distance(theme.neutrals.text.dark, REFERENCE.texto)).toBeLessThanOrEqual(6)
    expect(distance(theme.neutrals['text-subtlest'].dark, REFERENCE.textoSecundario)).toBeLessThanOrEqual(16)
  })

  it('contraste: texto escuro sobre o neon e branco sobre o destaque do claro com 4,5:1 ou mais', () => {
    for (const primary of [null, '#E53935', '#FFEB3B', '#111111', '#2196F3', '#FFFFFF']) {
      const theme = derivePlatformTheme(primary)
      expect(contrastRatio(theme.brand.dark.bold, theme.neutrals['text-inverse'].dark), `${primary} escuro`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(theme.brand.light.bold, '#FFFFFF'), `${primary} claro`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(theme.neutrals.text.dark, theme.neutrals['elevation-surface'].dark)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(theme.neutrals['text-subtlest'].dark, theme.neutrals['elevation-surface-raised'].dark)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(theme.neutrals['text-subtlest'].light, theme.neutrals['elevation-surface'].light)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('cor muito escura no Escuro: o destaque clareia e a cor conta como ajustada', () => {
    const theme = derivePlatformTheme('#0A2E1A')
    expect(theme.adjusted).toBe(true)
    expect(theme.brand.dark.bold).not.toBe('#0A2E1A')
  })

  it('neon (muito claro): hovered e pressed do Escuro escurecem, sem virar branco', () => {
    const { dark } = derivePlatformTheme(null).brand
    expect(dark['bold-hovered']).not.toBe('#FFFFFF')
    expect(contrastRatio(dark['bold-pressed'], '#FFFFFF')).toBeGreaterThan(contrastRatio(dark.bold, '#FFFFFF'))
  })

  it('cor inválida cai na de fábrica; os neutros andam com a matiz da primária', () => {
    expect(derivePlatformTheme('verde').primary).toBe(DEFAULT_PLATFORM_PRIMARY)
    expect(derivePlatformTheme('#e53935').primary).toBe('#E53935')
    expect(derivePlatformTheme('#E53935').neutrals['elevation-surface'].dark).not.toBe(derivePlatformTheme(null).neutrals['elevation-surface'].dark)
    // Primária cinza: neutros e painel cinza (sem matiz inventada).
    const [r, g, b] = rgb(derivePlatformTheme('#777777').panel.bg)
    expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(2)
  })

  it('CSS injetado: só variáveis --zt-* e --chart-* com hex, em :root:root', () => {
    const css = platformThemeCss(derivePlatformTheme('#2196F3'))
    expect(css.startsWith(':root:root {')).toBe(true)
    const declarations = css.slice(css.indexOf('{') + 1, css.lastIndexOf('}')).split(';').map((item) => item.trim()).filter(Boolean)
    expect(declarations.length).toBeGreaterThan(40)
    for (const declaration of declarations) expect(declaration).toMatch(/^--(zt-[a-z-]+|chart-[1-6]): #[0-9A-Fa-f]{6}$/)
  })

  it('o padrão de crm.css e dos gráficos é exatamente o tema da cor de fábrica', () => {
    const crm = readFileSync(join(process.cwd(), 'src/styles/zaturno/crm.css'), 'utf8')
    const globals = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
    for (const [name, hex] of Object.entries(platformThemeVars(derivePlatformTheme(null)))) {
      const source = name.startsWith('--chart') ? globals : crm
      expect(source.toLowerCase(), name).toContain(`${name}: ${hex.toLowerCase()};`)
    }
    expect(PLATFORM_PRIMARY).toBe(derivePlatformTheme(null).brand.light.bold)
  })
})
