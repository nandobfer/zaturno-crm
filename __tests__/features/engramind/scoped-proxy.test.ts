import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(),
  publishCompanyEvent: vi.fn(),
  publishToChannels: vi.fn(),
  notify: vi.fn(),
  findScopedConversation: vi.fn(),
  findScopedClient: vi.fn(),
  contacts: [] as Array<{ _id: unknown; nome?: string }>,
  companyName: 'Acme' as string | null,
}))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompanyEvent, publishToChannels: mocks.publishToChannels, integrationChannel: (id: string) => `private-integration-${id}` }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn() } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, 'Maria']))) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notify }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.findScopedConversation }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: mocks.findScopedClient }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: () => ({ select: () => ({ lean: async () => (mocks.companyName === null ? { nome: '' } : { nome: mocks.companyName }) }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    find: () => ({ select: () => ({ lean: async () => mocks.contacts }) }),
    findOne: (filter: { _id: unknown }) => ({ select: () => ({ lean: async () => mocks.contacts.find((contact) => String(contact._id) === String(filter._id)) ?? null }) }),
  },
}))
vi.mock('@/lib/db/models/User', () => ({ User: { exists: vi.fn(async () => ({ _id: 'x' })) } }))

import { handleScopedEngramind, WRITE_FORBIDDEN_MESSAGE, type AgentMemoryScope } from '@/features/engramind/server/scoped-proxy'
import { resolveAdminMemoryScope, resolveCompanyMemoryScope } from '@/features/engramind/server/agent-memory-scopes'
import { resetEnsuredChannelsForTests } from '@/features/engramind/server/channels'
import { CONTACT_MEMORY_LIMIT, GLOBAL_CHANNEL, companyChannel, contactChannel } from '@/features/engramind/constants'
import type { AuthContext, CompanyContext } from '@/lib/auth/context'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const CA1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const CA2 = 'c3c3c3c3c3c3c3c3c3c3c3c3'
const CB = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const USER = '0123456789abcdef01234567'
const OBJECT_ID = /[a-f0-9]{24}/

function ctxOf(companyId: string, permissions: string[]) {
  const set = new Set(permissions)
  return {
    companyId,
    auth: { userId: USER, authId: USER },
    can: (key: string) => set.has(key),
    scope: async () => ({ allowed: true, dimensions: {} }),
  } as unknown as CompanyContext
}

const authOf = (companyAccess: 'all' | 'linked', permissions: string[]) => {
  const set = new Set(permissions)
  return { userId: USER, authId: USER, companyAccess, can: (key: string) => set.has(key) } as unknown as AuthContext
}

const call = (scope: AgentMemoryScope, method: string, path: string, body: unknown = {}, query: Record<string, string> = {}) =>
  handleScopedEngramind(scope, { method, segments: path.split('/').map(decodeURIComponent), query, body })

beforeEach(() => {
  vi.clearAllMocks()
  resetEngramindEnv()
  resetEnsuredChannelsForTests()
  mocks.companyName = 'Acme'
  mocks.contacts = [{ _id: new Types.ObjectId(CA1), nome: 'Helena' }]
  mocks.findScopedConversation.mockResolvedValue({ _id: new Types.ObjectId(), companyId: new Types.ObjectId(A), contactId: new Types.ObjectId(CA1) })
  mocks.findScopedClient.mockResolvedValue({ _id: new Types.ObjectId() })
})

describe('isolamento do proxy dos universos (ZC-36)', () => {
  it('lista só as memórias do escopo, mesmo pedindo canais de outra empresa', async () => {
    const own = env.fake.seedMemory(companyChannel(A), 'Atendemos só o Paraná.')
    env.fake.seedMemory(companyChannel(B), 'Segredo da empresa B.')
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['sales_agent.configure']), { kind: 'empresa' })
    const result = (await call(scope, 'GET', 'memories', {}, { channels: companyChannel(B), status: 'active,permanent,archived' })) as { memories: { id: string }[] }
    expect(result.memories.map((memory) => memory.id)).toEqual([own])
    const request = env.fake.state.requests.find((item) => item.path.startsWith('/v1/memories?'))!
    expect(decodeURIComponent(request.path)).toContain(`channels=${companyChannel(A)}`)
    expect(decodeURIComponent(request.path)).not.toContain(companyChannel(B))
  })

  it('memória de outra empresa pelo id → 404 sem dados (ler, editar, excluir, fixar)', async () => {
    const other = env.fake.seedMemory(companyChannel(B), 'Segredo da empresa B.')
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['sales_agent.configure']), { kind: 'empresa' })
    for (const [method, path, body] of [['GET', `memories/${other}`, {}], ['PATCH', `memories/${other}`, { text: 'invadida' }], ['DELETE', `memories/${other}`, {}], ['POST', `memories/${other}/pin`, {}]] as const) {
      await expect(call(scope, method, path, body)).rejects.toMatchObject({ status: 404 })
    }
    expect(env.fake.state.memories.get(other)!.text).toBe('Segredo da empresa B.')
  })

  it('criar só no canal do escopo: outra empresa → 403; a própria grava com origem, auditoria e aviso', async () => {
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['sales_agent.configure']), { kind: 'empresa' })
    await expect(call(scope, 'POST', 'memories', { channel: companyChannel(B), text: 'Invasão de canal.' })).rejects.toMatchObject({ status: 403 })
    const written = (await call(scope, 'POST', 'memories', { channel: companyChannel(A), text: 'Atendemos só o Paraná.' })) as { memory: { id: string } }
    const stored = env.fake.state.memories.get(written.memory.id)!
    expect(stored.channel).toBe(companyChannel(A))
    expect(stored.origin).toEqual({ source: 'usuario', label: USER })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: A, acao: 'CRIAR', entidadeId: written.memory.id }))
    expect(mocks.publishCompanyEvent).toHaveBeenCalledWith(expect.objectContaining({ companyId: A, event: 'sales-agent-memories-updated' }))
  })

  it('operações fora da lista fechada → 404 (tokens, dicas, busca, agentes, assinaturas, canais)', async () => {
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['sales_agent.configure']), { kind: 'empresa' })
    for (const [method, path] of [['GET', 'tokens'], ['POST', 'hints'], ['POST', 'memories/search'], ['POST', 'agents'], ['POST', 'subscriptions'], ['POST', `channels/${encodeURIComponent(companyChannel(A))}/archive`], ['GET', 'whoami'], ['GET', 'context']] as const) {
      await expect(call(scope, method, path)).rejects.toMatchObject({ status: 404 })
    }
    await expect(call(scope, 'GET', `channels/${encodeURIComponent(companyChannel(B))}/stats`)).rejects.toMatchObject({ status: 404 })
  })

  it('estrutura montada pelo servidor: só o agente e os canais do escopo, sem ids nos nomes', async () => {
    mocks.contacts = [{ _id: new Types.ObjectId(CA1), nome: 'Helena' }, { _id: new Types.ObjectId(CA2), nome: '' }]
    env.fake.addChannel(contactChannel(A, CA1))
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['clients.view']), { kind: 'cliente', clientId: 'dddddddddddddddddddddddd' })
    const agents = (await call(scope, 'GET', 'agents')) as { agents: { qualified_slug: string }[] }
    expect(agents.agents.map((agent) => agent.qualified_slug)).toEqual(['zaturno/agente-vendedor'])
    const subscriptions = (await call(scope, 'GET', 'subscriptions')) as { subscriptions: { target: string; reaches: string[] }[] }
    expect(subscriptions.subscriptions.flatMap((item) => [item.target, ...item.reaches]).every((slug) => slug.startsWith(`zaturno/empresas/${A}/contatos/`))).toBe(true)
    const channels = (await call(scope, 'GET', 'channels')) as { channels: { slug: string; name: string; archived_at: string | null }[] }
    expect(channels.channels.map((channel) => channel.slug)).toEqual([contactChannel(A, CA1), contactChannel(A, CA2)])
    for (const channel of channels.channels) expect(channel.name).not.toMatch(OBJECT_ID)
    expect(channels.channels[1]).toMatchObject({ name: 'Contato · Contato sem nome', archived_at: null })
    const labels = (await call(scope, 'GET', 'labels')) as Record<string, { prefix?: string; title: string; hint: string }>
    expect(Object.keys(labels)).toEqual([contactChannel(A, CA1), contactChannel(A, CA2)])
    for (const label of Object.values(labels)) expect(`${label.prefix}${label.title}${label.hint}`).not.toMatch(OBJECT_ID)
  })
})

describe('permissões e tetos do proxy (ZC-36)', () => {
  it('sem conversations.contact_memories: lê, mas escrever responde 403 pt-BR', async () => {
    const id = env.fake.seedMemory(contactChannel(A, CA1), 'Prefere contato pela manhã.')
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['conversations.view']), { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' })
    expect(((await call(scope, 'GET', `memories/${id}`)) as { id: string }).id).toBe(id)
    await expect(call(scope, 'PATCH', `memories/${id}`, { text: 'Outro texto.' })).rejects.toMatchObject({ status: 403, message: WRITE_FORBIDDEN_MESSAGE })
    await expect(call(scope, 'DELETE', `memories/${id}`)).rejects.toMatchObject({ status: 403 })
  })

  it('contato: sem criação pela equipe, mesmo com a permissão', async () => {
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['conversations.view', 'conversations.contact_memories']), { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' })
    expect(scope.createChannels).toEqual([])
    await expect(call(scope, 'POST', 'memories', { channel: contactChannel(A, CA1), text: 'Criada pela equipe.' })).rejects.toMatchObject({ status: 403 })
  })

  it('com a permissão: edita com origem, fixa, move entre os contatos do cliente e exclui, com auditoria e aviso', async () => {
    mocks.contacts = [{ _id: new Types.ObjectId(CA1), nome: 'Helena' }, { _id: new Types.ObjectId(CA2), nome: 'Rui' }]
    env.fake.addChannel(contactChannel(A, CA2))
    const id = env.fake.seedMemory(contactChannel(A, CA1), 'Prefere contato pela manhã.')
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['clients.view', 'conversations.contact_memories']), { kind: 'cliente', clientId: 'dddddddddddddddddddddddd' })
    await call(scope, 'PATCH', `memories/${id}`, { text: 'Prefere contato à tarde.' })
    expect(env.fake.state.memories.get(id)).toMatchObject({ text: 'Prefere contato à tarde.', last_origin: { source: 'usuario', label: USER } })
    await call(scope, 'POST', `memories/${id}/pin`)
    expect(env.fake.state.memories.get(id)!.status).toBe('permanent')
    await expect(call(scope, 'POST', `memories/${id}/move`, { to: contactChannel(B, CB) })).rejects.toMatchObject({ status: 403 })
    await call(scope, 'POST', `memories/${id}/move`, { to: contactChannel(A, CA2) })
    expect(env.fake.state.memories.get(id)!.channel).toBe(contactChannel(A, CA2))
    await call(scope, 'DELETE', `memories/${id}`)
    expect(env.fake.state.memories.has(id)).toBe(false)
    expect(mocks.recordAudit.mock.calls.map(([input]) => input.acao)).toEqual(['ATUALIZAR', 'ATUALIZAR', 'MOVER', 'EXCLUIR'])
    expect(mocks.recordAudit.mock.calls.every(([input]) => input.companyId === A && input.entidade === 'MemoriaContato')).toBe(true)
    expect(mocks.notify).toHaveBeenCalledWith(A, CA2)
  })

  it('reativar acima do teto do contato → 409 MEMORY_LIMIT', async () => {
    for (let index = 0; index < CONTACT_MEMORY_LIMIT; index++) env.fake.seedMemory(contactChannel(A, CA1), `Memória ativa número ${index}.`)
    const archived = env.fake.seedMemory(contactChannel(A, CA1), 'Memória arquivada.')
    env.fake.state.memories.get(archived)!.status = 'archived'
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['conversations.view', 'conversations.contact_memories']), { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' })
    await expect(call(scope, 'POST', `memories/${archived}/restore`)).rejects.toMatchObject({ status: 409, code: 'MEMORY_LIMIT' })
  })

  it('administração: exige acesso a todas as empresas; só ver não escreve', async () => {
    await expect(resolveAdminMemoryScope(authOf('linked', ['integrations.ai.view', 'integrations.ai.edit']), { kind: 'vendedor' }, 'read')).rejects.toMatchObject({ status: 403 })
    await expect(resolveAdminMemoryScope(authOf('all', ['integrations.ai.view']), { kind: 'vendedor' }, 'write')).rejects.toMatchObject({ status: 403 })
    const scope = await resolveAdminMemoryScope(authOf('all', ['integrations.ai.view']), { kind: 'vendedor' }, 'read')
    expect(scope.channels).toEqual([GLOBAL_CHANNEL])
    await expect(call(scope, 'POST', 'memories', { channel: GLOBAL_CHANNEL, text: 'Nunca prometa prazo.' })).rejects.toMatchObject({ status: 403 })
    const editor = await resolveAdminMemoryScope(authOf('all', ['integrations.ai.view', 'integrations.ai.edit']), { kind: 'vendedor' }, 'write')
    await call(editor, 'POST', 'memories', { channel: GLOBAL_CHANNEL, text: 'Nunca prometa prazo.' })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-integration-ai'], 'ai-memories-updated', { escopo: 'global' })
  })

  it('empresa sem nome no banco: rótulo textual, nunca o id', async () => {
    mocks.companyName = null
    const scope = await resolveCompanyMemoryScope(ctxOf(A, ['sales_agent.configure']), { kind: 'empresa' })
    const labels = (await call(scope, 'GET', 'labels')) as Record<string, { prefix?: string; title: string; hint: string }>
    expect(labels[companyChannel(A)]).toMatchObject({ prefix: 'Empresa · ', title: 'Empresa sem nome' })
  })
})
