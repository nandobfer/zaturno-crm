import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), state: null as Record<string, unknown> | null }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/lib/db/models/MetaWebhookState', () => ({ MetaWebhookState: { findById: () => ({ lean: async () => mocks.state }) } }))

import { GET } from '@/features/integrations/routes/meta/webhook/route'
import { AuthorizationError } from '@/lib/auth/errors'

const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const get = (headers: Record<string, string> = {}) => GET(new NextRequest('http://crm.test/api/integrations/meta/webhook', { headers }), noParams)

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
  vi.stubEnv('VERCEL', '')
  mocks.state = null
  mocks.getAuthContext.mockResolvedValue(ctx(['integrations.meta.view']))
})

describe('GET /api/integrations/meta/webhook', () => {
  it('sem sessão → 401; sem integrations.meta.view → 403', async () => {
    mocks.getAuthContext.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await get()).status).toBe(401)
    mocks.getAuthContext.mockResolvedValueOnce(ctx([]))
    expect((await get()).status).toBe(403)
  })

  it('endereço derivado da URL do app (NEXT_PUBLIC_APP_URL; sem ela, a origem pública da requisição)', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.zaturno.com/')
    expect((await (await get()).json()).data.url).toBe('https://crm.zaturno.com/api/webhooks/meta')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    expect((await (await get({ 'x-forwarded-host': 'acme.app', 'x-forwarded-proto': 'https' })).json()).data.url).toBe('https://acme.app/api/webhooks/meta')
    expect((await (await get()).json()).data.url).toBe('http://crm.test/api/webhooks/meta')
  })

  it('sem NEXT_PUBLIC_APP_URL e atrás do bind do container: usa o Host público, nunca 0.0.0.0:4012', async () => {
    const res = await GET(new NextRequest('https://0.0.0.0:4012/api/integrations/meta/webhook', { headers: { host: '203.0.113.7:4012', 'x-forwarded-proto': 'http' } }), noParams)
    expect((await res.json()).data.url).toBe('http://203.0.113.7:4012/api/webhooks/meta')
  })

  it('situação do último evento e das recusas por assinatura; sem evento, null', async () => {
    expect((await (await get()).json()).data).toMatchObject({ ultimoEvento: null, assinaturaInvalida: null })
    mocks.state = {
      lastEventAt: new Date('2026-11-20T10:00:00Z'), lastOutcome: 'descartado', lastDetail: '0 mensagem(ns)', lastProcessedAt: new Date('2026-11-19T10:00:00Z'),
      lastInvalidSignatureAt: new Date('2026-11-20T11:00:00Z'), invalidSignatureCount: 3,
    }
    expect((await (await get()).json()).data).toMatchObject({
      ultimoEvento: { em: '2026-11-20T10:00:00.000Z', resultado: 'descartado', detalhe: '0 mensagem(ns)', processadoEm: '2026-11-19T10:00:00.000Z' },
      assinaturaInvalida: { em: '2026-11-20T11:00:00.000Z', total: 3 },
    })
  })
})
