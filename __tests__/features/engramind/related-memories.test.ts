import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn() } }))

import { onRelatedMemoryEvent, RELATED_BUDGET, scopeRelatedMemories } from '@/features/engramind/server/related-memories'
import { agentClient } from '@/features/engramind/server/memories'
import { companyChannel } from '@/features/engramind/constants'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
})

describe('similares dos universos (ZC-36)', () => {
  it('lê o `similar` de cada memória (nunca /v1/hints) e devolve só o escopo', async () => {
    const m1 = env.fake.seedMemory(companyChannel(A), 'Atendemos só o Paraná.')
    const m2 = env.fake.seedMemory(companyChannel(A), 'Só atendemos no Paraná e em SC.')
    const outside = env.fake.seedMemory(companyChannel(B), 'Outra empresa.')
    env.fake.state.similar.set(m1, [{ id: m2, channel: companyChannel(A), score: 0.9 }, { id: outside, channel: companyChannel(B), score: 0.8 }])
    env.fake.state.similar.set(m2, [{ id: m1, channel: companyChannel(A), score: 0.9 }])
    const result = await scopeRelatedMemories([companyChannel(A)], await agentClient())
    expect(result).toEqual({ related: { [m1]: [{ id: m2, score: 0.9 }], [m2]: [{ id: m1, score: 0.9 }] }, pending: false })
    expect(env.fake.state.requests.some((request) => request.path.startsWith('/v1/hints'))).toBe(false)
    expect(env.collections.related.rows.find((row) => row._id === m1)).toMatchObject({ channel: companyChannel(A), companyId: A })
  })

  it('calcula no máximo o orçamento por pedido e avisa que falta (pending)', async () => {
    for (let index = 0; index < RELATED_BUDGET + 5; index++) env.fake.seedMemory(companyChannel(A), `Memória número ${index}.`)
    const client = await agentClient()
    const first = await scopeRelatedMemories([companyChannel(A)], client)
    expect(first.pending).toBe(true)
    expect(env.collections.related.rows).toHaveLength(RELATED_BUDGET)
    const second = await scopeRelatedMemories([companyChannel(A)], client)
    expect(second.pending).toBe(false)
    expect(env.collections.related.rows).toHaveLength(RELATED_BUDGET + 5)
  })

  it('webhook: memória editada é recalculada; removida sai do cache e das listas das outras', async () => {
    const m1 = env.fake.seedMemory(companyChannel(A), 'Primeira.')
    const m2 = env.fake.seedMemory(companyChannel(A), 'Segunda.')
    env.fake.state.similar.set(m1, [{ id: m2, channel: companyChannel(A), score: 0.7 }])
    await scopeRelatedMemories([companyChannel(A)], await agentClient())
    env.fake.state.similar.set(m2, [{ id: m1, channel: companyChannel(A), score: 0.6 }])
    expect(await onRelatedMemoryEvent({ type: 'memory.updated', channel: companyChannel(A), memory_ids: [m2] })).toBe(true)
    expect(env.collections.related.rows.find((row) => row._id === m2)).toMatchObject({ related: [{ id: m1, score: 0.6 }] })
    expect(await onRelatedMemoryEvent({ type: 'memory.deleted', channel: companyChannel(A), memory_ids: [m2] })).toBe(true)
    expect(env.collections.related.rows.find((row) => row._id === m2)).toBeUndefined()
    expect(env.collections.related.rows.find((row) => row._id === m1)).toMatchObject({ related: [] })
  })

  it('canal fora das redes do CRM é ignorado', async () => {
    expect(await onRelatedMemoryEvent({ type: 'memory.created', channel: 'outro-app/global', memory_ids: ['m_1'] })).toBe(false)
  })
})
