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
