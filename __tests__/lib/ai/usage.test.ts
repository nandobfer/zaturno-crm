import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(async () => ({})),
  publish: vi.fn(async () => undefined),
  warn: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/AiUsageLog', () => ({ AiUsageLog: { create: mocks.create } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: mocks.warn, error: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))

import { recordAiUsage } from '@/lib/ai/usage'

const base = { feature: 'sales-agent', companyId: 'c1', model: 'jev-latest', ok: true, error: null, durationMs: 90 }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('recordAiUsage', () => {
  it('grava o consumo e avisa a aba Consumo no canal privado da integração do provedor', async () => {
    await recordAiUsage({ ...base, provider: 'jev', usage: { inputTokens: 100, outputTokens: 2 } })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ provider: 'jev', inputTokens: 100, outputTokens: 2, totalTokens: 102 }))
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-ai_jev'], 'ai-usage-recorded', { provider: 'jev' })
  })

  it('grava o custo informado pelo provedor; sem custo (ou inválido) fica null, nunca zero', async () => {
    await recordAiUsage({ ...base, provider: 'vercel-gateway', costUsd: 0.0042 })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ provider: 'vercel-gateway', costUsd: 0.0042 }))
    expect(mocks.publish).toHaveBeenLastCalledWith(['private-integration-ai_vercel_gateway'], 'ai-usage-recorded', { provider: 'vercel-gateway' })
    await recordAiUsage({ ...base, provider: 'vercel-gateway' })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ costUsd: null }))
    await recordAiUsage({ ...base, provider: 'vercel-gateway', costUsd: Number.NaN })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ costUsd: null }))
  })

  it('não publica quando a gravação falha e nunca lança', async () => {
    mocks.create.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(recordAiUsage({ ...base, provider: 'gemini' })).resolves.toBeUndefined()
    expect(mocks.publish).not.toHaveBeenCalled()
    expect(mocks.warn).toHaveBeenCalled()
  })
})
