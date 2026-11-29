import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Memórias do agente do contato da conversa (API do painel do Atendimento sem cliente vinculado, ZC-74): ativas,
 * `?arquivadas=1` e restauração com o mesmo teto, auditoria e avisos da ficha.
 */

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  findScopedConversation: vi.fn(),
  recordAudit: vi.fn(),
  publishCompanyEvent: vi.fn(),
  publishToConversation: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompanyEvent, publishToChannels: vi.fn() }))
vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(() => []), findOne: () => chain(() => ({ clientId: null })) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain(() => [{ _id: 'conv1', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }]) } }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.findScopedConversation }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publishToConversation, recordConversationEvent: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))

import { GET } from '@/app/api/[slug]/conversations/[id]/contact-memories/route'
import { DELETE } from '@/app/api/[slug]/conversations/[id]/contact-memories/[memoryId]/route'
import { POST as RESTORE } from '@/app/api/[slug]/conversations/[id]/contact-memories/[memoryId]/restore/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'
import { contactChannel } from '@/features/engramind/constants'

const CT1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const CT_OTHER = 'c3c3c3c3c3c3c3c3c3c3c3c3'

async function seed(contactId: string, text: string): Promise<string> {
  const channel = contactChannel(IDS.companyA, contactId)
  env.fake.addChannel(channel)
  const response = await env.fake.fetch('https://engramind.test/v1/memories', { method: 'POST', headers: { Authorization: `Bearer ${env.values.agentToken}` }, body: JSON.stringify({ channel, text, origin: { source: 'agente-vendedor', label: 'Agente Atendente' } }) })
  return ((await response.json()) as { memory: { id: string } }).memory.id
}

const readOnlyCtx = () => {
  const role = makeRoleRow('vendedor', { permissoes: ['conversations.view'] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
}

const params = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: 'acme', id: 'conv1', ...extra }) })
const req = (method = 'GET', query = '') => new NextRequest(`http://x/api/acme/conversations/conv1/contact-memories${query}`, { method })
const archive = (id: string) => DELETE(req('DELETE'), params({ memoryId: id }))

let MEM = ''

beforeEach(async () => {
  vi.clearAllMocks()
  resetEngramindEnv()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.findScopedConversation.mockResolvedValue({ _id: 'conv1', companyId: IDS.companyA, contactId: CT1 })
  await seed(CT1, 'Hilux 2020 para trabalho')
  MEM = await seed(CT1, 'Prefere Michelin')
})

describe('Memórias do agente do contato da conversa (API)', () => {
  it('sem parâmetro: as ativas do contato, como antes', async () => {
    const data = (await (await GET(req(), params())).json()).data as Array<{ resumo: string }>
    expect(data.map((item) => item.resumo)).toEqual(['Hilux 2020 para trabalho', 'Prefere Michelin'])
  })

  it('?arquivadas=1: só as arquivadas do contato, as 5 mais recentes primeiro; valor inválido: 400', async () => {
    const ids = [MEM]
    for (let index = 0; index < 5; index++) ids.push(await seed(CT1, `Memória antiga número ${index}`))
    for (const [index, id] of ids.entries()) {
      await archive(id)
      env.fake.state.memories.get(id)!.updated_at = new Date(Date.UTC(2026, 0, 1 + index)).toISOString()
    }
    const other = await seed(CT_OTHER, 'Memória de outro contato')
    env.fake.state.memories.get(other)!.status = 'archived'
    const data = (await (await GET(req('GET', '?arquivadas=1'), params())).json()).data as Array<{ id: string }>
    expect(data.map((item) => item.id)).toEqual(ids.slice(1).reverse())
    expect((await GET(req('GET', '?arquivadas=talvez'), params())).status).toBe(400)
  })

  it('restaura com a permissão, auditado e avisando a conversa e a empresa', async () => {
    await archive(MEM)
    vi.clearAllMocks()
    const res = await RESTORE(req('POST'), params({ memoryId: MEM }))
    expect(res.status).toBe(200)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('active')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'MemoriaContato', acao: 'RESTAURAR', entidadeId: MEM }))
    expect(mocks.publishToConversation).toHaveBeenCalledWith(expect.objectContaining({ _id: 'conv1' }), 'contact-memories-updated', { conversationId: 'conv1' })
  })

  it('restaurar com o contato no teto de 20 ativas: 409 MEMORY_LIMIT, sem reativar', async () => {
    await archive(MEM)
    for (let index = 0; index < 19; index++) await seed(CT1, `Memória extra número ${index}`)
    vi.clearAllMocks()
    const res = await RESTORE(req('POST'), params({ memoryId: MEM }))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('MEMORY_LIMIT')
    expect(env.fake.state.memories.get(MEM)!.status).toBe('archived')
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('restaurar: sem a permissão 403; memória de outro contato 404', async () => {
    await archive(MEM)
    const other = await seed(CT_OTHER, 'Memória de outro contato')
    env.fake.state.memories.get(other)!.status = 'archived'
    mocks.requireCompany.mockResolvedValue(readOnlyCtx())
    expect((await GET(req(), params())).status).toBe(200)
    expect((await RESTORE(req('POST'), params({ memoryId: MEM }))).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    expect((await RESTORE(req('POST'), params({ memoryId: other }))).status).toBe(404)
    expect(env.fake.state.memories.get(other)!.status).toBe('archived')
  })

  it('conversa fora do escopo ou slug sem acesso: 404', async () => {
    await archive(MEM)
    mocks.findScopedConversation.mockRejectedValue(new DomainError(404, 'Conversa não encontrada'))
    expect((await GET(req('GET', '?arquivadas=1'), params())).status).toBe(404)
    expect((await RESTORE(req('POST'), params({ memoryId: MEM }))).status).toBe(404)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('archived')
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(req(), params())).status).toBe(404)
  })
})
