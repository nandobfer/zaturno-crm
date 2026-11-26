import { describe, expect, it } from 'vitest'
import { derivePlatformTheme } from '@/lib/platform-theme/derive'
import {
  isPwaIconVariant,
  PWA_VERSION_PATTERN,
  pwaIconRoute,
  pwaManifestColor,
  pwaThemeColors,
  pwaVersionStamp,
  themeColorFor,
} from '@/lib/platform-theme/pwa'

/** App instalável (ZC-49): ícones, cores e versão do service worker a partir da integração Tema. */

describe('cores do app instalado', () => {
  it('manifest: o verde do painel derivado da primária (de fábrica e com cor salva)', () => {
    expect(pwaManifestColor(null)).toBe(derivePlatformTheme(null).panel.bg)
    expect(pwaManifestColor('#2196F3')).toBe(derivePlatformTheme('#2196F3').panel.bg)
    expect(pwaManifestColor('#2196F3')).not.toBe(pwaManifestColor(null))
  })

  it('barra do sistema igual à barra superior: Padrão = painel; Claro e Escuro = superfície elevada', () => {
    const theme = derivePlatformTheme('#E53935')
    expect(themeColorFor('default', '#E53935')).toBe(theme.panel.bg)
    expect(themeColorFor('light', '#E53935')).toBe(theme.neutrals['elevation-surface-raised'].light)
    expect(themeColorFor('dark', '#E53935')).toBe(theme.neutrals['elevation-surface-raised'].dark)
    expect(pwaThemeColors(null)).toEqual({
      default: derivePlatformTheme(null).panel.bg,
      light: derivePlatformTheme(null).neutrals['elevation-surface-raised'].light,
      dark: derivePlatformTheme(null).neutrals['elevation-surface-raised'].dark,
    })
  })
})

describe('ícones do app instalado', () => {
  it('sem envio no Tema: versão do build (o de fábrica só muda com deploy) + carimbo da primária', () => {
    expect(pwaIconRoute('512', { primaria: null, versions: {} }, 'abc123')).toMatch(/^\/api\/platform-theme\/pwa-icon\/512\?v=fabrica-abc123\.[a-z0-9]+$/)
  })

  it('com ícone enviado: a versão do envio + carimbo da primária', () => {
    expect(pwaIconRoute('maskable-512', { primaria: null, versions: { icone: '2026-11-20T10:00:00.000Z' } }, 'abc123')).toMatch(
      /^\/api\/platform-theme\/pwa-icon\/maskable-512\?v=2026-11-20T10%3A00%3A00\.000Z\.[a-z0-9]+$/,
    )
  })

  it('trocar só a primária muda a URL (ela pinta o fundo do ícone; o cache é imutável por um ano)', () => {
    for (const versions of [{}, { icone: 'v1' }]) {
      const factory = pwaIconRoute('maskable-512', { primaria: null, versions }, 'abc123')
      const blue = pwaIconRoute('maskable-512', { primaria: '#2196F3', versions }, 'abc123')
      const red = pwaIconRoute('maskable-512', { primaria: '#E53935', versions }, 'abc123')
      expect(new Set([factory, blue, red]).size).toBe(3)
      expect(pwaIconRoute('maskable-512', { primaria: '#2196F3', versions }, 'abc123')).toBe(blue)
    }
  })

  it('só as variantes conhecidas', () => {
    for (const variant of ['192', '512', 'maskable-512', 'apple-180']) expect(isPwaIconVariant(variant)).toBe(true)
    for (const variant of ['1024', 'toString', '', null]) expect(isPwaIconVariant(variant)).toBe(false)
  })
})

describe('versão do service worker', () => {
  const state = { primaria: '#2196F3', versions: { icone: 'v1', logoNome: 'v2' } }

  it('igual quando nada muda (inclusive a ordem das versões), e sempre válida para a URL e o cache', () => {
    const stamp = pwaVersionStamp(state, 'build1')
    expect(pwaVersionStamp({ primaria: '#2196F3', versions: { logoNome: 'v2', icone: 'v1' } }, 'build1')).toBe(stamp)
    expect(stamp).toMatch(PWA_VERSION_PATTERN)
    expect(stamp.startsWith('build1.')).toBe(true)
  })

  it('muda com o build, a primária ou a versão de um arquivo', () => {
    const stamp = pwaVersionStamp(state, 'build1')
    expect(pwaVersionStamp(state, 'build2')).not.toBe(stamp)
    expect(pwaVersionStamp({ ...state, primaria: null }, 'build1')).not.toBe(stamp)
    expect(pwaVersionStamp({ ...state, versions: { icone: 'v9', logoNome: 'v2' } }, 'build1')).not.toBe(stamp)
  })

  it('build com caracteres estranhos não quebra a versão', () => {
    expect(pwaVersionStamp(state, 'a/b c?d')).toMatch(PWA_VERSION_PATTERN)
  })
})
