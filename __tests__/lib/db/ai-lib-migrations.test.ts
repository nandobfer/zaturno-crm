import { randomBytes } from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>(), warn: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logger: { warn: state.warn, info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/store', () => ({ invalidateStoredIntegrations: vi.fn() }))
vi.mock('@/lib/db/models/Integration', () => ({
  Integration: {
    collection: {
      findOne: async ({ integrationId }: { integrationId: string }) => state.docs.get(integrationId) ?? null,
      updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
        const doc = state.docs.get(filter.integrationId as string)
        if (!doc) return { modifiedCount: 0 }
        if ('activeApiKeyId' in filter && (doc.activeApiKeyId ?? null) !== filter.activeApiKeyId) return { modifiedCount: 0 }
        if ('$or' in filter && ((doc.apiKeys as unknown[] | undefined)?.length ?? 0) > 0) return { modifiedCount: 0 }
        Object.assign(doc, update.$set)
        return { modifiedCount: 1 }
      },
    },
  },
}))

import { migrateAiKeyRingPrincipal, principalOf } from '@/lib/db/migrations/ai-key-ring-principal'
import { ENV_KEY_NAME, migrateAiEnvKeysToKeyRing } from '@/lib/db/migrations/ai-env-keys-to-key-ring'
import { consumptionFromUsage } from '@/lib/db/migrations/ai-consumption-backfill'
import { decryptSecret } from '@/lib/crypto/secretBox'

const saved = { ...process.env }
const key = (id: string, createdAt: string) => ({ id, name: id, secret: { v: 1, iv: 'i', tag: 't', ct: 'c' }, createdAt: new Date(createdAt) })

beforeEach(() => {
  state.docs.clear()
  state.warn.mockClear()
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
})

afterEach(() => {
  process.env = { ...saved }
})

/** ZC-75: o chaveiro do módulo /ia exige uma chave principal; o rodízio de antes não tinha. */
describe('migração ai-key-ring-principal', () => {
  it('a principal é a primeira chave em uso pela ordem de cadastro; as em uso continuam em uso', async () => {
    state.docs.set('ai_openai', { apiKeys: [key('key_c', '2026-03-01'), key('key_b', '2026-02-01'), key('key_a', '2026-01-01')], selectedApiKeyIds: ['key_c', 'key_b'] })
    expect(await migrateAiKeyRingPrincipal()).toBe(1)
    expect(state.docs.get('ai_openai')).toMatchObject({ activeApiKeyId: 'key_b', selectedApiKeyIds: ['key_c', 'key_b'] })
  })

  it('sem chave em uso não define principal; principal válida não muda; principal que não existe é trocada', () => {
    expect(principalOf({ apiKeys: [key('key_a', '2026-01-01')], selectedApiKeyIds: [] })).toBeNull()
    expect(principalOf({ apiKeys: [key('key_a', '2026-01-01'), key('key_b', '2026-02-01')], selectedApiKeyIds: ['key_a', 'key_b'], activeApiKeyId: 'key_b' })).toBeNull()
    expect(principalOf({ apiKeys: [key('key_a', '2026-01-01')], selectedApiKeyIds: ['key_a'], activeApiKeyId: 'key_x' })).toBe('key_a')
  })

  it('é idempotente', async () => {
    state.docs.set('ai_jev', { apiKeys: [key('key_a', '2026-01-01')], selectedApiKeyIds: ['key_a'] })
    expect(await migrateAiKeyRingPrincipal()).toBe(1)
    expect(await migrateAiKeyRingPrincipal()).toBe(0)
    expect(state.docs.get('ai_jev')!.activeApiKeyId).toBe('key_a')
  })
})

describe('migração ai-env-keys-to-key-ring', () => {
  it('chaveiro vazio com a chave no .env ganha a "Chave do .env" cifrada, principal e em uso', async () => {
    process.env.GEMINI_API_KEY = 'AIza-segredo'
    state.docs.set('ai_gemini', { integrationId: 'ai_gemini' })
    expect(await migrateAiEnvKeysToKeyRing()).toBe(1)
    const doc = state.docs.get('ai_gemini') as { apiKeys: Array<{ id: string; name: string; secret: never }>; activeApiKeyId: string; selectedApiKeyIds: string[] }
    expect(doc.apiKeys).toHaveLength(1)
    expect(doc.apiKeys[0]!.name).toBe(ENV_KEY_NAME)
    expect(decryptSecret(doc.apiKeys[0]!.secret)).toBe('AIza-segredo')
    expect(doc.activeApiKeyId).toBe(doc.apiKeys[0]!.id)
    expect(doc.selectedApiKeyIds).toEqual([doc.apiKeys[0]!.id])
    expect(JSON.stringify(state.warn.mock.calls)).not.toContain('AIza-segredo')
  })

  it('chaveiro com chave não é tocado; sem variável, nada muda; idempotente', async () => {
    process.env.OPENAI_API_KEY = 'sk-env'
    process.env.ANTHROPIC_API_KEY = 'sk-ant'
    state.docs.set('ai_openai', { integrationId: 'ai_openai', apiKeys: [key('key_a', '2026-01-01')] })
    state.docs.set('ai_anthropic', { integrationId: 'ai_anthropic' })
    state.docs.set('ai_deepseek', { integrationId: 'ai_deepseek' })
    delete process.env.DEEPSEEK_API_KEY
    expect(await migrateAiEnvKeysToKeyRing()).toBe(1)
    expect(state.docs.get('ai_openai')!.apiKeys).toHaveLength(1)
    expect(state.docs.get('ai_deepseek')!.apiKeys).toBeUndefined()
    expect(await migrateAiEnvKeysToKeyRing()).toBe(0)
  })
})

describe('migração ai-consumption-backfill', () => {
  it('copia o registro com a empresa, o custo e a identidade da gravação nova (sem duplicar)', () => {
    const createdAt = new Date('2026-11-01T10:00:00Z')
    const listCost = { usd: 0.01, source: 'models.dev', price: null, estimated: false, missingReason: null }
    expect(consumptionFromUsage({ _id: 'abc', feature: 'summary', companyId: 'c1', provider: 'openai', model: 'gpt-5', apiKeyId: 'key_a', inputTokens: 10, outputTokens: 2, totalTokens: 12, costUsd: 0.002, listCost, createdAt })).toEqual({
      dedupKey: 'zaturno-usage:abc',
      provider: 'openai',
      origin: 'summary',
      subject: 'c1',
      model: 'gpt-5',
      inputTokens: 10,
      outputTokens: 2,
      totalTokens: 12,
      costUsd: 0.002,
      apiKeyId: 'key_a',
      billing: null,
      listCost,
      createdAt,
    })
    expect(consumptionFromUsage({ _id: 'x', feature: 'assistant', provider: 'gemini', model: 'g', createdAt })).toMatchObject({ subject: null, apiKeyId: null, inputTokens: null, costUsd: null })
  })
})
