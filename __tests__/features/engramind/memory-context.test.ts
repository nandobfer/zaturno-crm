import { beforeEach, describe, expect, it, vi } from 'vitest'

const logs = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => logs }))

import { getMemoryContext, markContextDirty, memoryContextHealth } from '@/features/engramind/server/memory-context'
import { companyChannel, contactChannel, turnChannels } from '@/features/engramind/constants'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const C1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'

async function seed(channel: string, text: string) {
  env.fake.addChannel(channel)
  const response = await env.fake.fetch('https://engramind.test/v1/memories', { method: 'POST', headers: { Authorization: `Bearer ${env.values.agentToken}` }, body: JSON.stringify({ channel, text }) })
  return ((await response.json()) as { memory: { id: string } }).memory.id
}

const contextRequests = () => env.fake.state.requests.filter((request) => request.path.startsWith('/v1/context'))

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
})

describe('contexto das memórias do turno (Engramind)', () => {
  it('pede o bloco tagged nos canais do turno e guarda no cache', async () => {
    await seed('zaturno/vendedor/global', 'Trate o cliente por você.')
    await seed(companyChannel(A), 'Não atendemos frota acima de 50.')
    const result = await getMemoryContext(A, turnChannels(A, C1).permanentes)
    expect(result.source).toBe('live')
    expect(result.block).toContain('Trate o cliente por você.')
    expect(result.block).toContain('Não atendemos frota acima de 50.')
    expect(contextRequests()[0]!.path).toContain('format=tagged')
    expect(env.collections.cache.rows).toHaveLength(1)
    expect((await memoryContextHealth()).unavailable).toBe(false)
  })

  it('304 reaproveita o bloco em cache (If-None-Match)', async () => {
    await seed(companyChannel(A), 'Memória da empresa.')
    await getMemoryContext(A, [companyChannel(A)])
    const second = await getMemoryContext(A, [companyChannel(A)])
    expect(contextRequests()[1]!.headers['if-none-match']).toBeTruthy()
    expect(second).toMatchObject({ source: 'live' })
    expect(second.block).toContain('Memória da empresa.')
  })

  it('canal sujo pelo webhook volta a ser pedido sem If-None-Match', async () => {
    await getMemoryContext(A, [companyChannel(A)])
    await markContextDirty(companyChannel(A))
    await getMemoryContext(A, [companyChannel(A)])
    expect(contextRequests()[1]!.headers['if-none-match']).toBeUndefined()
  })

  it('Engramind fora do ar: usa o último bloco em cache, loga warn e marca a saúde', async () => {
    await seed(contactChannel(A, C1), 'Prefere entrega na fazenda.')
    await getMemoryContext(A, [contactChannel(A, C1)])
    env.fake.state.down = true
    const result = await getMemoryContext(A, [contactChannel(A, C1)])
    expect(result.source).toBe('cache')
    expect(result.block).toContain('Prefere entrega na fazenda.')
    expect(logs.warn).toHaveBeenCalledWith(expect.objectContaining({ cache: true }), expect.stringContaining('usa o cache'))
    const health = await memoryContextHealth()
    expect(health.unavailable).toBe(true)
    expect(health.since).not.toBeNull()
  })

  it('fora do ar e sem cache: turno sem memórias, sem lançar', async () => {
    env.fake.state.down = true
    await expect(getMemoryContext(A, [companyChannel(A)])).resolves.toMatchObject({ block: '', source: 'none' })
  })

  it('integração não configurada: sem memórias e sem chamar o Engramind', async () => {
    env.values = {}
    await expect(getMemoryContext(A, [companyChannel(A)])).resolves.toMatchObject({ block: '', source: 'none', reason: 'Engramind não configurado' })
    expect(env.fake.state.requests).toHaveLength(0)
  })

  it('seleção de outra empresa ou vazia nunca chega ao Engramind', async () => {
    await expect(getMemoryContext(A, [])).resolves.toMatchObject({ source: 'none' })
    await expect(getMemoryContext(A, [companyChannel('bbbbbbbbbbbbbbbbbbbbbbbb')])).resolves.toMatchObject({ source: 'none' })
    expect(contextRequests()).toHaveLength(0)
  })
})
