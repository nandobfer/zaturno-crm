import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  docs: {} as Record<string, { settings: Record<string, unknown>; updatedAt: Date }>,
  updateOne: vi.fn(async () => ({})),
  afterResponse: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn(async () => undefined) }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: vi.fn(async () => undefined) }))
vi.mock('@/lib/ai/catalog', () => ({ isAiProviderConfigured: vi.fn(async () => true) }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.afterResponse }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({
  AiFeatureSettings: { findOne: (filter: { feature: string }) => ({ lean: async () => mocks.docs[filter.feature] ?? null }), updateOne: mocks.updateOne },
}))

import { availabilityOf, clearAiFeatureCache, getAiFeature, isGarimpeiroGlobalOn, saveAiFeature } from '@/features/ai/server/settings'
import { GARIMPEIRO_GLOBAL_OFF_REASON } from '@/features/ai/constants'

const subagent = { enabled: true, provider: 'gemini' as const, model: 'gemini-2.5-flash' }

beforeEach(() => {
  clearAiFeatureCache()
  mocks.docs = {}
  vi.clearAllMocks()
})

describe('interruptor global do Agente Garimpeiro', () => {
  it('nasce desligado, sem provedor nem modelo', async () => {
    const dto = await getAiFeature('garimpeiro')
    expect(dto.settings).toEqual({ enabled: false })
    expect(dto.availability).toEqual({ available: false, reason: GARIMPEIRO_GLOBAL_OFF_REASON })
    expect(await isGarimpeiroGlobalOn()).toBe(false)
  })

  it('ligado, fica disponível só pelo interruptor', async () => {
    mocks.docs.garimpeiro = { settings: { enabled: true }, updatedAt: new Date() }
    expect((await getAiFeature('garimpeiro')).availability).toEqual({ available: true, reason: null })
  })

  it('desligado, os subagentes ficam indisponíveis com o motivo, mesmo ligados e configurados', async () => {
    expect(await availabilityOf('garimpeiro-explanation', subagent)).toEqual({ available: false, reason: GARIMPEIRO_GLOBAL_OFF_REASON })
    mocks.docs.garimpeiro = { settings: { enabled: true }, updatedAt: new Date() }
    clearAiFeatureCache()
    expect(await availabilityOf('garimpeiro-explanation', subagent)).toEqual({ available: true, reason: null })
  })

  it('outros usos não dependem do Garimpeiro', async () => {
    expect((await availabilityOf('summary', subagent)).available).toBe(true)
  })

  it('mudar o interruptor avisa as empresas depois da resposta; salvar igual não', async () => {
    await saveAiFeature('garimpeiro', { enabled: true }, { userId: 'u1' })
    expect(mocks.afterResponse).toHaveBeenCalledWith('garimpeiro-global', expect.any(Function))
    mocks.afterResponse.mockClear()
    mocks.docs.garimpeiro = { settings: { enabled: true }, updatedAt: new Date() }
    clearAiFeatureCache()
    await saveAiFeature('garimpeiro', { enabled: true }, { userId: 'u1' })
    expect(mocks.afterResponse).not.toHaveBeenCalled()
  })
})
