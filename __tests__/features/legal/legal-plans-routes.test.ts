import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), overview: vi.fn(), version: vi.fn(), publish: vi.fn(), mine: vi.fn(), accept: vi.fn(), plansDoc: vi.fn(), updateOne: vi.fn(), applyPlansChange: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<typeof import('@/lib/auth/server')>()), getAuthContext: mocks.getAuthContext }))
// ZC-76: `planos/settings` é do módulo `/planos` da biblioteca, servido pela central (`/api/integrations/[[...path]]`).
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})
vi.mock('@/lib/db/models/PlatformPlans', () => ({ PLATFORM_PLANS_ID: 'global', PlatformPlans: { findById: () => ({ lean: () => mocks.plansDoc() }), updateOne: mocks.updateOne } }))
vi.mock('@/features/company-plan/services/plans-change', () => ({ applyPlansChange: mocks.applyPlansChange }))
vi.mock('@/features/legal/services/legal-service', () => ({ getLegalOverview: mocks.overview, getLegalVersion: mocks.version, publishLegalVersion: mocks.publish, getMyLegal: mocks.mine, acceptLegal: mocks.accept }))

import { GET as GET_MINE } from '@/app/api/users/me/terms/route'
import { POST as ACCEPT } from '@/app/api/users/me/terms/accept/route'
import { GET as CENTRAL_GET, PUT as CENTRAL_PUT } from '@/app/api/integrations/[[...path]]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'
import { assertTermsAccepted } from '@/lib/auth/terms'

const ctx = (keys: string[]) => ({ ...buildAuthContext(makeUser([])), userId: 'u1', authId: 'u1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const get = (url: string) => new NextRequest(`http://crm.test${url}`)
const send = (method: string, body: unknown) => new NextRequest('http://crm.test/x', { method, body: JSON.stringify(body) })
const central = (method: 'GET' | 'PUT', body?: unknown) =>
  (method === 'GET' ? CENTRAL_GET : CENTRAL_PUT)(new Request('http://crm.test/api/integrations/planos/settings', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } }), { params: Promise.resolve({ path: ['planos', 'settings'] }) })
const GET_PLANS = () => central('GET')
const PUT_PLANS = (body: unknown) => central('PUT', body)
const plan = { id: 'p1', nome: 'Essencial', publico: '', precoMensal: 99.9, precoAnualMensal: 89.91, precoAnualTotal: 1078.92, beneficios: [{ rotulo: 'Até 100 clientes', feature: 'clientes', valor: 100 }], destaque: false, padrao: true, ativo: true }
const limiares = { alerta: 80, critico: 95 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.overview.mockResolvedValue({ vigente: null, historico: [] })
  mocks.publish.mockResolvedValue({ versao: 1 })
  mocks.mine.mockResolvedValue({ vigente: null, versaoAceita: null, aceitoEm: null, aceiteNecessario: false })
  mocks.accept.mockResolvedValue({ versao: 1, aceitoEm: '2026-11-21T12:00:00.000Z' })
  mocks.plansDoc.mockResolvedValue(null)
  mocks.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 })
})

describe('aceite pela própria conta (/api/users/me/terms)', () => {
  it('com o aceite pendente, as rotas da própria conta atendem e as demais respondem 403', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.planos.view']))
    vi.mocked(assertTermsAccepted).mockRejectedValue(new AuthorizationError(403, 'Aceite os termos', [], 'TERMS_ACCEPTANCE_REQUIRED'))
    expect((await GET_MINE(get('/api/users/me/terms'), noParams)).status).toBe(200)
    expect((await ACCEPT(send('POST', { versao: 1 }), noParams)).status).toBe(200)
    expect(mocks.accept).toHaveBeenCalledWith(1, expect.objectContaining({ userId: 'u1' }))
    const blocked = await GET_PLANS()
    expect(blocked.status).toBe(403)
    expect((await blocked.json()).code).toBe('TERMS_ACCEPTANCE_REQUIRED')
    vi.mocked(assertTermsAccepted).mockResolvedValue(undefined)
  })

  it('aceite sem versão válida → 400 sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    expect((await ACCEPT(send('POST', { versao: 0 }), noParams)).status).toBe(400)
    expect((await ACCEPT(send('POST', {}), noParams)).status).toBe(400)
    expect(mocks.accept).not.toHaveBeenCalled()
  })
})

describe('/api/integrations/planos/settings (módulo da biblioteca desde a ZC-76)', () => {
  it('ver exige integrations.planos.view; salvar exige integrations.planos.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    // Sem `view`, a central nem revela a integração (404); com `view` e sem `edit`, gravar é 403.
    expect((await GET_PLANS()).status).toBe(404)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.planos.view']))
    expect((await GET_PLANS()).status).toBe(200)
    expect((await PUT_PLANS({ planos: [plan], limiares, version: 0 })).status).toBe(403)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('salva a lista validada; lista vazia → 400 sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.planos.view', 'integrations.planos.edit']))
    expect((await PUT_PLANS({ planos: [plan], limiares, version: 0 })).status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, { $setOnInsert: expect.objectContaining({ version: 1, planos: [expect.objectContaining({ id: 'p1' })], updatedBy: 'u1' }) }, { upsert: true })
    mocks.updateOne.mockClear()
    const empty = await PUT_PLANS({ planos: [], limiares, version: 0 })
    expect(empty.status).toBe(400)
    expect(JSON.stringify(await empty.json())).toContain('Cadastre ao menos um plano')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})
