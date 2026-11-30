import { beforeEach, describe, expect, it, vi } from 'vitest'
import { derivePlatformTheme } from '@/lib/platform-theme/derive'

/**
 * Página offline do app instalável (ZC-49): HTML em pt-BR, autossuficiente, com a marca e as cores da integração Tema
 * nos temas claro e escuro, no tema escolhido pela pessoa.
 */

const mocks = vi.hoisted(() => ({
  state: { primaria: null as string | null, versions: {} as Record<string, string> },
  stored: null as { key: string; contentType: string } | null,
  getFileBuffer: vi.fn(),
}))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({
  getPlatformThemeState: async () => mocks.state,
  getPlatformAssetFile: async () => mocks.stored,
}))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: mocks.getFileBuffer }))
vi.mock('@/lib/logger', () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { logger: log, loggerFor: () => log }
})

import { GET } from '@/app/offline.html/route'
import { clearPlatformLogoMemo } from '@/features/platform-theme/services/platform-logo-image'

beforeEach(() => {
  mocks.state = { primaria: null, versions: {} }
  mocks.stored = null
  mocks.getFileBuffer.mockReset()
  clearPlatformLogoMemo()
})

describe('GET /offline.html', () => {
  it('HTML em pt-BR, sem cache, com o aviso, o botão e a recarga quando a rede volta', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const html = await res.text()
    expect(html).toContain('<html lang="pt-BR"')
    expect(html).toContain('Você está sem conexão')
    expect(html).toContain('Assim que a internet voltar')
    expect(html).toContain('>Tentar novamente</button>')
    expect(html).toContain('addEventListener("online"')
    // Tema da pessoa: o mesmo localStorage da interface.
    expect(html).toContain('localStorage.getItem("sp-theme-mode")')
    expect(html).toContain('viewport-fit=cover')
  })

  it('ZC-79: o Padrão guardado abre no Claro, com a barra do sistema no painel; Escuro e nada guardado, no Escuro', async () => {
    const factory = derivePlatformTheme(null)
    const html = await (await GET()).text()
    const script = html.match(/<script>([^<]*localStorage[^<]*)<\/script>/)![1]!
    const run = (stored: string | null) => {
      const meta = { content: '', setAttribute: (_name: string, value: string) => void (meta.content = value) }
      const root = { dataset: { theme: 'dark', themeMode: 'dark' } as Record<string, string>, style: {} as Record<string, string> }
      const storage = { value: stored }
      const localStorage = { getItem: () => storage.value, setItem: (_key: string, value: string) => void (storage.value = value) }
      const document = { documentElement: root, cookie: '', querySelector: () => meta }
      new Function('localStorage', 'document', script)(localStorage, document)
      return { mode: root.dataset.themeMode, color: meta.content, stored: storage.value }
    }
    expect(run('default')).toEqual({ mode: 'light', color: factory.panel.bg, stored: 'light' })
    expect(run('light')).toEqual({ mode: 'light', color: factory.panel.bg, stored: 'light' })
    expect(run('dark')).toEqual({ mode: 'dark', color: factory.neutrals['elevation-surface-raised'].dark, stored: 'dark' })
    expect(run(null).mode).toBe('dark')
  })

  it('logos de fábrica embutidos (abre sem rede), nas versões para fundo escuro e claro', async () => {
    const html = await (await GET()).text()
    expect(html.match(/<img class="logo [^"]*" src="data:image\/png;base64,/g)).toHaveLength(2)
    expect(html).toContain('logo-on-dark')
    expect(html).toContain('logo-on-light')
    expect(html).not.toContain('/brand/')
  })

  it('cores do tema de fábrica e do tema com cor salva, nos dois temas', async () => {
    const factory = derivePlatformTheme(null)
    let html = await (await GET()).text()
    expect(html).toContain(`--bg: ${factory.neutrals['elevation-surface'].dark};`)
    expect(html).toContain(`--bg: ${factory.neutrals['elevation-surface'].light};`)
    expect(html).toContain(`--brand: ${factory.brand.dark.bold};`)

    mocks.state = { primaria: '#2196F3', versions: {} }
    const custom = derivePlatformTheme('#2196F3')
    html = await (await GET()).text()
    expect(html).toContain(`--brand: ${custom.brand.light.bold};`)
    expect(html).toContain(`--brand: ${custom.brand.dark.bold};`)
  })

  it('logos gerados uma vez por versão dos arquivos: pedidos repetidos não leem o storage de novo', async () => {
    const sharp = (await import('sharp')).default
    mocks.state = { primaria: null, versions: { logoNome: 'v1' } }
    mocks.stored = { key: 'platform/brand/logoNome-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockResolvedValue(await sharp({ create: { width: 40, height: 10, channels: 3, background: '#ffffff' } }).png().toBuffer())
    const first = await (await GET()).text()
    expect(await (await GET()).text()).toBe(first)
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(1)
    // Logo novo enviado: gera de novo.
    mocks.state = { primaria: null, versions: { logoNome: 'v2' } }
    await GET()
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(2)
  })

  it('logo enviado ilegível: o nome em texto, sem quebrar a página (e sem guardar a falha)', async () => {
    mocks.state = { primaria: null, versions: { logoNome: 'v1' } }
    mocks.stored = { key: 'platform/brand/logoNome-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockRejectedValue(new Error('NoSuchKey'))
    const res = await GET()
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<p class="wordmark">Zaturno</p>')
    expect(html).not.toContain('<img')
    await GET()
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(2)
  })
})
