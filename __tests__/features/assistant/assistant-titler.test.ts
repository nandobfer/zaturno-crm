import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-84: o título da conversa do Assistente gera com a empresa da sessão (usuário final da IA e consumo). */

const SESSION = 'dddddddddddddddddddddddd'
const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'

const mocks = vi.hoisted(() => ({ generateAi: vi.fn(async () => ({ ok: true, text: '{"title":"T","summary":"S"}', durationMs: 1, usedFallback: false })), session: null as Record<string, unknown> | null }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generateAi }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/assistant/server/sessions', () => ({ publishSessionUpdated: vi.fn() }))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: {
    findById: () => ({ select: () => ({ lean: async () => mocks.session }) }),
    updateOne: vi.fn(async () => undefined),
  },
}))

import { refreshSessionTitle } from '@/features/assistant/server/titler'

const settings = { provider: 'openai', model: 'gpt-5', variant: null, title: { provider: null, model: null, variant: null }, titleInstructions: 'x' } as unknown as Parameters<typeof refreshSessionTitle>[2]
const turn = { userText: 'Oi', assistantText: 'Olá' }

beforeEach(() => vi.clearAllMocks())

describe('título da conversa do Assistente', () => {
  it('conversa de uma empresa: gera com a empresa da sessão', async () => {
    mocks.session = { _id: SESSION, title: '', titleSource: 'auto', summary: '', createdAt: new Date(), companyId: COMPANY }
    await refreshSessionTitle(SESSION, 'u1', settings, turn)
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ usage: { feature: 'assistant-title', companyId: COMPANY } }))
  })

  it('conversa sem empresa (painel da plataforma): gera sem empresa', async () => {
    mocks.session = { _id: SESSION, title: '', titleSource: 'auto', summary: '', createdAt: new Date(), companyId: null }
    await refreshSessionTitle(SESSION, 'u1', settings, turn)
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ usage: { feature: 'assistant-title' } }))
  })
})
