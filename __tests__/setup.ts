// MONGODB_URI dummy: satisfaz o guard no topo de src/lib/db/connection.ts (que lança
// se a variável não existir) quando a cadeia de imports de um teste alcança o módulo
// de DB. Os testes que exercitam o banco fazem vi.mock('@/lib/db'), então nada conecta
// de fato — este valor só destrava o carregamento do módulo. ??= respeita um valor real
// já exportado pelo ambiente (CI/dev).
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/crm-test'

// O Framer Motion das animações nativas do happy-dom: quando um componente desmonta no meio
// da animação, o cancelamento rejeita uma promise fora do teste ("AbortError: The animation
// was canceled.") e o Vitest derruba o run inteiro. `skipAnimations` faz o motion ir direto ao
// estado final, sem criar `Animation` do happy-dom — e deixa os testes de UI mais rápidos.
// O import fica restrito aos ambientes de DOM: testes de node não pagam esse grafo.
if (typeof window !== 'undefined') {
  const { MotionGlobalConfig } = await import('framer-motion')
  MotionGlobalConfig.skipAnimations = true
}

// A configuração das integrações vem do banco com fallback para o `.env`. Nos
// testes, o store fica vazio por padrão — todos os consumidores leem `process.env` como antes
// e nada tenta conectar ao Mongo. Testes do próprio store/resolvedor redefinem este mock.
vi.mock('@/lib/integrations/store', () => ({
  INTEGRATION_CACHE_TTL_MS: 30_000,
  loadStoredIntegrations: vi.fn(async () => new Map()),
  loadStoredIntegration: vi.fn(async () => null),
  invalidateStoredIntegrations: vi.fn(),
}))

// Silencia console durante os testes — use DEBUG=1 para ver logs
if (!process.env.DEBUG) {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
}

// Polyfill de localStorage/sessionStorage para o ambiente de teste, que expõe
// `window` mas pode não expor `window.localStorage`. Componentes que usam
// `@/lib/browser-storage` dependem disso nos testes com ambiente de DOM
// (`@vitest-environment happy-dom`, padrão, ou `jsdom`). Só define quando
// ausente, preservando qualquer implementação real do ambiente.
if (typeof window !== 'undefined' && !window.localStorage) {
  const createMemoryStorage = (): Storage => {
    const store = new Map<string, string>()
    return {
      get length() {
        return store.size
      },
      clear: () => store.clear(),
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key)
      },
      setItem: (key: string, value: string) => {
        store.set(key, String(value))
      },
    } as Storage
  }

  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: createMemoryStorage(),
  })
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    value: createMemoryStorage(),
  })
}

// jsdom não tem ResizeObserver; componentes Radix (ex.: Slider) o usam para medir o polegar.
if (typeof window !== 'undefined' && !('ResizeObserver' in window)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: ResizeObserverStub })
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: ResizeObserverStub })
}
