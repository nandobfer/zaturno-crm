import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-84: o título da conversa do Assistente gera com a empresa do TURNO (a mesma da resposta), não com a da criação da
 * conversa: a conversa é pessoal e pode ser retomada em outra empresa ou no painel da plataforma.
 */

const SESSION = 'dddddddddddddddddddddddd'
const COMPANY_A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const COMPANY_B = 'bbbbbbbbbbbbbbbbbbbbbbbb'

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
  beforeEach(() => {
    // Conversa criada na empresa A.
    mocks.session = { _id: SESSION, title: '', titleSource: 'auto', summary: '', createdAt: new Date(), companyId: COMPANY_A }
  })

  it('turno na empresa da conversa: gera com ela', async () => {
    await refreshSessionTitle(SESSION, 'u1', COMPANY_A, settings, turn)
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ usage: { feature: 'assistant-title', companyId: COMPANY_A } }))
  })

  it('conversa retomada na empresa B: gera com B, como a resposta', async () => {
    await refreshSessionTitle(SESSION, 'u1', COMPANY_B, settings, turn)
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ usage: { feature: 'assistant-title', companyId: COMPANY_B } }))
  })

  it('conversa retomada no painel da plataforma: gera sem empresa (id de reserva do provedor)', async () => {
    await refreshSessionTitle(SESSION, 'u1', null, settings, turn)
    expect(mocks.generateAi).toHaveBeenCalledWith(expect.objectContaining({ usage: { feature: 'assistant-title' } }))
  })
})
