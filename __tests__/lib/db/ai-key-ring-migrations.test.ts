import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  integrations: new Map<string, Record<string, unknown>>(),
  features: [] as Array<{ feature: string; settings: Record<string, unknown> }>,
  audits: [] as unknown[],
}))

vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/store', () => ({ invalidateStoredIntegrations: vi.fn() }))
vi.mock('@/lib/db/models/Integration', () => ({
  Integration: {
    findOne: ({ integrationId }: { integrationId: string }) => ({ lean: async () => state.integrations.get(integrationId) ?? null }),
    deleteOne: vi.fn(async ({ integrationId }: { integrationId: string }) => ({ deletedCount: state.integrations.delete(integrationId) ? 1 : 0 })),
    updateOne: vi.fn(async ({ integrationId }: { integrationId: string }, update: { $set: Record<string, unknown> }) => {
      const doc = state.integrations.get(integrationId)
      if (!doc || doc.apiKeys !== undefined) return { modifiedCount: 0 }
      Object.assign(doc, update.$set)
      return { modifiedCount: 1 }
    }),
  },
}))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({
  AiFeatureSettings: {
    find: () => ({
      lean: async () =>
        state.features.filter(
          (doc) =>
            doc.settings.provider === 'opencode' ||
            (doc.settings.fallback as { provider?: string } | null)?.provider === 'opencode' ||
            ((doc.settings.fallbacks as Array<{ provider?: string }> | undefined) ?? []).some((item) => item.provider === 'opencode'),
        ),
    }),
    updateOne: vi.fn(async ({ feature }: { feature: string }, update: { $set: { settings: Record<string, unknown> } }) => {
      state.features.find((doc) => doc.feature === feature)!.settings = update.$set.settings
      return {}
    }),
  },
}))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: vi.fn(async (doc: unknown) => state.audits.push(doc)) } }))

import { migrateAiProviderApiKeys, MIGRATED_API_KEY_NAME } from '@/lib/db/migrations/ai-provider-api-keys'
import { moveAiFeaturesOffOpencode, removeOpencodeServerIntegration } from '@/lib/db/migrations/ai-opencode-to-go'

import { SECRET_BOX_VERSION } from '@/lib/crypto/secretBox'

const box = { v: SECRET_BOX_VERSION, iv: 'i', tag: 't', ct: 'c' }

beforeEach(() => {
  state.integrations.clear()
  state.features = []
  state.audits = []
})

describe('migração ai-provider-api-keys', () => {
  it('a API key única vira a "Chave principal" em uso, sem decifrar e mantendo o legado como cópia', async () => {
    state.integrations.set('ai_openai', { integrationId: 'ai_openai', secretValues: { apiKey: box }, updatedBy: 'user_1' })
    expect(await migrateAiProviderApiKeys()).toBe(1)
    const doc = state.integrations.get('ai_openai') as { apiKeys: Array<{ id: string; name: string; secret: unknown }>; activeApiKeyId: string; secretValues: { apiKey: unknown } }
    expect(doc.apiKeys).toHaveLength(1)
    expect(doc.apiKeys[0]).toMatchObject({ name: MIGRATED_API_KEY_NAME, secret: box })
    expect(doc.activeApiKeyId).toBe(doc.apiKeys[0]!.id)
    expect(doc.secretValues.apiKey).toEqual(box)
  })

  it('é idempotente e não toca documentos sem segredo cifrado ou que já têm chaveiro', async () => {
    state.integrations.set('ai_openai', { integrationId: 'ai_openai', secretValues: { apiKey: box } })
    state.integrations.set('ai_gemini', { integrationId: 'ai_gemini', secretValues: { apiKey: null } })
    state.integrations.set('ai_jev', { integrationId: 'ai_jev', secretValues: { apiKey: box }, apiKeys: [] })
    expect(await migrateAiProviderApiKeys()).toBe(1)
    expect(await migrateAiProviderApiKeys()).toBe(0)
    expect(state.integrations.get('ai_gemini')!.apiKeys).toBeUndefined()
    expect(state.integrations.get('ai_jev')!.apiKeys).toEqual([])
  })
})

describe('migração ai-opencode-to-go', () => {
  it('uso com o OpenCode servidor fica sem provedor e desligado, preservando o resto; auditado', async () => {
    state.features = [
      { feature: 'summary', settings: { enabled: true, provider: 'opencode', model: 'anthropic/claude', variant: 'high', instructions: 'minhas', maxLength: 90, fallback: null } },
      { feature: 'classificador-weights', settings: { enabled: true, provider: 'openai', model: 'gpt-5', fallback: { provider: 'opencode', model: 'x', variant: null } } },
      { feature: 'sales-agent', settings: { enabled: true, provider: 'gemini', model: 'g' } },
    ]
    expect(await moveAiFeaturesOffOpencode()).toEqual(['summary', 'classificador-weights'])
    expect(state.features[0]!.settings).toEqual({ enabled: false, provider: null, model: null, variant: null, instructions: 'minhas', maxLength: 90, fallback: null })
    expect(state.features[1]!.settings).toMatchObject({ enabled: true, provider: 'openai', fallback: null })
    expect(state.features[2]!.settings.provider).toBe('gemini')
    expect(state.audits).toHaveLength(2)
    expect(await moveAiFeaturesOffOpencode()).toEqual([])
  })

  it('lista de fallbacks: só os itens com o OpenCode servidor saem, na mesma ordem', async () => {
    const keep = [{ provider: 'anthropic', model: 'a', variant: null }, { provider: 'vercel-gateway', model: 'openai/gpt-5', variant: null }]
    state.features = [{ feature: 'summary', settings: { enabled: true, provider: 'openai', model: 'gpt-5', fallbacks: [keep[0], { provider: 'opencode', model: 'x', variant: null }, keep[1]] } }]
    expect(await moveAiFeaturesOffOpencode()).toEqual(['summary'])
    expect(state.features[0]!.settings).toMatchObject({ enabled: true, provider: 'openai', fallbacks: keep })
    expect(await moveAiFeaturesOffOpencode()).toEqual([])
  })

  it('apaga a integração do OpenCode servidor (com a senha), auditando sem os valores; idempotente', async () => {
    state.integrations.set('ai_opencode', { integrationId: 'ai_opencode', secretValues: { password: box } })
    state.integrations.set('ai_openai', { integrationId: 'ai_openai' })
    expect(await removeOpencodeServerIntegration()).toBe(true)
    expect(state.integrations.has('ai_opencode')).toBe(false)
    expect(state.integrations.has('ai_openai')).toBe(true)
    expect(JSON.stringify(state.audits)).not.toContain('"ct"')
    expect(await removeOpencodeServerIntegration()).toBe(false)
    expect(state.audits).toHaveLength(1)
  })
})
