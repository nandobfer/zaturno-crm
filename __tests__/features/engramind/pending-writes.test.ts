import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ warn: vi.fn(), notify: vi.fn(), findScopedConversation: vi.fn() }))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: mocks.warn, error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notify }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.findScopedConversation }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: vi.fn() }))
// O atendimento do turno existe (o reset do contato, ZC-42, apaga a sessão e a porta deixa de gravar).
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { exists: async () => ({ _id: 'sessao' }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: () => ({ select: () => ({ lean: async () => ({ nome: 'Acme' }) }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => ({ select: () => ({ lean: async () => ({ nome: 'Helena' }) }) }) } }))

import { contactMemoryPort, listContactMemories } from '@/features/sales-agent/services/contact-memory-service'
import type { CompanyContext } from '@/lib/auth/context'
import { enqueuePendingWrite, flushPendingWrites, pendingWritesSummary } from '@/features/engramind/server/pending-writes'
import { createBody } from '@/features/engramind/server/memories'
import { resetEnsuredChannelsForTests } from '@/features/engramind/server/channels'
import { contactChannel } from '@/features/engramind/constants'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const CA = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const conversation = { _id: new Types.ObjectId(), companyId: new Types.ObjectId(A), contactId: new Types.ObjectId(CA) }
const port = () => contactMemoryPort(conversation, new Types.ObjectId())
const activeTexts = () => [...env.fake.state.memories.values()].filter((memory) => memory.status === 'active').map((memory) => memory.text)

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
  resetEnsuredChannelsForTests()
})

describe('fila de pendências das memórias do agente', () => {
  it('Engramind fora do ar: a ferramenta enfileira, responde com id pendente e o turno segue', async () => {
    env.fake.state.down = true
    const saved = await port().create('Prefere entrega na fazenda.')
    expect(saved.id).toMatch(/^pendente:ctm-/)
    expect(saved.resumo).toBe('Prefere entrega na fazenda.')
    expect(env.collections.pending.rows).toHaveLength(1)
    expect(env.collections.pending.rows[0]).toMatchObject({ companyId: A, channel: contactChannel(A, CA), op: 'upsert' })
    expect(mocks.warn).toHaveBeenCalledWith(expect.objectContaining({ op: 'upsert' }), expect.stringContaining('fila de pendências'))
  })

  it('volta do ar: a rotina entrega uma vez; repetir não duplica (upsert pela chave)', async () => {
    env.fake.state.down = true
    const saved = await port().create('Prefere entrega na fazenda.')
    env.fake.state.down = false
    expect(await flushPendingWrites()).toEqual({ delivered: 1, failed: 0, remaining: 0 })
    expect(activeTexts()).toEqual(['Prefere entrega na fazenda.'])
    expect(mocks.notify).toHaveBeenCalledWith(A, CA)
    // Mesma gravação de novo (ex.: a entrega anterior chegou mas a resposta se perdeu): a chave é a identidade.
    const key = saved.id.slice('pendente:'.length)
    await enqueuePendingWrite({ companyId: A, contactId: CA, channel: contactChannel(A, CA), op: 'upsert', target: key, body: createBody(contactChannel(A, CA), { text: 'Prefere entrega na fazenda.', key, origin: { source: 'agente-vendedor' } }) }, new Error('perdida'))
    await flushPendingWrites()
    expect(activeTexts()).toEqual(['Prefere entrega na fazenda.'])
  })

  it('a gravação mais nova substitui a pendente; remover a criação pendente apaga da fila', async () => {
    env.fake.state.down = true
    const agent = port()
    const saved = await agent.create('Texto antigo.')
    await agent.update(saved.id, 'Texto novo.')
    expect(env.collections.pending.rows).toHaveLength(1)
    env.fake.state.down = false
    await flushPendingWrites()
    expect(activeTexts()).toEqual(['Texto novo.'])

    env.fake.state.down = true
    const other = await agent.create('Vai sumir.')
    expect(await agent.remove(other.id)).toMatchObject({ id: other.id })
    expect(env.collections.pending.rows).toHaveLength(0)
  })

  it('edição enfileirada de memória de outro canal é descartada na entrega (o canal é conferido)', async () => {
    env.fake.addChannel(contactChannel(B, CA))
    const response = await env.fake.fetch('https://engramind.test/v1/memories', { method: 'POST', headers: { Authorization: `Bearer ${env.values.agentToken}` }, body: JSON.stringify({ channel: contactChannel(B, CA), text: 'Da empresa B.' }) })
    const foreign = ((await response.json()) as { memory: { id: string } }).memory.id
    env.fake.state.down = true
    await port().update(foreign, 'invadido')
    env.fake.state.down = false
    await flushPendingWrites()
    expect(env.fake.state.memories.get(foreign)!.text).toBe('Da empresa B.')
    expect(env.collections.pending.rows).toHaveLength(0)
  })

  it('entrega da fila respeita o limite de 20 por contato: a menos recente é arquivada e a lista mostra as novas', async () => {
    const channel = contactChannel(A, CA)
    const oldest = env.fake.seedMemory(channel, 'Memória 0 do contato.')
    for (let i = 1; i < 20; i++) env.fake.seedMemory(channel, `Memória ${i} do contato.`)
    env.fake.state.down = true
    await port().create('Criada com o Engramind fora.')
    await port().create('Outra criada com o Engramind fora.')
    env.fake.state.down = false
    expect(await flushPendingWrites()).toMatchObject({ delivered: 2, remaining: 0 })
    expect(activeTexts()).toHaveLength(20)
    expect(env.fake.state.memories.get(oldest)!.status).toBe('archived')
    expect(activeTexts()).toEqual(expect.arrayContaining(['Criada com o Engramind fora.', 'Outra criada com o Engramind fora.']))
    mocks.findScopedConversation.mockResolvedValue({ contactId: new Types.ObjectId(CA) })
    const list = await listContactMemories({ companyId: A, auth: { userId: 'u1' } } as unknown as CompanyContext, 'conv')
    expect(list).toHaveLength(20)
    expect(list.map((item) => item.texto).slice(-2)).toEqual(['Criada com o Engramind fora.', 'Outra criada com o Engramind fora.'])
  })

  it('entregar de novo uma criação já entregue (mesma chave) não arquiva nenhuma outra', async () => {
    const channel = contactChannel(A, CA)
    for (let i = 0; i < 19; i++) env.fake.seedMemory(channel, `Memória ${i} do contato.`)
    env.fake.state.down = true
    const saved = await port().create('Vigésima memória.')
    env.fake.state.down = false
    await flushPendingWrites()
    const key = saved.id.slice('pendente:'.length)
    await enqueuePendingWrite({ companyId: A, contactId: CA, channel, op: 'upsert', target: key, body: createBody(channel, { text: 'Vigésima memória.', key, origin: { source: 'agente-vendedor' } }) }, new Error('perdida'))
    await flushPendingWrites()
    expect(activeTexts()).toHaveLength(20)
  })

  it('recusa de validação vira falha visível; Engramind ainda fora mantém na fila', async () => {
    await enqueuePendingWrite({ companyId: A, contactId: CA, channel: contactChannel(A, CA), op: 'upsert', target: 'ctm-x', body: { text: 'ab' } }, new Error('offline'))
    expect(await flushPendingWrites()).toMatchObject({ delivered: 0, failed: 1, remaining: 1 })
    expect((await pendingWritesSummary()).failures[0]).toMatchObject({ failed: true })

    env.collections.pending.rows.splice(0)
    await enqueuePendingWrite({ companyId: A, contactId: CA, channel: contactChannel(A, CA), op: 'upsert', target: 'ctm-y', body: { text: 'Texto válido.' } }, new Error('offline'))
    env.fake.state.down = true
    expect(await flushPendingWrites()).toMatchObject({ delivered: 0, failed: 0, remaining: 1 })
    expect(env.collections.pending.rows[0]).toMatchObject({ failed: false })
  })
})
