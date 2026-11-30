import { describe, expect, it } from 'vitest'
import * as tema from '@nandobfer/integracoes/tema'
import { brandCss, brandFromColor, brandStyle, contrastRatio, hexToOklch, minContrast, normalizeHex, oklchToHex, reachContrast } from '@/lib/zaturno/whitelabel'

/**
 * Whitelabel por empresa (ZC-79): os utilitários de cor vêm do `/tema` da lib; a marca da empresa continua igual. Os
 * valores abaixo foram gerados pela implementação local antes da troca.
 */
const BEFORE = {
  '#1C5D7A': {
    input: '#1C5D7A',
    light: { bold: '#1C5D7A', 'bold-hovered': '#014C68', 'bold-pressed': '#003B52', subtlest: '#E5F3FA', text: '#1C5D7A' },
    dark: { bold: '#70AECE', 'bold-hovered': '#82C1E2', 'bold-pressed': '#95D4F6', subtlest: '#122C39', text: '#70AECE' },
    isAdjusted: false,
  },
  '#E53935': {
    input: '#E53935',
    light: { bold: '#DE312F', 'bold-hovered': '#C8101A', 'bold-pressed': '#AC0010', subtlest: '#FCECEA', text: '#DE312F' },
    dark: { bold: '#EB8278', 'bold-hovered': '#FF968A', 'bold-pressed': '#FFB5AC', subtlest: '#3A211E', text: '#EB8278' },
    isAdjusted: true,
  },
  '#FFEB3B': {
    input: '#FFEB3B',
    light: { bold: '#837700', 'bold-hovered': '#706600', 'bold-pressed': '#5E5500', subtlest: '#F2F1E3', text: '#837700' },
    dark: { bold: '#D4C75B', 'bold-hovered': '#E8DB6F', 'bold-pressed': '#FCEF83', subtlest: '#2D2A11', text: '#D4C75B' },
    isAdjusted: true,
  },
  '#111111': {
    input: '#111111',
    light: { bold: '#111111', 'bold-hovered': '#2E2E2E', 'bold-pressed': '#3D3D3D', subtlest: '#F0F0F0', text: '#111111' },
    dark: { bold: '#A4A4A4', 'bold-hovered': '#B7B7B7', 'bold-pressed': '#CACACA', subtlest: '#292929', text: '#A4A4A4' },
    isAdjusted: false,
  },
}

describe('whitelabel por empresa (ZC-79)', () => {
  it('a marca da empresa tem os mesmos valores de antes', () => {
    for (const [color, expected] of Object.entries(BEFORE)) expect(brandFromColor(color), color).toEqual(expected)
    expect(brandFromColor('azul')).toBeNull()
  })

  it('brandStyle e brandCss continuam iguais', () => {
    expect(brandStyle('#1C5D7A')['--sp-brand-bold-dark']).toBe('#70AECE')
    expect(brandCss('#1C5D7A', '[data-brand="empresa"]')).toBe(
      '[data-brand="empresa"] { --sp-brand-bold-light: #1C5D7A; --sp-brand-bold-dark: #70AECE; --sp-brand-bold-hovered-light: #014C68; --sp-brand-bold-hovered-dark: #82C1E2; --sp-brand-bold-pressed-light: #003B52; --sp-brand-bold-pressed-dark: #95D4F6; --sp-brand-subtlest-light: #E5F3FA; --sp-brand-subtlest-dark: #122C39; --sp-brand-text-light: #1C5D7A; --sp-brand-text-dark: #70AECE; }',
    )
    expect(brandCss('azul')).toBe('')
  })

  it('os utilitários de cor são os da lib (sem cópia local)', () => {
    expect(normalizeHex).toBe(tema.normalizeHex)
    expect(contrastRatio).toBe(tema.contrastRatio)
    expect(hexToOklch).toBe(tema.hexToOklch)
    expect(oklchToHex).toBe(tema.oklchToHex)
    expect(reachContrast).toBe(tema.reachContrast)
    expect(minContrast).toBe(tema.MIN_CONTRAST)
  })
})
