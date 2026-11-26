import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Fiação do rodízio de chaves nos provedores diretos (Google, OpenAI, Anthropic, DeepSeek): a SDK nasce com a
 * primeira chave e o `fetch` entregue a ela troca o segredo do cabeçalho do provedor pela chave da vez; o
 * `apiKeyId` do consumo é a chave que respondeu. A lista de modelos usa a troca em falha (ou uma chave fixa).
 */

const mocks = vi.hoisted(() => ({ debugFetch: vi.fn(), sdk: [] as Array<{ provider: string; options: { apiKey: string; fetch: typeof fetch } }> }))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/debug', () => ({
  integrationDebug: () => ({ request: vi.fn(), response: vi.fn(), error: vi.fn() }),
  debugFetch: (_debug: unknown, _label: string, url: string, init: RequestInit) => mocks.debugFetch(url, init),
  sdkDebugFetch: () => globalThis.fetch,
}))
function sdk(provider: string) {
  return (options: { apiKey: string; fetch: typeof fetch }) => {
    mocks.sdk.push({ provider, options })
    return Object.assign((id: string) => ({ provider, id }), { transcription: (id: string) => ({ provider, id, kind: 'transcription' }) })
  }
}
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: sdk('google') }))
vi.mock('@ai-sdk/openai', () => ({ createOpenAI: sdk('openai') }))
vi.mock('@ai-sdk/anthropic', () => ({ createAnthropic: sdk('anthropic') }))
vi.mock('@ai-sdk/deepseek', () => ({ createDeepSeek: sdk('deepseek') }))

import { listProviderModels, prepareLanguageModel, prepareTranscriptionModel } from '@/lib/ai/provider-clients'
import type { AiProviderKey } from '@/lib/ai/api-keys'
import { mockAiKeyRing } from '../../helpers/ai-key-ring'

const A = 'key_aaaaaaaaaaaaaaaaaa'
const B = 'key_bbbbbbbbbbbbbbbbbb'

/** Provedor → integração e cabeçalho onde a SDK põe o segredo. */
const PROVIDERS = [
  { id: 'gemini', integration: 'ai_gemini', header: 'x-goog-api-key', value: (key: string) => key },
  { id: 'openai', integration: 'ai_openai', header: 'authorization', value: (key: string) => `Bearer ${key}` },
  { id: 'anthropic', integration: 'ai_anthropic', header: 'x-api-key', value: (key: string) => key },
  { id: 'deepseek', integration: 'ai_deepseek', header: 'authorization', value: (key: string) => `Bearer ${key}` },
] as const

const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const twoKeys = (integration: string) =>
  mockAiKeyRing(integration, [
    { id: A, name: 'Primeira', secret: 'sk-a' },
    { id: B, name: 'Segunda', secret: 'sk-b' },
  ])

/** Chama o `fetch` entregue à SDK como ela faria (segredo inicial no cabeçalho do provedor). */
async function callSdk(provider: (typeof PROVIDERS)[number]) {
  const { options } = mocks.sdk.at(-1)!
  expect(options.apiKey).toBe('sk-a')
  return options.fetch('https://provedor/v1/generate', { method: 'POST', headers: { [provider.header]: provider.value(options.apiKey), 'content-type': 'application/json' }, body: '{}' })
}

const network = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sdk = []
  vi.stubGlobal('fetch', network)
  // 429 na primeira chave, 200 na segunda.
  network.mockImplementation(async (_url: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    return [...headers.values()].some((value) => value.includes('sk-a')) ? json(429) : json(200)
  })
})

afterEach(() => vi.unstubAllGlobals())

describe.each(PROVIDERS)('rodízio de chaves no provedor $id', (provider) => {
  it('geração: a primeira chave no limite (429) passa para a segunda com o segredo no cabeçalho do provedor; o consumo vai para a segunda', async () => {
    twoKeys(provider.integration)
    const prepared = await prepareLanguageModel(provider.id, 'modelo')
    expect(prepared.apiKeyId).toBe(A)
    expect((await callSdk(provider)).status).toBe(200)
    expect(network.mock.calls.map(([, init]) => new Headers((init as RequestInit).headers).get(provider.header))).toEqual([provider.value('sk-a'), provider.value('sk-b')])
    expect(prepared.apiKeyId).toBe(B)
  })

  it('lista de modelos sem chave fixa: a recusada (401) passa para a próxima', async () => {
    twoKeys(provider.integration)
    mocks.debugFetch.mockImplementation(async (_url: string, init: RequestInit) => {
      const headers = new Headers(init.headers)
      return [...headers.values()].some((value) => value.includes('sk-a')) ? json(401) : json(200, { models: [], data: [] })
    })
    await expect(listProviderModels(provider.id)).resolves.toEqual([])
    expect(mocks.debugFetch).toHaveBeenCalledTimes(2)
    expect(new Headers((mocks.debugFetch.mock.calls[1]![1] as RequestInit).headers).get(provider.header)).toBe(provider.value('sk-b'))
  })

  it('lista de modelos com chave fixa (confer\u00eancia por chave): s\u00f3 aquela chave, sem trocar, e a recusa vira erro', async () => {
    twoKeys(provider.integration)
    const key: AiProviderKey = { id: A, name: 'Primeira', apiKey: 'sk-a' }
    mocks.debugFetch.mockResolvedValue(json(401))
    await expect(listProviderModels(provider.id, undefined, key)).rejects.toThrow('recusou a credencial (HTTP 401)')
    expect(mocks.debugFetch).toHaveBeenCalledTimes(1)
    expect(new Headers((mocks.debugFetch.mock.calls[0]![1] as RequestInit).headers).get(provider.header)).toBe(provider.value('sk-a'))
  })
})

describe.each(PROVIDERS.filter((provider) => provider.id === 'gemini' || provider.id === 'openai'))('rodízio de chaves na transcrição ($id)', (provider) => {
  it('a primeira chave no limite passa para a segunda (inclusive com FormData) e o consumo vai para a segunda', async () => {
    twoKeys(provider.integration)
    const prepared = await prepareTranscriptionModel(provider.id, 'modelo', 'pt-BR')
    const { options } = mocks.sdk.at(-1)!
    const body = new FormData()
    body.append('file', new Blob(['audio']), 'a.ogg')
    const response = await options.fetch('https://provedor/v1/transcriptions', { method: 'POST', headers: { [provider.header]: provider.value(options.apiKey) }, body })
    expect(response.status).toBe(200)
    expect(network).toHaveBeenCalledTimes(2)
    expect(prepared.apiKeyId).toBe(B)
  })
})
