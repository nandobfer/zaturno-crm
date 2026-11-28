import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Módulo real do aceite (o setup troca por "termos aceitos") e o `server.ts` real com o perfil mockado (ZC-9).
vi.unmock('@/lib/auth/terms')

const mocks = vi.hoisted(() => ({ session: vi.fn(), findOne: vi.fn(), latest: vi.fn(), list: vi.fn(), update: vi.fn(), authorize: vi.fn(), channelOk: vi.fn() }))

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/auth/session', () => ({ getSessionAuthId: mocks.session }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: (...a: unknown[]) => ({ lean: () => mocks.findOne(...a) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: {} }))
vi.mock('@/lib/db/models/LegalVersion', () => ({ LegalVersion: { findOne: () => ({ sort: () => ({ select: () => ({ lean: () => mocks.latest() }) }) }) } }))
vi.mock('@/lib/auth/access', () => ({ getAccessControl: () => ({ load: async (_id: string, given: unknown) => ({ assignment: given, roles: [makeRoleRow('admin')] }) }) }))
vi.mock('@/lib/auth/regional-links', () => ({ expandRegionalLinks: async (links: unknown) => links }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, logApiError: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ getPusherServer: async () => ({ authorizeChannel: mocks.authorize }) }))
vi.mock('@/lib/pusher/channel-auth', () => ({ isChannelAuthorized: mocks.channelOk }))
vi.mock('@/lib/pusher/channel-deps', () => ({ pusherChannelDeps: {} }))

import { authorizeIntegrationRequest } from '@/lib/integrations/authorize'
import { getIntegrationDef } from '@/lib/integrations/catalog'
import type { IntegrationDefinition } from '@nandobfer/integracoes'
import { POST as PUSHER_AUTH } from '@/app/api/pusher/auth/route'
import { resetLegalVersionCache } from '@/lib/auth/terms'
import { makeRoleRow, IDS } from '../../helpers/auth'

const profile = (aceiteTermos: { versao: number; aceitoEm: Date } | null) => ({ _id: IDS.user, authId: 'auth-1', nome: 'Ana', email: 'ana@x.com', ativo: true, atribuicao: { roles: ['admin'], extra: { empresas: [] } }, aceiteTermos })
// Central de integrações (ZC-71): a lista (sem dona) e o PATCH de uma integração passam pelo `authorize` do CRM.
const LIST = async () => {
  const result = await authorizeIntegrationRequest(new Request('http://crm.test/api/integrations'), 'view', null)
  return result instanceof Response ? result : Response.json({ success: true, data: result })
}
const patch = async () => {
  const result = await authorizeIntegrationRequest(new Request('http://crm.test/api/integrations/cep', { method: 'PATCH' }), 'edit', getIntegrationDef('cep') as unknown as IntegrationDefinition)
  return result instanceof Response ? result : Response.json({ success: true, data: result })
}
const pusherAuth = () => PUSHER_AUTH(new NextRequest('http://crm.test/api/pusher/auth', { method: 'POST', body: 'socket_id=1.2&channel_name=private-integration-cep' }))

beforeEach(() => {
  vi.clearAllMocks()
  resetLegalVersionCache()
  mocks.session.mockResolvedValue('auth-1')
  mocks.latest.mockResolvedValue({ versao: 2 })
  
  
  mocks.channelOk.mockResolvedValue(true)
  mocks.authorize.mockReturnValue({ auth: 'ok' })
})

describe('aceite pendente fora dos wrappers (ZC-9)', () => {
  it('rotas de integrações (requirePermission/requireAnyPermission): 403 TERMS_ACCEPTANCE_REQUIRED sem ler nem gravar', async () => {
    mocks.findOne.mockResolvedValue(profile(null))
    const list = await LIST()
    expect(list.status).toBe(403)
    expect((await list.json()).code).toBe('TERMS_ACCEPTANCE_REQUIRED')
    const res = await patch()
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('TERMS_ACCEPTANCE_REQUIRED')


  })

  it('Pusher: nenhum canal autorizado com o aceite pendente', async () => {
    mocks.findOne.mockResolvedValue(profile({ versao: 1, aceitoEm: new Date() }))
    const res = await pusherAuth()
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('TERMS_ACCEPTANCE_REQUIRED')
    expect(mocks.authorize).not.toHaveBeenCalled()
  })

  it('aceite em dia: as mesmas rotas atendem', async () => {
    mocks.findOne.mockResolvedValue(profile({ versao: 2, aceitoEm: new Date() }))
    expect((await LIST()).status).toBe(200)
    expect((await pusherAuth()).status).toBe(200)
    expect(mocks.authorize).toHaveBeenCalledWith('1.2', 'private-integration-cep')
  })
})
