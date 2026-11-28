import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), overview: vi.fn(), version: vi.fn(), publish: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/features/landing/services/landing-service', () => ({ getLandingOverview: mocks.overview, getLandingVersion: mocks.version, publishLandingVersion: mocks.publish }))

import { GET, POST } from '@/features/integrations/routes/landing/versions/route'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'
import { AuthorizationError } from '@/lib/auth/errors'

const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'u1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const get = (url: string) => new NextRequest(`http://crm.test${url}`)
const send = (body: unknown) => new NextRequest('http://crm.test/x', { method: 'POST', body: JSON.stringify(body) })
const BASE = '/api/integrations/landing/versions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.overview.mockResolvedValue({ vigente: null, historico: [] })
  mocks.publish.mockResolvedValue({ versao: 1 })
})

describe('/api/integrations/landing/versions (ZC-14)', () => {
  it('sem sessão: 401', async () => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await GET(get(BASE), noParams)).status).toBe(401)
    expect((await POST(send({ conteudo: DEFAULT_LANDING_CONTENT }), noParams)).status).toBe(401)
  })

  it('ver exige integrations.landing.view; publicar exige integrations.landing.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    expect((await GET(get(BASE), noParams)).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.landing.view']))
    expect((await GET(get(BASE), noParams)).status).toBe(200)
    expect((await POST(send({ conteudo: DEFAULT_LANDING_CONTENT }), noParams)).status).toBe(403)
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('publica com 201 o conteúdo validado (sem espaços nas pontas); conteúdo inválido → 400 sem publicar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.landing.view', 'integrations.landing.edit']))
    const conteudo = { ...DEFAULT_LANDING_CONTENT, convite: { titulo: '  Bora vender?  ', texto: 'Texto' } }
    expect((await POST(send({ conteudo, notas: ' novo convite ' }), noParams)).status).toBe(201)
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ notas: 'novo convite', conteudo: expect.objectContaining({ convite: { titulo: 'Bora vender?', texto: 'Texto' } }) }), expect.objectContaining({ userId: 'u1' }))
    mocks.publish.mockClear()
    expect((await POST(send({ conteudo: { ...DEFAULT_LANDING_CONTENT, recursos: { ...DEFAULT_LANDING_CONTENT.recursos, itens: [] } } }), noParams)).status).toBe(400)
    expect((await POST(send({ conteudo: DEFAULT_LANDING_CONTENT, extra: 1 }), noParams)).status).toBe(400)
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('?versao=N: o conteúdo daquela versão; inexistente → 404; inválida → 400', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.landing.view']))
    mocks.version.mockResolvedValueOnce({ versao: 1 }).mockResolvedValueOnce(null)
    expect((await GET(get(`${BASE}?versao=1`), noParams)).status).toBe(200)
    expect((await GET(get(`${BASE}?versao=9`), noParams)).status).toBe(404)
    expect((await GET(get(`${BASE}?versao=0`), noParams)).status).toBe(400)
  })
})
