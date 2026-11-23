import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { buildAuthContext } from '@/lib/auth/context'
import { IDS, makeCompany, makeUser } from '../../helpers/auth'

const OTHER = '888888888888888888888888'
const SESSION = 'dddddddddddddddddddddddd'

const mocks = vi.hoisted(() => ({
  getSessionAuthId: vi.fn(async (): Promise<string | null> => 'auth-1'),
  getAuthContext: vi.fn(),
  findActiveCompanyBySlug: vi.fn(),
  startTurn: vi.fn(async () => new ReadableStream({ start: (controller) => controller.close() })),
  sessionOwner: '999999999999999999999999',
}))

vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.getSessionAuthId }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext, findActiveCompanyBySlug: mocks.findActiveCompanyBySlug }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn(), integrationChannel: (id: string) => `private-integration-${id}` }))
vi.mock('@/features/assistant/server/runner', () => ({ startTurn: mocks.startTurn }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: async () => ({ settings: { enabled: true, displayName: 'Agente Titania', fabColor: 'primary', avatar: { size: 40, markWidth: 90, gap: 8, offsetY: 0, background: 'surface', ring: 'strong', opacity: 80 }, provider: 'openai', model: 'x' } }),
  availabilityOf: async () => ({ available: true, reason: null }),
}))
// Conversas: só a da própria pessoa existe para ela (o filtro sempre leva o userId).
vi.mock('@/lib/db/models/Assistant', () => {
  const chain = <T,>(value: T) => ({ lean: async () => value, sort: () => ({ limit: () => ({ lean: async () => value }), lean: async () => value }) })
  return {
    AssistantSession: {
      updateMany: vi.fn(),
      findOne: (filter: { userId: { toString(): string } }) => chain(String(filter.userId) === mocks.sessionOwner ? { _id: SESSION, title: 'Conversa', summary: '', titleSource: 'auto', status: 'idle', archived: false, messageCount: 0, lastMessageAt: new Date(), createdAt: new Date() } : null),
      find: () => chain([]),
    },
    AssistantMessage: { find: () => chain([]) },
  }
})

import { GET as status } from '@/app/api/assistant/status/route'
import { GET as sessionDetail } from '@/app/api/assistant/sessions/[id]/route'
import { POST as sendMessage } from '@/app/api/assistant/sessions/[id]/messages/route'
import { GET as tools } from '@/app/api/ai/assistant/tools/route'
import { POST as createMcp } from '@/app/api/ai/assistant/mcp-servers/route'

const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(`http://x/api${path}`, { method: init.method ?? 'GET', ...(init.body ? { body: JSON.stringify(init.body), headers: { 'content-type': 'application/json' } } : {}) })
const params = <P,>(value: P) => ({ params: Promise.resolve(value) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sessionOwner = '999999999999999999999999'
  mocks.getSessionAuthId.mockResolvedValue('auth-1')
  mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['vendedor'])))
  mocks.findActiveCompanyBySlug.mockResolvedValue(makeCompany(IDS.companyB, { slug: 'beta' }))
})

describe('API do chat do Agente Assistente', () => {
  it('sem sessão → 401', async () => {
    mocks.getSessionAuthId.mockResolvedValue(null)
    expect((await status(req('/assistant/status'), params({}))).status).toBe(401)
  })

  it('todo usuário logado usa; o botão de configuração só com integrations.ai.edit', async () => {
    const seller = await (await status(req('/assistant/status'), params({}))).json()
    expect(seller.data).toMatchObject({ available: true, displayName: 'Agente Titania', fabColor: 'primary', avatar: { size: 40, markWidth: 90, gap: 8, offsetY: 0, background: 'surface', ring: 'strong', opacity: 80 }, canConfigure: false })
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    const admin = await (await status(req('/assistant/status'), params({}))).json()
    expect(admin.data.canConfigure).toBe(true)
  })

  it('conversa de outra pessoa → 404 (igual à inexistente)', async () => {
    expect((await sessionDetail(req(`/assistant/sessions/${SESSION}`), params({ id: SESSION }))).status).toBe(200)
    mocks.sessionOwner = OTHER
    expect((await sessionDetail(req(`/assistant/sessions/${SESSION}`), params({ id: SESSION }))).status).toBe(404)
  })

  it('empresa aberta sem acesso (ou inexistente) → 404 genérica, sem começar o turno', async () => {
    const user = makeUser(['vendedor'], [{ companyId: { toString: () => IDS.companyA }, filiais: [] }] as never)
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(user))
    const res = await sendMessage(req(`/assistant/sessions/${SESSION}/messages`, { method: 'POST', body: { text: 'Oi', slug: 'beta' } }), params({ id: SESSION }))
    expect(res.status).toBe(404)
    expect(mocks.startTurn).not.toHaveBeenCalled()
    mocks.findActiveCompanyBySlug.mockResolvedValue(null)
    expect((await sendMessage(req(`/assistant/sessions/${SESSION}/messages`, { method: 'POST', body: { text: 'Oi', slug: 'nao-existe' } }), params({ id: SESSION }))).status).toBe(404)
  })

  it('sem empresa aberta, o turno começa e a resposta é o stream NDJSON', async () => {
    const res = await sendMessage(req(`/assistant/sessions/${SESSION}/messages`, { method: 'POST', body: { text: 'Oi' } }), params({ id: SESSION }))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/x-ndjson')
    expect(mocks.startTurn).toHaveBeenCalledWith(expect.objectContaining({ text: 'Oi', identity: expect.objectContaining({ sessionId: SESSION, companySlug: null }) }))
  })
})

describe('API da configuração do assistente (Integrações › IA)', () => {
  it('ler o catálogo exige integrations.ai.view', async () => {
    expect((await tools(req('/ai/assistant/tools'), params({}))).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
    const res = await tools(req('/ai/assistant/tools'), params({}))
    expect(res.status).toBe(200)
  })

  it('gravar MCP externo exige integrations.ai.edit', async () => {
    const res = await createMcp(req('/ai/assistant/mcp-servers', { method: 'POST', body: {} }), params({}))
    expect(res.status).toBe(403)
  })
})
