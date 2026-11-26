import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ docs: [] as Array<{ feature: string; settings: Record<string, unknown> | null }> }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({
  AiFeatureSettings: {
    find: () => ({ select: () => ({ lean: async () => state.docs.map((doc) => ({ ...doc })) }) }),
    updateOne: vi.fn(async (query: { feature: string }, update: { $set: { settings: Record<string, unknown> } }) => {
      const doc = state.docs.find((item) => item.feature === query.feature)
      if (doc) doc.settings = update.$set.settings
      return {}
    }),
  },
}))

import { migrateAiFallbackLists, toFallbackListSettings } from '@/lib/db/migrations/ai-fallback-list'

const reserva = { provider: 'anthropic', model: 'claude-sonnet', variant: null }

beforeEach(() => {
  state.docs = []
})

describe('toFallbackListSettings', () => {
  it('um fallback vira lista de um item; null ou ausente vira lista vazia', () => {
    expect(toFallbackListSettings({ provider: 'openai', fallback: reserva })).toEqual({ next: { provider: 'openai', fallbacks: [reserva] }, changed: true })
    expect(toFallbackListSettings({ provider: 'openai', fallback: null }).next).toEqual({ provider: 'openai', fallbacks: [] })
    expect(toFallbackListSettings({ provider: 'openai' }).next).toEqual({ provider: 'openai', fallbacks: [] })
  })

  it('converte tamb\u00e9m as Decis\u00f5es com o JEV', () => {
    const jevItem = { provider: 'jev', model: 'jev-preview', variant: null }
    expect(toFallbackListSettings({ fallbacks: [], jev: { enabled: true, model: 'jev-latest', fallback: jevItem } })).toEqual({
      next: { fallbacks: [], jev: { enabled: true, model: 'jev-latest', fallbacks: [jevItem] } },
      changed: true,
    })
  })

  it('j\u00e1 na lista: nada muda', () => {
    expect(toFallbackListSettings({ fallbacks: [reserva], jev: { enabled: false, model: null, fallbacks: [] } }).changed).toBe(false)
  })
})

describe('migra\u00e7\u00e3o ai-fallback-list', () => {
  it('regrava s\u00f3 os usos no formato antigo, sem perder nada, e \u00e9 idempotente', async () => {
    state.docs = [
      { feature: 'summary', settings: { enabled: true, provider: 'openai', model: 'gpt-5', instructions: 'minhas', fallback: reserva } },
      { feature: 'garimpeiro-weights', settings: { enabled: false, provider: null, model: null, fallback: null } },
      { feature: 'transcription', settings: { enabled: true, provider: 'openai', model: 'whisper-1', modo: 'dedicado', fallbacks: [] } },
      { feature: 'garimpeiro', settings: null },
    ]
    expect(await migrateAiFallbackLists()).toEqual(['summary', 'garimpeiro-weights'])
    expect(state.docs[0]!.settings).toEqual({ enabled: true, provider: 'openai', model: 'gpt-5', instructions: 'minhas', fallbacks: [reserva] })
    expect(state.docs[1]!.settings).toEqual({ enabled: false, provider: null, model: null, fallbacks: [] })
    expect(await migrateAiFallbackLists()).toEqual([])
  })
})
