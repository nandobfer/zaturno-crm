import { describe, expect, it } from 'vitest'
import { companyThemeStyle, PLATFORM_PRIMARY, resolveTheme } from '@/lib/companies/theme'
import { contrastRatio } from '@/lib/zaturno/whitelabel'

describe('tema da empresa (whitelabel do DS)', () => {
  it('cor já legível fica como foi cadastrada', () => {
    expect(resolveTheme({ primaria: '#0B57C4' })).toEqual({ primary: '#0B57C4', adjusted: false, platform: false })
  })

  it('cor clara demais é ajustada só na luminosidade e fica legível com texto branco', () => {
    const theme = resolveTheme({ primaria: '#FCE500' })
    expect(theme.adjusted).toBe(true)
    expect(theme.primary).not.toBe('#FCE500')
    expect(contrastRatio(theme.primary, '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
  })

  it('cor inválida ou ausente cai na paleta da plataforma', () => {
    expect(resolveTheme({ primaria: 'azul' })).toEqual({ primary: PLATFORM_PRIMARY, adjusted: false, platform: true })
    expect(resolveTheme(null)).toMatchObject({ primary: PLATFORM_PRIMARY, platform: true })
  })

  it('gera os 5 valores de marca, claro e escuro, para o style do contêiner', () => {
    const style = companyThemeStyle({ primaria: '#0B57C4' }) as Record<string, string>
    expect(style['--sp-brand-bold-light']).toBe('#0B57C4')
    for (const name of ['bold', 'bold-hovered', 'bold-pressed', 'subtlest', 'text']) {
      expect(style[`--sp-brand-${name}-light`]).toMatch(/^#[0-9A-F]{6}$/)
      expect(style[`--sp-brand-${name}-dark`]).toMatch(/^#[0-9A-F]{6}$/)
    }
  })

  it('cor inválida não gera variáveis (vale a marca herdada)', () => {
    expect(companyThemeStyle({ primaria: 'vermelho' })).toEqual({})
  })
})
