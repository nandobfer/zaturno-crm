import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), overview: vi.fn(), version: vi.fn(), publish: vi.fn(), mine: vi.fn(), accept: vi.fn(), plans: vi.fn(), updatePlans: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/features/legal/services/legal-service', () => ({ getLegalOverview: mocks.overview, getLegalVersion: mocks.version, publishLegalVersion: mocks.publish, getMyLegal: mocks.mine, acceptLegal: mocks.accept }))
vi.mock('@/features/plans/services/plans-service', () => ({ getPlansSettings: mocks.plans, updatePlans: mocks.updatePlans }))

import { GET as GET_VERSIONS, POST as PUBLISH } from '@/features/integrations/routes/termos/versions/route'
import { GET as GET_MINE } from '@/app/api/users/me/terms/route'
import { POST as ACCEPT } from '@/app/api/users/me/terms/accept/route'
import { GET as GET_PLANS, PUT as PUT_PLANS } from '@/features/integrations/routes/planos/settings/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { assertTermsAccepted } from '@/lib/auth/terms'

const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'u1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const get = (url: string) => new NextRequest(`http://crm.test${url}`)
const send = (method: string, body: unknown) => new NextRequest('http://crm.test/x', { method, body: JSON.stringify(body) })
const plan = { id: 'p1', nome: 'Essencial', publico: '', precoMensal: 99.9, precoAnualMensal: 89.91, precoAnualTotal: 1078.92, beneficios: [{ rotulo: 'Até 100 clientes', feature: 'clientes', valor: 100 }], destaque: false, padrao: true, ativo: true }
const limiares = { alerta: 80, critico: 95 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.overview.mockResolvedValue({ vigente: null, historico: [] })
  mocks.publish.mockResolvedValue({ versao: 1 })
  mocks.mine.mockResolvedValue({ vigente: null, versaoAceita: null, aceitoEm: null, aceiteNecessario: false })
  mocks.accept.mockResolvedValue({ versao: 1, aceitoEm: '2026-11-21T12:00:00.000Z' })
  mocks.plans.mockResolvedValue({ planos: [], limiares, version: 0 })
  mocks.updatePlans.mockResolvedValue({ planos: [plan], limiares, version: 1 })
})

describe('/api/integrations/termos/versions', () => {
  it('ver exige integrations.termos.view; publicar exige integrations.termos.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    expect((await GET_VERSIONS(get('/api/integrations/termos/versions'), noParams)).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.termos.view']))
    expect((await GET_VERSIONS(get('/api/integrations/termos/versions'), noParams)).status).toBe(200)
    expect((await PUBLISH(send('POST', { termosDeUso: 'a', politicaPrivacidade: 'b' }), noParams)).status).toBe(403)
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('publica com 201 os textos validados; texto vazio ou campo desconhecido → 400 sem publicar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.termos.view', 'integrations.termos.edit']))
    expect((await PUBLISH(send('POST', { termosDeUso: '  Termos  ', politicaPrivacidade: 'Privacidade' }), noParams)).status).toBe(201)
    expect(mocks.publish).toHaveBeenCalledWith({ termosDeUso: 'Termos', politicaPrivacidade: 'Privacidade', notas: '' }, expect.objectContaining({ userId: 'u1' }))
    mocks.publish.mockClear()
    expect((await PUBLISH(send('POST', { termosDeUso: ' ', politicaPrivacidade: 'x' }), noParams)).status).toBe(400)
    expect((await PUBLISH(send('POST', { termosDeUso: 'a', politicaPrivacidade: 'b', extra: 1 }), noParams)).status).toBe(400)
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('?versao=N: o texto daquela versão; inexistente → 404; inválida → 400', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.termos.view']))
    mocks.version.mockResolvedValueOnce({ versao: 1 }).mockResolvedValueOnce(null)
    expect((await GET_VERSIONS(get('/api/integrations/termos/versions?versao=1'), noParams)).status).toBe(200)
    expect((await GET_VERSIONS(get('/api/integrations/termos/versions?versao=9'), noParams)).status).toBe(404)
    expect((await GET_VERSIONS(get('/api/integrations/termos/versions?versao=abc'), noParams)).status).toBe(400)
  })
})

describe('aceite pela própria conta (/api/users/me/terms)', () => {
  it('com o aceite pendente, as rotas da própria conta atendem e as demais respondem 403', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.termos.view']))
    vi.mocked(assertTermsAccepted).mockRejectedValue(new AuthorizationError(403, 'Aceite os termos', [], 'TERMS_ACCEPTANCE_REQUIRED'))
    expect((await GET_MINE(get('/api/users/me/terms'), noParams)).status).toBe(200)
    expect((await ACCEPT(send('POST', { versao: 1 }), noParams)).status).toBe(200)
    expect(mocks.accept).toHaveBeenCalledWith(1, expect.objectContaining({ userId: 'u1' }))
    const blocked = await GET_VERSIONS(get('/api/integrations/termos/versions'), noParams)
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

describe('/api/integrations/planos/settings', () => {
  it('ver exige integrations.planos.view; salvar exige integrations.planos.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    expect((await GET_PLANS(get('/x'), noParams)).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.planos.view']))
    expect((await GET_PLANS(get('/x'), noParams)).status).toBe(200)
    expect((await PUT_PLANS(send('PUT', { planos: [plan], limiares, version: 0 }), noParams)).status).toBe(403)
    expect(mocks.updatePlans).not.toHaveBeenCalled()
  })

  it('salva a lista validada; lista vazia → 400 sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.planos.view', 'integrations.planos.edit']))
    expect((await PUT_PLANS(send('PUT', { planos: [plan], limiares, version: 0 }), noParams)).status).toBe(200)
    expect(mocks.updatePlans).toHaveBeenCalledWith({ planos: [plan], limiares, version: 0 }, expect.objectContaining({ userId: 'u1' }))
    mocks.updatePlans.mockClear()
    const empty = await PUT_PLANS(send('PUT', { planos: [], limiares, version: 0 }), noParams)
    expect(empty.status).toBe(400)
    expect(JSON.stringify(await empty.json())).toContain('Cadastre ao menos um plano')
    expect(mocks.updatePlans).not.toHaveBeenCalled()
  })
})
