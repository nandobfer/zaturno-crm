import { APP_TOKEN, createFakeEngramind, memoryCollection, type FakeEngramind } from './fake-engramind'

/**
 * Ambiente dos testes do Engramind (ZC-2): integração configurada (valores mutáveis), Engramind falso no
 * `fetch` global e as coleções do Mongo em memória. Os arquivos de teste ligam com:
 *
 *   vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
 *   vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
 */

export const BASE_URL = 'https://engramind.test'

export const env = {
  values: {} as Record<string, string | undefined>,
  fake: createFakeEngramind() as FakeEngramind,
  collections: {
    state: memoryCollection(),
    cache: memoryCollection(),
    webhook: memoryCollection(),
    pending: memoryCollection(),
    related: memoryCollection(),
  },
}

/** Zera tudo: Engramind novo, coleções vazias e integração configurada com o token do app (sem agente). */
export function resetEngramindEnv(options: { agent?: boolean } = {}) {
  env.fake = createFakeEngramind()
  for (const collection of Object.values(env.collections)) collection.rows.splice(0)
  env.values = { baseUrl: BASE_URL, appToken: APP_TOKEN }
  if (options.agent !== false) env.values.agentToken = env.fake.provisionAgent()
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => env.fake.fetch(input, init)) as typeof fetch
}

export const configMock = {
  getIntegration: async () => ({ values: { ...env.values } }),
}

export function modelsMock() {
  return {
    ENGRAMIND_STATE_ID: 'global',
    EngramindState: env.collections.state,
    EngramindContextCache: env.collections.cache,
    EngramindWebhookEvent: env.collections.webhook,
    PendingWrite: env.collections.pending,
    EngramindRelatedMemory: env.collections.related,
  }
}

/**
 * ZC-71: o lado de integração do Engramind (configuração automática, webhook, estado) roda pelo módulo
 * `@nandobfer/integracoes/engramind`. Liga a central em memória com as injeções do CRM e os mocks do teste; a
 * integração `engramind` que o módulo lê é sempre a de `env.values` (lida a cada chamada, sem cache). Os arquivos de
 * teste também trocam a central do CRM: `vi.mock('@/lib/integrations/runtime', () => ({}))`.
 */
export async function startEngramindModule(overrides: { audit?: (entry: unknown) => unknown; trigger?: (channels: string[], event: string, payload: unknown) => unknown } = {}) {
  const [{ startModuleRuntime }, { engramindServer }, { ENGRAMIND_MODULE_OPTIONS }] = await Promise.all([
    import('./module-runtime'),
    import('@nandobfer/integracoes/engramind/server'),
    import('@/features/engramind/server/module'),
  ])
  return startModuleRuntime({ adapters: [engramindServer(ENGRAMIND_MODULE_OPTIONS)], values: { engramind: () => env.values }, ...overrides })
}
