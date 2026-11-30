import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { deriveTheme, themeVars } from '@nandobfer/integracoes/tema'
import { DEFAULT_PLATFORM_PRIMARY, derivePlatformTheme, PLATFORM_HUE_SHIFT, platformThemeCss, platformThemeVars } from '@/lib/platform-theme/derive'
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

/**
 * ZC-79: o cálculo passou para o `deriveTheme` da lib (`/tema`). Os valores abaixo foram gerados pela implementação
 * local antes da troca: nenhum pode mudar.
 */
const SAVED_1C5D7A = {
  '--zt-text-light': '#14191E', '--zt-text-dark': '#F3F5F8', '--zt-text-subtle-light': '#474E56', '--zt-text-subtle-dark': '#CCD2D7',
  '--zt-text-subtlest-light': '#656D75', '--zt-text-subtlest-dark': '#9EA6AE', '--zt-text-disabled-light': '#A0A5AB', '--zt-text-disabled-dark': '#4A5157',
  '--zt-icon-light': '#14191E', '--zt-icon-dark': '#F3F5F8', '--zt-icon-subtle-light': '#656D75', '--zt-icon-subtle-dark': '#9EA6AE',
  '--zt-border-light': '#DFE3E7', '--zt-border-dark': '#20272F', '--zt-border-bold-light': '#CDD1D7', '--zt-border-bold-dark': '#313941',
  '--zt-border-input-light': '#D3D8DD', '--zt-border-input-dark': '#2A3139', '--zt-background-neutral-light': '#F0F3F6', '--zt-background-neutral-dark': '#192027',
  '--zt-background-neutral-hovered-light': '#E1E5E9', '--zt-background-neutral-hovered-dark': '#252C34',
  '--zt-background-neutral-subtle-hovered-light': '#F0F3F6', '--zt-background-neutral-subtle-hovered-dark': '#10171E',
  '--zt-background-neutral-bold-light': '#656D75', '--zt-background-neutral-bold-dark': '#9EA6AE', '--zt-background-disabled-light': '#F0F3F6', '--zt-background-disabled-dark': '#10171E',
  '--zt-elevation-surface-light': '#F9FAFC', '--zt-elevation-surface-dark': '#060D16', '--zt-elevation-surface-sunken-light': '#F0F3F6', '--zt-elevation-surface-sunken-dark': '#03080E',
  '--zt-elevation-surface-raised-light': '#FFFFFF', '--zt-elevation-surface-raised-dark': '#0E151C', '--zt-elevation-surface-overlay-light': '#FFFFFF', '--zt-elevation-surface-overlay-dark': '#151C24',
  '--zt-text-inverse-light': '#FFFFFF', '--zt-text-inverse-dark': '#060D16',
  '--zt-brand-bold-light': '#1C5D7A', '--zt-brand-bold-dark': '#4987A5', '--zt-brand-bold-hovered-light': '#014C68', '--zt-brand-bold-hovered-dark': '#5997B6',
  '--zt-brand-bold-pressed-light': '#003B52', '--zt-brand-bold-pressed-dark': '#6CAACA', '--zt-brand-subtlest-light': '#E5F3FA', '--zt-brand-subtlest-dark': '#122C39',
  '--zt-brand-text-light': '#1C5D7A', '--zt-brand-text-dark': '#4987A5', '--zt-panel': '#0B1B27', '--zt-panel-glow': '#09273A',
  '--chart-1': '#1c5d7a', '--chart-2': '#3539bf', '--chart-3': '#267d5e', '--chart-4': '#73a8bf', '--chart-5': '#79399d', '--chart-6': '#63ba4f',
}

/** As variáveis de fábrica do bloco `:root` de crm.css (a fonte que a página usa sem tema salvo). */
function crmFactoryVars() {
  const crm = readFileSync(join(process.cwd(), 'src/styles/zaturno/crm.css'), 'utf8')
  const block = crm.slice(crm.indexOf('--zt-text-light'), crm.indexOf('}', crm.indexOf('--zt-text-light')))
  return Object.fromEntries([...block.matchAll(/(--zt-[a-z-]+): (#[0-9A-F]{6});/g)].map(([, name, hex]) => [name, hex]))
}

describe('tema derivado pela lib (ZC-79): mesmas variáveis e valores de antes', () => {
  it('tema salvo #1C5D7A: as mesmas 60 variáveis e valores', () => {
    expect(platformThemeVars(derivePlatformTheme('#1C5D7A'))).toEqual(SAVED_1C5D7A)
  })

  it('tema de fábrica: as --zt-* são exatamente as do :root de crm.css', () => {
    const factory = crmFactoryVars()
    expect(Object.keys(factory)).toHaveLength(50)
    const derived = Object.fromEntries(Object.entries(platformThemeVars(derivePlatformTheme(null))).filter(([name]) => name.startsWith('--zt-')))
    expect(derived).toEqual(factory)
  })

  it('é o deriveTheme da lib com a cor de fábrica e o desvio de matiz do Zaturno, só com o prefixo trocado', () => {
    expect(PLATFORM_HUE_SHIFT).toEqual({ reference: 155, neutral: 80, panel: 38 })
    for (const primary of [null, '#1C5D7A', '#E53935', 'invalida']) {
      const lib = themeVars(deriveTheme(primary, { defaultPrimary: DEFAULT_PLATFORM_PRIMARY, hueShift: PLATFORM_HUE_SHIFT }))
      const zt = platformThemeVars(derivePlatformTheme(primary))
      expect(Object.keys(zt)).toEqual(Object.keys(lib).map((name) => name.replace('--tema-', '--zt-')))
      expect(Object.values(zt)).toEqual(Object.values(lib))
    }
  })

  it('aviso "Cor ajustada para leitura" nos mesmos casos de antes', () => {
    expect(derivePlatformTheme('#29FA94').adjusted).toBe(false)
    expect(derivePlatformTheme('#808080').adjusted).toBe(false)
    expect(derivePlatformTheme('#0000FF').adjusted).toBe(true)
    expect(derivePlatformTheme('#1C5D7A').adjusted).toBe(true)
    expect(derivePlatformTheme('#0A2E1A').adjusted).toBe(true)
  })
})
