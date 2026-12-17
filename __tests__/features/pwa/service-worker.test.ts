import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { safePwaVersion, serviceWorkerSource } from '@/features/pwa/service-worker-source'
import { GET } from '@/app/sw.js/route'

/**
 * Service worker do app instalável (ZC-49), executado num `self` simulado: guarda só a página offline, nunca guarda
 * nem intercepta páginas, API, sessão ou arquivos do build, e troca de versão sem deixar cache antigo.
 */

type Listener = (event: Record<string, unknown>) => void

function runWorker(version: string, options: { fetch?: (request: unknown) => Promise<unknown>; existingCaches?: string[] } = {}) {
  const listeners: Record<string, Listener> = {}
  const stored = new Map<string, Map<string, unknown>>()
  for (const name of options.existingCaches ?? []) stored.set(name, new Map())
  const added: unknown[] = []
  const deleted: string[] = []
  const self = {
    addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
  }
  const caches = {
    open: async (name: string) => {
      if (!stored.has(name)) stored.set(name, new Map())
      const cache = stored.get(name)!
      return {
        add: async (request: { url: string; init: unknown }) => {
          added.push(request)
          cache.set(request.url, `conteúdo de ${request.url}`)
        },
        match: async (url: string) => cache.get(url),
      }
    },
    keys: async () => [...stored.keys()],
    delete: async (name: string) => {
      deleted.push(name)
      return stored.delete(name)
    },
  }
  class FakeRequest {
    constructor(
      public url: string,
      public init: unknown,
    ) {}
  }
  const FakeResponse = { error: () => 'erro-de-rede' }
  const fetch = options.fetch ?? (async () => 'resposta-da-rede')
  new Function('self', 'caches', 'fetch', 'Request', 'Response', serviceWorkerSource(version))(self, caches, fetch, FakeRequest, FakeResponse)

  async function dispatch(type: string, extra: Record<string, unknown> = {}) {
    let waited: Promise<unknown> | undefined
    let responded: Promise<unknown> | undefined
    listeners[type]({ ...extra, waitUntil: (promise: Promise<unknown>) => (waited = promise), respondWith: (promise: Promise<unknown>) => (responded = promise) })
    await waited
    return { responded: responded ? await responded : undefined, didRespond: responded !== undefined }
  }
  const fetchEvent = (request: Record<string, unknown>) => dispatch('fetch', { request: { method: 'GET', mode: 'cors', ...request } })
  return { self, stored, added, deleted, dispatch, fetchEvent }
}

describe('service worker do app instalável', () => {
  it('instalação: guarda só a página offline da versão, sem cache HTTP, e assume na hora', async () => {
    const worker = runWorker('b1.abc')
    await worker.dispatch('install')
    expect(worker.added).toEqual([{ url: '/offline.html?v=b1.abc', init: { cache: 'reload' } }])
    expect([...worker.stored.keys()]).toEqual(['zaturno-offline-b1.abc'])
    expect(worker.self.skipWaiting).toHaveBeenCalled()
  })

  it('navegação com rede: a resposta da rede, sem gravar nada', async () => {
    const worker = runWorker('b1.abc')
    await worker.dispatch('install')
    const { responded } = await worker.fetchEvent({ mode: 'navigate', url: 'http://crm.test/acme/funil' })
    expect(responded).toBe('resposta-da-rede')
    expect([...worker.stored.get('zaturno-offline-b1.abc')!.keys()]).toEqual(['/offline.html?v=b1.abc'])
  })

  it('navegação sem rede: a página offline guardada', async () => {
    const worker = runWorker('b1.abc', { fetch: async () => Promise.reject(new TypeError('Failed to fetch')) })
    await worker.dispatch('install')
    const { responded } = await worker.fetchEvent({ mode: 'navigate', url: 'http://crm.test/inicio' })
    expect(responded).toBe('conteúdo de /offline.html?v=b1.abc')
  })

  it('sem página offline guardada e sem rede: erro de rede (nunca inventa resposta)', async () => {
    const worker = runWorker('b1.abc', { fetch: async () => Promise.reject(new TypeError('Failed to fetch')) })
    const { responded } = await worker.fetchEvent({ mode: 'navigate', url: 'http://crm.test/inicio' })
    expect(responded).toBe('erro-de-rede')
  })

  it('API, sessão, arquivos do build, envios e downloads passam direto (sem respondWith)', async () => {
    const worker = runWorker('b1.abc')
    for (const request of [
      { url: 'http://crm.test/api/acme/conversations' },
      { url: 'http://crm.test/api/auth/session' },
      { url: 'http://crm.test/_next/static/chunks/app.js' },
      { url: 'http://crm.test/api/acme/media', method: 'POST' },
      { url: 'http://crm.test/api/acme/reports/1/download' },
      { url: 'http://crm.test/acme/funil', mode: 'navigate', method: 'POST' },
    ]) {
      expect((await worker.fetchEvent(request)).didRespond).toBe(false)
    }
  })

  it('ativação: apaga o cache offline de outra versão (e não mexe em caches alheios) e assume as abas', async () => {
    const worker = runWorker('b2.def', { existingCaches: ['zaturno-offline-b1.abc', 'zaturno-offline-b2.def', 'outro-cache'] })
    await worker.dispatch('activate')
    expect(worker.deleted).toEqual(['zaturno-offline-b1.abc'])
    expect(worker.self.clients.claim).toHaveBeenCalled()
  })

  it('versão inválida é recusada no código e trocada pela reserva na rota', () => {
    expect(() => serviceWorkerSource('x"; alert(1)//')).toThrow()
    expect(safePwaVersion('x"; alert(1)//', 'dev')).toBe('dev')
    expect(safePwaVersion('b1.abc', 'dev')).toBe('b1.abc')
  })
})

describe('GET /sw.js', () => {
  it('JavaScript sem cache, com a versão pedida', async () => {
    const res = GET(new NextRequest('http://crm.test/sw.js?v=b9.xyz'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/javascript; charset=utf-8')
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(await res.text()).toContain('"zaturno-offline-b9.xyz"')
  })

  it('versão ausente ou inválida: a do build', async () => {
    process.env.APP_BUILD_ID = 'build7'
    expect(await GET(new NextRequest('http://crm.test/sw.js')).text()).toContain('"zaturno-offline-build7"')
    expect(await GET(new NextRequest('http://crm.test/sw.js?v=%3Cscript%3E')).text()).toContain('"zaturno-offline-build7"')
  })
})
