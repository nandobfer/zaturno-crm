import { randomBytes } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadStored: vi.fn(),
  getIntegration: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/store', () => ({ loadStoredIntegration: mocks.loadStored, invalidateStoredIntegrations: vi.fn() }))
vi.mock('@/lib/integrations/config', async () => ({
  getIntegration: mocks.getIntegration,
  selectedApiKeysOf: ((await vi.importActual('@/lib/integrations/config')) as typeof import('@/lib/integrations/config')).selectedApiKeysOf,
}))

import { encryptSecret } from '@/lib/crypto/secretBox'
import {
  AiKeysExhaustedError,
  createKeyFailoverFetch,
  fetchWithKeyFailover,
  getAiProviderKeyPool,
  getAllAiProviderKeys,
  requireAiProviderKeyOrder,
  resetAiKeyRotation,
  type AiProviderKey,
} from '@/lib/ai/api-keys'

const A = 'key_aaaaaaaaaaaaaaaaaa'
const B = 'key_bbbbbbbbbbbbbbbbbb'
const C = 'key_cccccccccccccccccc'

const stored = (id: string, secret: string, day: number) => ({ id, name: `Chave ${id.slice(-1)}`, secret: encryptSecret(secret), createdAt: new Date(2026, 0, day), updatedAt: new Date(2026, 0, day) })

function ring(selected: string[], extra: Record<string, unknown> = {}) {
  return { integrationId: 'ai_openai', apiKeys: [stored(A, 'sk-a', 1), stored(B, 'sk-b', 2), stored(C, 'sk-c', 3)], selectedApiKeyIds: selected, ...extra }
}

const res = (status: number) => new Response(status === 200 ? '{}' : 'erro', { status })
const keyA: AiProviderKey = { id: A, name: 'A', apiKey: 'sk-a' }
const keyB: AiProviderKey = { id: B, name: 'B', apiKey: 'sk-b' }

beforeEach(() => {
  vi.clearAllMocks()
  resetAiKeyRotation()
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  mocks.getIntegration.mockResolvedValue({ values: {}, secretSources: { apiKey: 'none' } })
})

describe('chaves em uso (rodízio)', () => {
  it('o rodízio são só as chaves em uso, na ordem de cadastro; a que não decifra fica de fora', async () => {
    mocks.loadStored.mockResolvedValue(ring([C, A, B], { apiKeys: [stored(A, 'sk-a', 1), { ...stored(B, 'x', 2), secret: { v: 1, iv: 'a', tag: 'b', ct: 'c' } }, stored(C, 'sk-c', 3)] }))
    expect((await getAiProviderKeyPool('openai')).map((key) => [key.id, key.apiKey])).toEqual([
      [A, 'sk-a'],
      [C, 'sk-c'],
    ])
  })

  it('chaveiro vazio: o rodízio é a chave do .env, sem id', async () => {
    mocks.loadStored.mockResolvedValue(null)
    mocks.getIntegration.mockResolvedValue({ values: { apiKey: 'sk-env' }, secretSources: { apiKey: 'env' } })
    expect(await getAiProviderKeyPool('openai')).toEqual([{ id: null, name: 'Chave do .env', apiKey: 'sk-env' }])
    expect(await getAllAiProviderKeys('openai')).toEqual([{ id: null, name: 'Chave do .env', apiKey: 'sk-env' }])
  })

  it('todas as cadastradas (soma dos créditos) inclui as fora de uso', async () => {
    mocks.loadStored.mockResolvedValue(ring([A]))
    expect((await getAllAiProviderKeys('openai')).map((key) => key.id)).toEqual([A, B, C])
  })

  it('cada uso começa na próxima chave do rodízio (A, B, A…)', async () => {
    mocks.loadStored.mockResolvedValue(ring([A, B]))
    const first = await requireAiProviderKeyOrder('openai')
    const second = await requireAiProviderKeyOrder('openai')
    const third = await requireAiProviderKeyOrder('openai')
    expect([first[0]!.id, second[0]!.id, third[0]!.id]).toEqual([A, B, A])
    expect(second.map((key) => key.id)).toEqual([B, A])
  })

  it('sem chave em uso: erro acionável em pt-BR', async () => {
    mocks.loadStored.mockResolvedValue(ring([]))
    await expect(requireAiProviderKeyOrder('openai')).rejects.toThrow('OpenAI sem chave de API em uso: cadastre e escolha uma chave em Integrações › Inteligência artificial › OpenAI')
  })
})

describe('troca de chave em falha (chamada direta)', () => {
  it('com uma chave só, a resposta volta sem alteração (mesmo 401)', async () => {
    const call = vi.fn(async () => res(401))
    const { response, key } = await fetchWithKeyFailover('openai', call, { keys: [keyA] })
    expect(response.status).toBe(401)
    expect(key).toBe(keyA)
  })

  it('401/402/403/429 passam para a próxima chave; a que respondeu é devolvida', async () => {
    for (const status of [401, 402, 403, 429]) {
      const call = vi.fn(async (attempt: AiProviderKey) => (attempt.id === A ? res(status) : res(200)))
      const { response, key } = await fetchWithKeyFailover('openai', call, { keys: [keyA, keyB] })
      expect(response.status).toBe(200)
      expect(key.id).toBe(B)
    }
  })

  it('todas falhando: AiKeysExhaustedError com a lista e a última tentada', async () => {
    const error = await fetchWithKeyFailover('openai', async (attempt) => res(attempt.id === A ? 401 : 429), { keys: [keyA, keyB] }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AiKeysExhaustedError)
    expect((error as AiKeysExhaustedError).lastKeyId).toBe(B)
    expect((error as Error).message).toBe('Todas as chaves em uso do OpenAI falharam: “A” (HTTP 401, chave recusada), “B” (HTTP 429, limite ou cota).')
  })

  it('5xx e erro de rede não trocam de chave', async () => {
    const call = vi.fn(async () => res(500))
    expect((await fetchWithKeyFailover('openai', call, { keys: [keyA, keyB] })).response.status).toBe(500)
    expect(call).toHaveBeenCalledTimes(1)
    const network = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    await expect(fetchWithKeyFailover('openai', network, { keys: [keyA, keyB] })).rejects.toThrow('fetch failed')
    expect(network).toHaveBeenCalledTimes(1)
  })
})

describe('fetch das SDKs com rodízio', () => {
  it('troca o segredo em todos os cabeçalhos pelo da chave da vez e fixa a que respondeu', async () => {
    const seen: Array<Record<string, string>> = []
    const baseFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = Object.fromEntries(new Headers(init?.headers).entries())
      seen.push(headers)
      return headers.authorization === 'Bearer sk-a' ? res(401) : res(200)
    }) as unknown as typeof fetch
    const keys = createKeyFailoverFetch({ order: [keyA, keyB], label: 'OpenAI', baseFetch })
    expect(keys.initialApiKey).toBe('sk-a')
    const response = await keys.fetch('https://api/x', { method: 'POST', headers: { Authorization: 'Bearer sk-a', 'x-api-key': 'sk-a', 'x-goog-api-key': 'sk-a' }, body: '{}' })
    expect(response.status).toBe(200)
    expect(seen[1]).toMatchObject({ authorization: 'Bearer sk-b', 'x-api-key': 'sk-b', 'x-goog-api-key': 'sk-b' })
    expect(keys.current().id).toBe(B)
    // Próximo passo da geração começa na chave que respondeu.
    await keys.fetch('https://api/x', { method: 'POST', headers: { Authorization: 'Bearer sk-a' }, body: '{}' })
    expect(seen[2]).toMatchObject({ authorization: 'Bearer sk-b' })
  })

  it('reenvia FormData (transcrição) para a próxima chave', async () => {
    const baseFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => (new Headers(init?.headers).get('authorization') === 'Bearer sk-a' ? res(429) : res(200))) as unknown as typeof fetch
    const keys = createKeyFailoverFetch({ order: [keyA, keyB], label: 'OpenAI', baseFetch })
    const body = new FormData()
    body.append('file', new Blob(['audio']), 'a.ogg')
    expect((await keys.fetch('https://api/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer sk-a' }, body })).status).toBe(200)
    expect(baseFetch).toHaveBeenCalledTimes(2)
  })

  it('applyKey acrescenta o cabeçalho próprio do provedor', async () => {
    const baseFetch = vi.fn(async () => res(200)) as unknown as typeof fetch
    const keys = createKeyFailoverFetch({ order: [keyB], label: 'OpenCode Go', baseFetch, applyKey: (headers, key) => headers.set('Authorization', `Bearer ${key.apiKey}`) })
    await keys.fetch('https://go/messages', { method: 'POST', headers: { 'x-api-key': 'sk-b' }, body: '{}' })
    expect(new Headers((vi.mocked(baseFetch).mock.calls[0] as unknown as [string, RequestInit])[1].headers).get('authorization')).toBe('Bearer sk-b')
  })
})
