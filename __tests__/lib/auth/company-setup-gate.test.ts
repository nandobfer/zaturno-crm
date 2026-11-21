import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// `server.ts` real com o perfil mockado: a marca `empresaPendente` vem do perfil relido a cada requisição (ZC-11).
// Os termos ficam no mundo "aceitos" do setup: aqui só vale a empresa pendente.
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findOne: vi.fn(),
  list: vi.fn(),
  authorize: vi.fn(),
  channelOk: vi.fn(),
  requireCompany: vi.fn(),
  me: vi.fn(),
  myLegal: vi.fn(),
  accept: vi.fn(),
}))

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.session }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: (...a: unknown[]) => ({ lean: () => mocks.findOne(...a) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/auth/access', () => ({ getAccessControl: () => ({ load: async (_id: string, given: unknown) => ({ assignment: given, roles: [makeRoleRow('vendedor')] }) }) }))
vi.mock('@/lib/auth/regional-links', () => ({ expandRegionalLinks: async (links: unknown) => links }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, logApiError: vi.fn() }))
vi.mock('@/features/integrations/services/integration-service', () => ({ listIntegrations: mocks.list, getIntegrationDetail: vi.fn(), updateIntegration: vi.fn(), IntegrationUpdateError: class extends Error {} }))
vi.mock('@/lib/pusher/server', () => ({ getPusherServer: async () => ({ authorizeChannel: mocks.authorize }) }))
vi.mock('@/lib/pusher/channel-auth', () => ({ isChannelAuthorized: mocks.channelOk }))
vi.mock('@/lib/pusher/channel-deps', () => ({ pusherChannelDeps: {} }))
vi.mock('@/features/users/services/me-service', () => ({ buildCurrentUser: mocks.me }))
vi.mock('@/features/legal/services/legal-service', () => ({ getMyLegal: mocks.myLegal, acceptLegal: mocks.accept }))

import { GET as LIST } from '@/app/api/integrations/route'
import { POST as PUSHER_AUTH } from '@/app/api/pusher/auth/route'
import { GET as ME } from '@/app/api/users/me/route'
import { GET as MY_TERMS } from '@/app/api/users/me/terms/route'
import { POST as ACCEPT_TERMS } from '@/app/api/users/me/terms/accept/route'
import { withAuthRoute } from '@/lib/auth/route'
import { withCompanyRoute } from '@/lib/auth/company-route'
import * as server from '@/lib/auth/server'
import { buildAuthContext } from '@/lib/auth/context'
import { isCompanySetupPending } from '@/lib/auth/company-setup'
import { companyCtx, IDS, makeRoleRow, makeUser } from '../../helpers/auth'

const profile = (empresaPendente: boolean) => ({
  _id: IDS.user,
  authId: 'auth-1',
  nome: 'Ana',
  email: 'ana@x.com',
  ativo: true,
  atribuicao: { roles: ['vendedor'], extra: { empresas: [] } },
  aceiteTermos: { versao: 1, aceitoEm: new Date() },
  empresaPendente,
})
const req = (url = 'http://crm.test/api/x', init?: { method: string; body: string }) => new NextRequest(url, init)
const noParams = { params: Promise.resolve({}) }
const ok = () => vi.fn(async () => Response.json({ success: true }))
const pusherAuth = () => PUSHER_AUTH(req('http://crm.test/api/pusher/auth', { method: 'POST', body: 'socket_id=1.2&channel_name=private-integration-cep' }))
const codeOf = async (res: Response) => ((await res.json()) as { code?: string }).code

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session.mockResolvedValue('auth-1')
  mocks.list.mockResolvedValue([])
  mocks.channelOk.mockResolvedValue(true)
  mocks.authorize.mockReturnValue({ auth: 'ok' })
  mocks.me.mockResolvedValue({ id: IDS.user })
  mocks.myLegal.mockResolvedValue({ aceiteNecessario: false })
  mocks.accept.mockResolvedValue({ versao: 1 })
})

describe('empresa pendente do primeiro login com Google (ZC-11)', () => {
  it('a marca vem do perfil relido; conta criada pelo admin (sem a marca) não fica pendente', async () => {
    mocks.findOne.mockResolvedValue(profile(true))
    expect(isCompanySetupPending(await server.getAuthContext())).toBe(true)
    mocks.findOne.mockResolvedValue(profile(false))
    expect(isCompanySetupPending(await server.getAuthContext())).toBe(false)
    expect(isCompanySetupPending(buildAuthContext(makeUser(['vendedor'])))).toBe(false)
  })

  it('withAuthRoute: pendente → 403 COMPANY_SETUP_REQUIRED sem executar; `allowPendingCompany` atende', async () => {
    mocks.findOne.mockResolvedValue(profile(true))
    const handler = ok()
    const res = await withAuthRoute(handler)(req(), noParams)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ success: false, code: 'COMPANY_SETUP_REQUIRED', error: 'Crie sua empresa para continuar.' })
    expect(handler).not.toHaveBeenCalled()
    const own = ok()
    expect((await withAuthRoute(own, { allowPendingCompany: true })(req(), noParams)).status).toBe(200)
    expect(own).toHaveBeenCalledTimes(1)
  })

  it('as rotas da própria conta e dos termos atendem com a empresa pendente', async () => {
    mocks.findOne.mockResolvedValue(profile(true))
    expect((await ME(req(), noParams)).status).toBe(200)
    expect((await MY_TERMS(req(), noParams)).status).toBe(200)
    const accept = await ACCEPT_TERMS(req('http://crm.test/api/users/me/terms/accept', { method: 'POST', body: JSON.stringify({ versao: 1 }) }), noParams)
    expect(accept.status).toBe(200)
  })

  it('withCompanyRoute: com a empresa resolvida, pendente → 403 sem executar', async () => {
    const spy = vi.spyOn(server, 'requireCompany')
    const ctx = companyCtx(['vendedor'])
    spy.mockResolvedValue({ ...ctx, auth: { ...ctx.auth, user: { ...ctx.auth.user, empresaPendente: true } } })
    const handler = ok()
    const res = await withCompanyRoute(handler)(req(), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(403)
    expect(await codeOf(res)).toBe('COMPANY_SETUP_REQUIRED')
    expect(handler).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('guardas das integrações e o Pusher recusam com a empresa pendente; sem a marca, atendem', async () => {
    mocks.findOne.mockResolvedValue(profile(true))
    const list = await LIST()
    expect(list.status).toBe(403)
    expect(await codeOf(list)).toBe('COMPANY_SETUP_REQUIRED')
    expect(mocks.list).not.toHaveBeenCalled()
    const channel = await pusherAuth()
    expect(channel.status).toBe(403)
    expect(await codeOf(channel)).toBe('COMPANY_SETUP_REQUIRED')
    expect(mocks.authorize).not.toHaveBeenCalled()
    await expect(server.requireAnyPermission(['integrations.cep.view'])).rejects.toMatchObject({ code: 'COMPANY_SETUP_REQUIRED' })
    await expect(server.requireAdministrator()).rejects.toMatchObject({ code: 'COMPANY_SETUP_REQUIRED' })

    mocks.findOne.mockResolvedValue(profile(false))
    expect((await pusherAuth()).status).toBe(200)
  })
})
