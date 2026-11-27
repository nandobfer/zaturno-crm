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
  it('grava o consumo e avisa a aba Consumo (canal da integração do provedor) e o painel de custos (canal da IA)', async () => {
    await recordAiUsage({ ...base, provider: 'jev', usage: { inputTokens: 100, outputTokens: 2 } })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ provider: 'jev', inputTokens: 100, outputTokens: 2, totalTokens: 102 }))
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-ai_jev', 'private-integration-ai'], 'ai-usage-recorded', { provider: 'jev' })
  })

  it('grava o custo informado pelo provedor; sem custo (ou inválido) fica null, nunca zero', async () => {
    await recordAiUsage({ ...base, provider: 'vercel-gateway', costUsd: 0.0042 })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ provider: 'vercel-gateway', costUsd: 0.0042 }))
    expect(mocks.publish).toHaveBeenLastCalledWith(['private-integration-ai_vercel_gateway', 'private-integration-ai'], 'ai-usage-recorded', { provider: 'vercel-gateway' })
    await recordAiUsage({ ...base, provider: 'vercel-gateway' })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ costUsd: null }))
    await recordAiUsage({ ...base, provider: 'vercel-gateway', costUsd: Number.NaN })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ costUsd: null }))
  })

  it('ZC-63: grava custo de tabela, tokens separados, início e o informado pelo Go', async () => {
    const listCost = { usd: 0.01, source: 'opencode-go-response', price: null, estimated: false, missingReason: null }
    const tokenDetails = { noCache: 80, cacheRead: 20, cacheWrite: null, output: 2, reasoning: 1 }
    const billing = { source: 'go', allowanceUsd: 0.004, listCostUsd: 0.01 }
    const startedAt = new Date('2026-11-23T02:00:00Z')
    await recordAiUsage({ ...base, provider: 'opencode-go', usage: { inputTokens: 100, outputTokens: 2 }, costUsd: 0.005, listCost: listCost as never, tokenDetails, billing, startedAt })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ listCost, tokenDetails, billing, startedAt, costUsd: 0.005 }))
  })

  it('ZC-63: falha sem tokens não tem custo (listCost null, fora dos parciais); com tokens recebe o preço', async () => {
    await recordAiUsage({ ...base, provider: 'gemini', ok: false, error: 'recusado', listCost: { usd: null, source: 'models.dev', price: null, estimated: false, missingReason: 'x' } as never })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ listCost: null }))
    const priced = { usd: 0.2, source: 'models.dev', price: null, estimated: false, missingReason: null }
    await recordAiUsage({ ...base, provider: 'gemini', ok: false, error: 'cortado', usage: { inputTokens: 10, outputTokens: 0 }, listCost: priced as never })
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ listCost: priced }))
    // Sem custo calculado (registro antigo): o campo fica ausente, para a estimativa do histórico.
    await recordAiUsage({ ...base, provider: 'gemini' })
    expect(mocks.create.mock.calls.at(-1)![0]).not.toHaveProperty('listCost')
  })

  it('não publica quando a gravação falha e nunca lança', async () => {
    mocks.create.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(recordAiUsage({ ...base, provider: 'gemini' })).resolves.toBeUndefined()
    expect(mocks.publish).not.toHaveBeenCalled()
    expect(mocks.warn).toHaveBeenCalled()
  })
})
