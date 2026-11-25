import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(),
  publishCompanyEvent: vi.fn(),
  publishToChannels: vi.fn(),
  notify: vi.fn(),
  findScopedConversation: vi.fn(),
  recordConversationEvent: vi.fn(),
}))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompanyEvent, publishToChannels: mocks.publishToChannels, integrationChannel: (id: string) => `private-integration-${id}` }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, `Usuária ${id.slice(0, 4)}`]))) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notify }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.findScopedConversation }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), recordConversationEvent: mocks.recordConversationEvent }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: vi.fn() }))
// O atendimento do turno existe (o reset do contato, ZC-42, apaga a sessão e a porta deixa de gravar).
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { exists: async () => ({ _id: 'sessao' }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: () => ({ select: () => ({ lean: async () => ({ nome: 'Acme' }) }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => ({ select: () => ({ lean: async () => [] }) }), findOne: () => ({ select: () => ({ lean: async () => ({ nome: 'Helena' }) }) }) } }))

import { AGENT_MEMORY_LIMIT, createAgentMemory, deleteAgentMemory, listAgentMemories, updateAgentMemory } from '@/features/ai/server/agent-memory-service'
import { contactMemoryPort, listContactMemories, updateContactMemoryByUser } from '@/features/sales-agent/services/contact-memory-service'
import { getMemoryContext } from '@/features/engramind/server/memory-context'
import { resetEnsuredChannelsForTests } from '@/features/engramind/server/channels'
import { companyChannel, contactChannel, turnChannels } from '@/features/engramind/constants'
import { DomainError } from '@/lib/auth/company-route'
import type { CompanyContext } from '@/lib/auth/context'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const CA = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const CB = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const USER = '0123456789abcdef01234567'
const actor = { userId: USER }

const conversationOf = (companyId: string, contactId: string) => ({ _id: new Types.ObjectId(), companyId: new Types.ObjectId(companyId), contactId: new Types.ObjectId(contactId) })
const ctxOf = (companyId: string) => ({ companyId, auth: { userId: USER, authId: USER } }) as unknown as CompanyContext

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
  resetEnsuredChannelsForTests()
})

describe('memórias globais e da empresa no Engramind', () => {
  it('criar global grava no canal global com a origem da pessoa e entra no contexto do turno', async () => {
    const { memoria } = await createAgentMemory({ escopo: 'global', companyId: null }, 'Nunca prometa prazo de entrega.', actor)
    const stored = env.fake.state.memories.get(memoria.id)!
    expect(stored.channel).toBe('zaturno/vendedor/global')
    expect(stored.origin).toEqual({ source: 'usuario', label: USER })
    expect(stored.key).toMatch(/^mem-/)
    expect(memoria).toMatchObject({ texto: 'Nunca prometa prazo de entrega.', resumo: 'Nunca prometa prazo de entrega.', autor: 'Usuária 0123' })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-integration-ai'], 'ai-memories-updated', { escopo: 'global' })
    expect((await getMemoryContext(A, turnChannels(A, CA).permanentes)).block).toContain('Nunca prometa prazo de entrega.')
  })

  it('criar da empresa cria o canal da empresa na primeira gravação e só ela lê', async () => {
    const { memoria } = await createAgentMemory({ escopo: 'empresa', companyId: A }, 'Atendemos só o Paraná.', actor)
    expect(env.fake.state.memories.get(memoria.id)!.channel).toBe(companyChannel(A))
    expect(env.fake.state.channels.get(companyChannel(A))!.name).toBe('Agente Atendente · Acme')
    expect((await getMemoryContext(A, turnChannels(A, CA).permanentes)).block).toContain('Atendemos só o Paraná.')
    expect((await getMemoryContext(B, turnChannels(B, CB).permanentes)).block).not.toContain('Atendemos só o Paraná.')
    expect(await listAgentMemories({ escopo: 'empresa', companyId: B })).toEqual([])
  })

  it('editar e excluir pelo id só dentro do próprio escopo (id de outra empresa → 404)', async () => {
    const { memoria } = await createAgentMemory({ escopo: 'empresa', companyId: A }, 'Memória da empresa A.', actor)
    await expect(updateAgentMemory({ escopo: 'empresa', companyId: B }, memoria.id, 'invadida', actor)).rejects.toMatchObject({ status: 404 })
    await expect(deleteAgentMemory({ escopo: 'empresa', companyId: B }, memoria.id, actor)).rejects.toMatchObject({ status: 404 })
    expect(env.fake.state.memories.get(memoria.id)!.text).toBe('Memória da empresa A.')
    const { memoria: updated } = await updateAgentMemory({ escopo: 'empresa', companyId: A }, memoria.id, 'Memória revisada.', actor)
    expect(updated.texto).toBe('Memória revisada.')
    await deleteAgentMemory({ escopo: 'empresa', companyId: A }, memoria.id, actor)
    expect(env.fake.state.memories.has(memoria.id)).toBe(false)
  })

  it(`limite de ${AGENT_MEMORY_LIMIT} por escopo`, async () => {
    for (let i = 0; i < AGENT_MEMORY_LIMIT; i++) await createAgentMemory({ escopo: 'global', companyId: null }, `Memória número ${i}.`, actor)
    await expect(createAgentMemory({ escopo: 'global', companyId: null }, 'Uma a mais.', actor)).rejects.toMatchObject({ status: 409, code: 'MEMORY_LIMIT' })
  })

  it('Engramind fora do ar: erro acionável 503 na tela', async () => {
    env.fake.state.down = true
    const error = await createAgentMemory({ escopo: 'global', companyId: null }, 'Qualquer.', actor).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(DomainError)
    expect(error).toMatchObject({ status: 503 })
  })
})

describe('memórias do contato: isolamento entre empresas', () => {
  it('a memória criada pelo agente vai para o canal do contato e só aparece no prompt e na lista daquele contato', async () => {
    const port = contactMemoryPort(conversationOf(A, CA), new Types.ObjectId())
    const saved = await port.create('Prefere pneus Michelin.')
    const stored = env.fake.state.memories.get(saved.id)!
    expect(stored.channel).toBe(contactChannel(A, CA))
    expect(stored.origin).toEqual({ source: 'agente-vendedor', label: 'Agente Atendente' })
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'agente_memoria', dados: expect.objectContaining({ acao: 'criada', memoriaId: saved.id }) }))
    expect((await getMemoryContext(A, turnChannels(A, CA).contato)).block).toContain(`#${saved.id}: Prefere pneus Michelin.`)
    expect((await getMemoryContext(A, turnChannels(A, 'c3c3c3c3c3c3c3c3c3c3c3c3').contato)).block).toBe('')
    expect((await getMemoryContext(B, turnChannels(B, CB).contato)).block).toBe('')
    mocks.findScopedConversation.mockResolvedValue({ contactId: new Types.ObjectId(CA) })
    expect((await listContactMemories(ctxOf(A), 'conv')).map((item) => item.id)).toEqual([saved.id])
    mocks.findScopedConversation.mockResolvedValue({ contactId: new Types.ObjectId(CB) })
    expect(await listContactMemories(ctxOf(B), 'conv')).toEqual([])
  })

  it('o agente da empresa B não altera nem remove memória da empresa A pelo id', async () => {
    const saved = await contactMemoryPort(conversationOf(A, CA), new Types.ObjectId()).create('Fato do contato da empresa A.')
    const portB = contactMemoryPort(conversationOf(B, CB), new Types.ObjectId())
    expect(await portB.update(saved.id, 'invadido')).toBeNull()
    expect(await portB.remove(saved.id)).toBeNull()
    expect(env.fake.state.memories.get(saved.id)).toMatchObject({ text: 'Fato do contato da empresa A.', status: 'active' })
  })

  it('a equipe da empresa B não edita memória do contato da empresa A (404)', async () => {
    const saved = await contactMemoryPort(conversationOf(A, CA), new Types.ObjectId()).create('Fato do contato da empresa A.')
    mocks.findScopedConversation.mockResolvedValue({ contactId: new Types.ObjectId(CB) })
    await expect(updateContactMemoryByUser(ctxOf(B), 'conv', saved.id, 'invadido')).rejects.toMatchObject({ status: 404 })
    expect(env.fake.state.memories.get(saved.id)!.text).toBe('Fato do contato da empresa A.')
  })

  it('o id citado com # no bloco funciona nas ferramentas; remover arquiva', async () => {
    const port = contactMemoryPort(conversationOf(A, CA), new Types.ObjectId())
    const saved = await port.create('Usa a Hilux para trabalho.')
    expect(await port.update(`#${saved.id}`, 'Usa a Hilux 2020 para trabalho.')).toMatchObject({ id: saved.id })
    expect(await port.remove(saved.id)).toMatchObject({ id: saved.id })
    expect(env.fake.state.memories.get(saved.id)!.status).toBe('archived')
  })

  it('no limite de 20, criar arquiva a menos recente', async () => {
    const port = contactMemoryPort(conversationOf(A, CA), new Types.ObjectId())
    const first = await port.create('Memória 0 do contato.')
    for (let i = 1; i < 20; i++) await port.create(`Memória ${i} do contato.`)
    await port.create('Memória nova do contato.')
    expect(env.fake.state.memories.get(first.id)!.status).toBe('archived')
    expect([...env.fake.state.memories.values()].filter((memory) => memory.status === 'active')).toHaveLength(20)
  })
})
