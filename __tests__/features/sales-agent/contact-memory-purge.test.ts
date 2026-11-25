import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ sessionExists: true }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: vi.fn() }))
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { exists: async () => (mocks.sessionExists ? { _id: 'sessao' } : null) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: () => ({ select: () => ({ lean: async () => ({ nome: 'Acme' }) }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => ({ select: () => ({ lean: async () => ({ nome: 'Helena' }) }) }) } }))

import { contactMemoryPort, purgeContactMemories } from '@/features/sales-agent/services/contact-memory-service'
import { contactChannel } from '@/features/engramind/constants'
import { IDS } from '../../helpers/auth'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

/**
 * Reset do atendimento do contato (ZC-42): as memórias do Agente Atendente sobre o contato saem DE VEZ (todos os
 * status), junto com as pendências do canal e o bloco em cache — o próximo turno não as vê nem numa queda.
 */

const CT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const OTHER = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const channel = contactChannel(IDS.companyA, CT)

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
  mocks.sessionExists = true
})

describe('purgeContactMemories', () => {
  it('exclui ativas, fixadas e arquivadas do contato; não toca no canal de outro contato', async () => {
    const active = env.fake.seedMemory(channel, 'Prefere falar pela manhã.')
    const pinned = env.fake.seedMemory(channel, 'Frota de 12 caminhões.')
    const archived = env.fake.seedMemory(channel, 'Já comprou pneus em 2024.')
    env.fake.state.memories.get(pinned)!.status = 'permanent'
    env.fake.state.memories.get(archived)!.status = 'archived'
    const foreign = env.fake.seedMemory(contactChannel(IDS.companyA, OTHER), 'Outro contato.')

    const result = await purgeContactMemories(IDS.companyA, CT)

    expect(result).toEqual({ memorias: 3, pendencias: 0 })
    for (const id of [active, pinned, archived]) expect(env.fake.state.memories.has(id)).toBe(false)
    expect(env.fake.state.memories.has(foreign)).toBe(true)
    // Repetir não encontra mais nada.
    expect(await purgeContactMemories(IDS.companyA, CT)).toEqual({ memorias: 0, pendencias: 0 })
  })

  it('descarta as pendências do canal e o cache de contexto que o inclui (só os do contato)', async () => {
    const otherChannel = contactChannel(IDS.companyA, OTHER)
    env.collections.pending.rows.push({ _id: `${channel}:k1`, channel, op: 'upsert' }, { _id: `${otherChannel}:k2`, channel: otherChannel, op: 'upsert' })
    env.collections.cache.rows.push({ _id: 'c1', channels: ['zaturno/vendedor/global', channel], content: 'antigo' }, { _id: 'c2', channels: [otherChannel], content: 'outro' })

    expect(await purgeContactMemories(IDS.companyA, CT)).toEqual({ memorias: 0, pendencias: 1 })
    expect(env.collections.pending.rows.map((row) => row._id)).toEqual([`${otherChannel}:k2`])
    expect(env.collections.cache.rows.map((row) => row._id)).toEqual(['c2'])
  })

  it('Engramind fora do ar → 503 acionável, sem descartar pendências nem cache', async () => {
    env.fake.seedMemory(channel, 'Prefere falar pela manhã.')
    env.collections.pending.rows.push({ _id: `${channel}:k1`, channel, op: 'upsert' })
    env.fake.state.down = true
    await expect(purgeContactMemories(IDS.companyA, CT)).rejects.toMatchObject({ status: 503 })
    expect(env.collections.pending.rows).toHaveLength(1)
  })

  it('turno em preparo depois do reset (sessão apagada): a porta do agente não grava, edita nem remove memória', async () => {
    const conversation = { _id: new Types.ObjectId(), companyId: new Types.ObjectId(IDS.companyA), contactId: new Types.ObjectId(CT) }
    const existing = env.fake.seedMemory(channel, 'Prefere falar pela manhã.')
    const port = contactMemoryPort(conversation, new Types.ObjectId())
    mocks.sessionExists = false

    const created = await port.create('Frota de 12 caminhões.')
    expect(created.id).toBe('descartada')
    expect(await port.update(existing, 'Texto novo.')).toBeNull()
    expect(await port.remove(existing)).toBeNull()
    expect([...env.fake.state.memories.values()].map((memory) => memory.text)).toEqual(['Prefere falar pela manhã.'])
    expect(env.collections.pending.rows).toHaveLength(0)

    // Com o atendimento existindo, grava normalmente.
    mocks.sessionExists = true
    env.fake.addChannel(channel)
    expect((await port.create('Frota de 12 caminhões.')).id).toMatch(/^m_/)
  })

  it('integração não configurada: nada no Engramind, segue com zero memórias', async () => {
    env.values = {}
    expect(await purgeContactMemories(IDS.companyA, CT)).toEqual({ memorias: 0, pendencias: 0 })
  })
})
