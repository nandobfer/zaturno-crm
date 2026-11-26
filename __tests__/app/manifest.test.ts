import { beforeEach, describe, expect, it, vi } from 'vitest'
import { derivePlatformTheme } from '@/lib/platform-theme/derive'

/**
 * Manifest do app instalável (ZC-49): lido a cada pedido da integração Tema — trocar o ícone ou a cor muda o app
 * instalado sem deploy.
 */

const theme = vi.hoisted(() => ({ state: { primaria: null as string | null, versions: {} as Record<string, string> } }))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({ getPlatformThemeState: async () => theme.state }))

import manifest, { dynamic } from '@/app/manifest'

beforeEach(() => {
  process.env.APP_BUILD_ID = 'build1'
  theme.state = { primaria: null, versions: {} }
})

describe('manifest do app instalável', () => {
  it('é dinâmico (nunca congelado no build)', () => {
    expect(dynamic).toBe('force-dynamic')
  })

  it('sem personalização: identidade, início do app e ícones/cores de fábrica', async () => {
    const result = await manifest()
    expect(result).toMatchObject({
      id: '/zaturno-crm',
      name: 'Zaturno',
      short_name: 'Zaturno',
      lang: 'pt-BR',
      display: 'standalone',
      start_url: '/inicio',
      scope: '/',
      theme_color: derivePlatformTheme(null).panel.bg,
      background_color: derivePlatformTheme(null).panel.bg,
    })
    expect(result.description).toMatch(/CRM/)
    expect(result.icons?.map(({ sizes, type, purpose }) => ({ sizes, type, purpose }))).toEqual([
      { sizes: '192x192', type: 'image/png', purpose: 'any' },
      { sizes: '512x512', type: 'image/png', purpose: 'any' },
      { sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ])
    expect(result.icons?.map((icon) => icon.src)).toEqual([
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/192\?v=fabrica-build1\.[a-z0-9]+$/),
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/512\?v=fabrica-build1\.[a-z0-9]+$/),
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/maskable-512\?v=fabrica-build1\.[a-z0-9]+$/),
    ])
  })

  it('com ícone e cor enviados no Tema: ícones com a versão do envio e cores da cor nova', async () => {
    theme.state = { primaria: '#2196F3', versions: { icone: 'v7' } }
    const result = await manifest()
    expect(result.theme_color).toBe(derivePlatformTheme('#2196F3').panel.bg)
    expect(result.background_color).toBe(derivePlatformTheme('#2196F3').panel.bg)
    expect(result.icons?.map((icon) => icon.src)).toEqual([
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/192\?v=v7\.[a-z0-9]+$/),
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/512\?v=v7\.[a-z0-9]+$/),
      expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/maskable-512\?v=v7\.[a-z0-9]+$/),
    ])
    // Trocar só a cor (o ícone continua o mesmo) muda as URLs: o fundo do ícone sai da primária.
    theme.state = { primaria: '#E53935', versions: { icone: 'v7' } }
    const recolored = await manifest()
    recolored.icons?.forEach((icon, index) => expect(icon.src).not.toBe(result.icons?.[index].src))
    // A identidade e o início não mudam com o tema.
    expect(result).toMatchObject({ id: '/zaturno-crm', start_url: '/inicio' })
  })
})
