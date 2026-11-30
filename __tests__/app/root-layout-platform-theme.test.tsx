import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Tema da plataforma de ponta a ponta no servidor (ZC-16): o que o "Salvar" grava é o que a tela de administração lê
 * e o que o layout raiz injeta no `<style data-platform-theme>`. O modelo do Mongo é um documento em memória com a
 * mesma semântica de filtro por versão, `$set`, `$inc` e `$setOnInsert` com upsert.
 */

type Doc = { _id: string; primaria: string | null; version: number; assets: Record<string, unknown> }

const store = vi.hoisted(() => ({ doc: null as Doc | null, recordAudit: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/PlatformTheme', () => ({
  PLATFORM_THEME_ID: 'global',
  PlatformTheme: {
    findById: () => ({ lean: async () => (store.doc ? structuredClone(store.doc) : null) }),
    updateOne: async (
      filter: { _id: string; version?: number },
      update: { $set?: Partial<Doc>; $inc?: { version: number }; $setOnInsert?: Partial<Doc> },
      options?: { upsert?: boolean },
    ) => {
      const matches = store.doc && (filter.version === undefined || store.doc.version === filter.version)
      if (matches && store.doc) {
        Object.assign(store.doc, update.$set)
        if (update.$inc) store.doc.version += update.$inc.version
        return { matchedCount: 1, upsertedCount: 0 }
      }
      if (!store.doc && options?.upsert) {
        store.doc = { _id: filter._id, primaria: null, version: 0, assets: {}, ...update.$setOnInsert, ...update.$set }
        return { matchedCount: 0, upsertedCount: 1 }
      }
      return { matchedCount: 0, upsertedCount: 0 }
    },
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: store.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: vi.fn(), deleteFile: vi.fn() }))
vi.mock('@/lib/logger', () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { logger: log, loggerFor: () => log }
})

// Layout raiz: só o que importa aqui (o tema); provedores e pontes de cliente viram passagem.
const { passthrough } = vi.hoisted(() => ({ passthrough: ({ children }: { children?: React.ReactNode }) => children }))
vi.mock('@/app/globals.css', () => ({}))
vi.mock('next/font/google', () => ({ Inter: () => ({ variable: 'font-inter' }), JetBrains_Mono: () => ({ variable: 'font-mono' }) }))
const cookieJar = vi.hoisted(() => ({ themeMode: undefined as string | undefined }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (name === 'sp-theme-mode' && cookieJar.themeMode ? { value: cookieJar.themeMode } : undefined) }) }))
vi.mock('@/auth', () => ({ auth: async () => null }))
vi.mock('@/lib/pusher/public-config', () => ({ getPusherPublicConfig: async () => null }))
vi.mock('@/lib/pusher/PusherConfigBridge', () => ({ PusherConfigBridge: () => null }))
vi.mock('@/lib/react-query/QueryProvider', () => ({ QueryProvider: passthrough }))
vi.mock('@/components/ui/toast', () => ({ Toaster: () => null }))
vi.mock('@/components/motion/MotionProvider', () => ({ MotionProvider: passthrough }))
vi.mock('@/features/view-as/components/ViewAsRoot', () => ({ ViewAsRoot: passthrough }))
vi.mock('@/features/layout/components/SidebarPreferenceProvider', () => ({ SidebarPreferenceProvider: passthrough }))
vi.mock('@/features/auth/components/AuthSessionProvider', () => ({ AuthSessionProvider: passthrough }))
vi.mock('@/features/platform-theme/components/PlatformBrandProvider', () => ({ PlatformBrandProvider: passthrough }))
vi.mock('@/features/platform-theme/components/PlatformThemeRealtime', () => ({ PlatformThemeRealtime: () => null }))
// Fora do Next, o `next/script` não desenha nada: aqui ele vira o <script> inline que o app router executa.
vi.mock('next/script', () => ({
  default: ({ id, dangerouslySetInnerHTML }: { id: string; dangerouslySetInnerHTML: { __html: string } }) => <script id={id} dangerouslySetInnerHTML={dangerouslySetInnerHTML} />,
}))

import RootLayout, { generateMetadata, generateViewport } from '@/app/layout'
import { getPlatformThemeSettings, updatePlatformThemeColor } from '@/features/platform-theme/services/platform-theme-service'
import { derivePlatformTheme, platformThemeCss } from '@/lib/platform-theme/derive'

const actor = { userId: 'u1', authId: 'u1' }

async function layoutHtml() {
  return renderToStaticMarkup(await RootLayout({ children: <main>conteúdo</main> }))
}

beforeEach(() => {
  cookieJar.themeMode = undefined
  store.doc = null
  store.recordAudit.mockClear()
})

describe('tema da plataforma: gravar → ler → layout raiz', () => {
  it('a cor salva volta na leitura com a versão incrementada a cada troca, com auditoria antes/depois', async () => {
    await updatePlatformThemeColor({ primaria: '#2196F3', version: 0 }, actor)
    await expect(getPlatformThemeSettings()).resolves.toMatchObject({ primaria: '#2196F3', version: 1 })

    await updatePlatformThemeColor({ primaria: '#E53935', version: 1 }, actor)
    await expect(getPlatformThemeSettings()).resolves.toMatchObject({ primaria: '#E53935', version: 2 })
    expect(store.recordAudit).toHaveBeenLastCalledWith(
      expect.objectContaining({ entidade: 'TemaPlataforma', antes: { primaria: '#2196F3' }, depois: { primaria: '#E53935' } }),
    )
  })

  it('sem cor salva, o layout raiz não injeta tema (vale o de fábrica do crm.css)', async () => {
    expect(await layoutHtml()).not.toContain('data-platform-theme')
  })

  it('depois de salvar, o <style data-platform-theme> do layout raiz traz as --zt-* da cor nova', async () => {
    await updatePlatformThemeColor({ primaria: '#2196F3', version: 0 }, actor)
    const html = await layoutHtml()
    const theme = derivePlatformTheme('#2196F3')
    expect(html).toContain('<style data-platform-theme="">')
    expect(html).toContain(`--zt-brand-bold-light: ${theme.brand.light.bold};`)
    expect(html).toContain(`--zt-brand-bold-dark: ${theme.brand.dark.bold};`)
    expect(html).toContain(platformThemeCss(theme))
  })

  it('ZC-49: a cor da barra do sistema segue o tema da pessoa (Escuro por padrão) e a primária salva, com viewport-fit=cover', async () => {
    const factory = derivePlatformTheme(null)
    await expect(generateViewport()).resolves.toEqual({ width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: factory.neutrals['elevation-surface-raised'].dark })
    // ZC-79: o Claro é o visual do antigo Padrão (barra no painel), e o Padrão guardado abre no Claro.
    cookieJar.themeMode = 'light'
    expect((await generateViewport()).themeColor).toBe(factory.panel.bg)
    cookieJar.themeMode = 'default'
    expect((await generateViewport()).themeColor).toBe(factory.panel.bg)

    await updatePlatformThemeColor({ primaria: '#2196F3', version: 0 }, actor)
    expect((await generateViewport()).themeColor).toBe(derivePlatformTheme('#2196F3').panel.bg)
  })

  it('ZC-79: o <html> abre no Claro para quem tinha Padrão ou Claro guardado e no Escuro sem escolha, com a regravação do Padrão', async () => {
    const htmlAttrs = async () => (await layoutHtml()).match(/<html[^>]*>/)![0]
    expect(await htmlAttrs()).toContain('data-theme-mode="dark"')
    for (const stored of ['default', 'light']) {
      cookieJar.themeMode = stored
      const html = await htmlAttrs()
      expect(html).toContain('data-theme-mode="light"')
      expect(html).toContain('data-theme="light"')
    }
    cookieJar.themeMode = 'dark'
    expect(await htmlAttrs()).toContain('data-theme-mode="dark"')
    expect(await layoutHtml()).toMatch(/<script id="theme-mode-legacy">[^<]*sp-theme-mode[^<]*"default"/)
  })

  it('ZC-49: o iOS abre em tela cheia com o nome Zaturno', async () => {
    await expect(generateMetadata()).resolves.toMatchObject({ applicationName: 'Zaturno', appleWebApp: { capable: true, title: 'Zaturno', statusBarStyle: 'black' } })
  })

  it('"Voltar ao padrão" (null) tira o tema do layout raiz', async () => {
    await updatePlatformThemeColor({ primaria: '#2196F3', version: 0 }, actor)
    await updatePlatformThemeColor({ primaria: null, version: 1 }, actor)
    await expect(getPlatformThemeSettings()).resolves.toMatchObject({ primaria: null, version: 2 })
    expect(await layoutHtml()).not.toContain('data-platform-theme')
  })
})
