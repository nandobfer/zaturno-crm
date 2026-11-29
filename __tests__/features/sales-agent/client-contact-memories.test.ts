import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  findScopedClient: vi.fn(),
  contacts: [] as Array<{ _id: string; nome: string }>,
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
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(() => mocks.contacts), findOne: () => chain(() => ({ clientId: 'cl1' })) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => ({ filialId: '111111111111111111111111' })) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain(() => [{ _id: 'conv1', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }]) } }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: mocks.findScopedClient }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: mocks.publishToConversation, recordConversationEvent: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))

import { GET } from '@/app/api/[slug]/clients/[id]/contact-memories/route'
import { DELETE } from '@/app/api/[slug]/clients/[id]/contact-memories/[memoryId]/route'
import { POST as RESTORE } from '@/app/api/[slug]/clients/[id]/contact-memories/[memoryId]/restore/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'
import { contactChannel } from '@/features/engramind/constants'
import { MCP_TOOLS } from '@/features/mcp/tools'
import type { RouteToolDef } from '@/features/mcp/tools/define'
import { invokeRouteTool } from '@/features/mcp/server/route-invoker'

const CT1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const CT2 = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const CT_OTHER = 'c3c3c3c3c3c3c3c3c3c3c3c3'

/** Memória gravada pelo agente no canal do contato (Engramind falso). */
async function seed(contactId: string, text: string): Promise<string> {
  const channel = contactChannel(IDS.companyA, contactId)
  env.fake.addChannel(channel)
  const response = await env.fake.fetch('https://engramind.test/v1/memories', { method: 'POST', headers: { Authorization: `Bearer ${env.values.agentToken}` }, body: JSON.stringify({ channel, text, origin: { source: 'agente-vendedor', label: 'Agente Atendente' } }) })
  return ((await response.json()) as { memory: { id: string } }).memory.id
}

const readOnlyCtx = () => {
  const role = makeRoleRow('vendedor', { permissoes: ['clients.view'] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
}

const params = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: 'acme', id: 'cl1', ...extra }) })
const req = (method = 'GET', query = '') => new NextRequest(`http://x/api/acme/clients/cl1/contact-memories${query}`, { method })
const archive = (id: string) => DELETE(req('DELETE'), params({ memoryId: id }))

let MEM = ''

beforeEach(async () => {
  vi.clearAllMocks()
  resetEngramindEnv()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.findScopedClient.mockResolvedValue({ _id: 'cl1', filialId: IDS.branch1 })
  mocks.contacts = [{ _id: CT1, nome: 'Helena' }]
  await seed(CT1, 'Hilux 2020 para trabalho')
  MEM = await seed(CT1, 'Prefere Michelin')
  await seed(CT1, 'Entrega em Pato Branco')
})

describe('Memórias do agente na ficha do cliente (API)', () => {
  it('lista as memórias do agente dos contatos do cliente', async () => {
    const res = await GET(req(), params())
    expect(res.status).toBe(200)
    const data = (await res.json()).data as Array<{ resumo: string; origem: string; contato?: string }>
    expect(data.map((item) => item.resumo)).toEqual(['Hilux 2020 para trabalho', 'Prefere Michelin', 'Entrega em Pato Branco'])
    expect(data[0]).toMatchObject({ origem: 'agente' })
    expect(data[0]!.contato).toBeUndefined()
  })

  it('cliente com mais de um contato: cada memória traz o nome do contato', async () => {
    mocks.contacts = [{ _id: CT1, nome: 'Helena' }, { _id: CT2, nome: 'Paulo' }]
    await seed(CT2, 'Prefere ligação à tarde')
    const data = (await (await GET(req(), params())).json()).data as Array<{ resumo: string; contato: string }>
    expect(data.map((item) => item.contato)).toEqual(['Helena', 'Helena', 'Helena', 'Paulo'])
    expect(data.at(-1)!.resumo).toBe('Prefere ligação à tarde')
  })

  it('cliente fora do escopo ou de outra empresa: 404', async () => {
    mocks.findScopedClient.mockRejectedValue(new DomainError(404, 'Cliente não encontrado'))
    expect((await GET(req(), params())).status).toBe(404)
  })

  it('slug inexistente ou sem acesso: 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(req(), params())).status).toBe(404)
  })

  it('exclui (arquiva) com a permissão, auditado e avisando a ficha e a conversa', async () => {
    const res = await DELETE(req('DELETE'), params({ memoryId: MEM }))
    expect(res.status).toBe(200)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('archived')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'MemoriaContato', acao: 'EXCLUIR' }))
    expect(mocks.publishCompanyEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'client-contact-memories-updated', payload: { clientId: 'cl1' } }))
    expect(mocks.publishToConversation).toHaveBeenCalledWith(expect.objectContaining({ _id: 'conv1' }), 'contact-memories-updated', { conversationId: 'conv1' })
  })

  it('sem "Editar e excluir as memórias do contato": só lê (403 ao excluir)', async () => {
    mocks.requireCompany.mockResolvedValue(readOnlyCtx())
    expect((await GET(req(), params())).status).toBe(200)
    expect((await DELETE(req('DELETE'), params({ memoryId: MEM }))).status).toBe(403)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('active')
  })

  it('memória de um contato de outro cliente: 404', async () => {
    const other = await seed(CT_OTHER, 'Memória de outro contato')
    expect((await DELETE(req('DELETE'), params({ memoryId: other }))).status).toBe(404)
    expect(env.fake.state.memories.get(other)!.status).toBe('active')
  })

  it('?arquivadas=1: só as arquivadas, as 5 mais recentes primeiro', async () => {
    const ids = [MEM]
    for (let index = 0; index < 5; index++) ids.push(await seed(CT1, `Memória antiga número ${index}`))
    for (const [index, id] of ids.entries()) {
      await archive(id)
      env.fake.state.memories.get(id)!.updated_at = new Date(Date.UTC(2026, 0, 1 + index)).toISOString()
    }
    const data = (await (await GET(req('GET', '?arquivadas=1'), params())).json()).data as Array<{ id: string }>
    expect(data.map((item) => item.id)).toEqual(ids.slice(1).reverse())
    const ativas = (await (await GET(req(), params())).json()).data as Array<{ resumo: string }>
    expect(ativas.map((item) => item.resumo)).toEqual(['Hilux 2020 para trabalho', 'Entrega em Pato Branco'])
  })

  it('?arquivadas com valor inválido: 400', async () => {
    expect((await GET(req('GET', '?arquivadas=talvez'), params())).status).toBe(400)
  })

  it('restaura a arquivada com a permissão, auditado e avisando a ficha e a conversa', async () => {
    await archive(MEM)
    vi.clearAllMocks()
    const res = await RESTORE(req('POST'), params({ memoryId: MEM }))
    expect(res.status).toBe(200)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('active')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'MemoriaContato', acao: 'RESTAURAR', entidadeId: MEM }))
    expect(mocks.publishCompanyEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'client-contact-memories-updated', payload: { clientId: 'cl1' } }))
    expect(mocks.publishToConversation).toHaveBeenCalledWith(expect.objectContaining({ _id: 'conv1' }), 'contact-memories-updated', { conversationId: 'conv1' })
  })

  it('restaurar com o contato no teto de 20 ativas: 409 MEMORY_LIMIT, sem reativar', async () => {
    await archive(MEM)
    for (let index = 0; index < 18; index++) await seed(CT1, `Memória extra número ${index}`)
    vi.clearAllMocks()
    const res = await RESTORE(req('POST'), params({ memoryId: MEM }))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('MEMORY_LIMIT')
    expect(env.fake.state.memories.get(MEM)!.status).toBe('archived')
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('duas restaurações simultâneas com uma vaga: só uma conclui e o contato fica em 20', async () => {
    const first = await seed(CT1, 'Primeira arquivada do contato')
    const second = await seed(CT1, 'Segunda arquivada do contato')
    await archive(first)
    await archive(second)
    for (let index = 0; index < 16; index++) await seed(CT1, `Memória extra número ${index}`)
    const active = () => [...env.fake.state.memories.values()].filter((item) => item.channel === contactChannel(IDS.companyA, CT1) && item.status !== 'archived').length
    expect(active()).toBe(19)
    const [a, b] = await Promise.all([RESTORE(req('POST'), params({ memoryId: first })), RESTORE(req('POST'), params({ memoryId: second }))])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(active()).toBe(20)
  })

  it('restaurar uma já ativa não muda nada', async () => {
    expect((await RESTORE(req('POST'), params({ memoryId: MEM }))).status).toBe(200)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('restaurar: sem a permissão 403; memória de outro cliente 404; cliente fora do escopo 404', async () => {
    await archive(MEM)
    const other = await seed(CT_OTHER, 'Memória de outro contato')
    env.fake.state.memories.get(other)!.status = 'archived'
    mocks.requireCompany.mockResolvedValue(readOnlyCtx())
    expect((await RESTORE(req('POST'), params({ memoryId: MEM }))).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    expect((await RESTORE(req('POST'), params({ memoryId: other }))).status).toBe(404)
    expect(env.fake.state.memories.get(other)!.status).toBe('archived')
    mocks.findScopedClient.mockRejectedValue(new DomainError(404, 'Cliente não encontrado'))
    expect((await RESTORE(req('POST'), params({ memoryId: MEM }))).status).toBe(404)
    expect(env.fake.state.memories.get(MEM)!.status).toBe('archived')
  })

  it('ferramentas do MCP: metadados fixos da listagem e da restauração', () => {
    const listar = MCP_TOOLS.find((tool) => tool.name === 'clientes_memorias_contato_listar')!
    const restaurar = MCP_TOOLS.find((tool) => tool.name === 'clientes_memoria_contato_restaurar')!
    expect(listar).toMatchObject({ kind: 'route', dominio: 'clientes', risco: 'read', permissoes: ['clients.view'], method: 'GET', path: '/[slug]/clients/[id]/contact-memories' })
    expect(restaurar).toMatchObject({ kind: 'route', dominio: 'clientes', risco: 'write', permissoes: ['conversations.contact_memories'], method: 'POST', path: '/[slug]/clients/[id]/contact-memories/[memoryId]/restore' })
    expect(Object.keys(listar.input.shape)).toEqual(['id', 'arquivadas'])
    expect(listar.input.safeParse({ id: 'dddddddddddddddddddddddd', arquivadas: true }).success).toBe(true)
    expect(listar.input.safeParse({ id: 'dddddddddddddddddddddddd', arquivadas: 'sim' }).success).toBe(false)
    expect(Object.keys(restaurar.input.shape)).toEqual(['id', 'memoryId'])
    expect(restaurar.input.safeParse({ id: 'dddddddddddddddddddddddd', memoryId: 'm_000001' }).success).toBe(true)
    expect(restaurar.input.safeParse({ id: 'dddddddddddddddddddddddd', memoryId: 'dddddddddddddddddddddddd' }).success).toBe(false)
  })

  it('ferramentas do MCP pelo executor de rota: `arquivadas: true` chega à rota e a restauração reativa', async () => {
    const listar = MCP_TOOLS.find((tool) => tool.name === 'clientes_memorias_contato_listar') as RouteToolDef
    const restaurar = MCP_TOOLS.find((tool) => tool.name === 'clientes_memoria_contato_restaurar') as RouteToolDef
    await archive(MEM)
    const archived = await invokeRouteTool(listar, { id: 'cl1', arquivadas: true }, { slug: 'acme' })
    expect(archived).toMatchObject({ ok: true, status: 200 })
    expect((archived.data as Array<{ id: string }>).map((item) => item.id)).toEqual([MEM])
    const active = await invokeRouteTool(listar, { id: 'cl1' }, { slug: 'acme' })
    expect((active.data as Array<{ id: string }>).map((item) => item.id)).not.toContain(MEM)
    const restored = await invokeRouteTool(restaurar, { id: 'cl1', memoryId: MEM }, { slug: 'acme' })
    expect(restored).toMatchObject({ ok: true, status: 200 })
    expect(env.fake.state.memories.get(MEM)!.status).toBe('active')
  })

  it('Engramind fora do ar: 503 acionável', async () => {
    env.fake.state.down = true
    const res = await GET(req(), params())
    expect(res.status).toBe(503)
  })
})
