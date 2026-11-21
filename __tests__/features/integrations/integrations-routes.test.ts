import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(readonly status: 401 | 403, message: string) {
      super(message)
    }
  }
  return {
    AuthorizationError,
    requirePermission: vi.fn(),
    requireAnyPermission: vi.fn(),
    listIntegrations: vi.fn(),
    getIntegrationDetail: vi.fn(),
    updateIntegration: vi.fn(),
    listIntegrationLogs: vi.fn(),
    runIntegrationTest: vi.fn(),
  }
})

vi.mock('@/lib/auth/server', () => ({
  requirePermission: mocks.requirePermission,
  requireAnyPermission: mocks.requireAnyPermission,
  isAuthorizationError: (e: unknown) => e instanceof mocks.AuthorizationError,
  authErrorResponse: (e: InstanceType<typeof mocks.AuthorizationError>) =>
    Response.json({ success: false, error: e.message }, { status: e.status }),
}))
vi.mock('@/features/integrations/services/integration-service', async () => {
  const actual = await vi.importActual<typeof import('@/features/integrations/services/integration-service')>(
    '@/features/integrations/services/integration-service',
  )
  return {
    IntegrationUpdateError: actual.IntegrationUpdateError,
    listIntegrations: mocks.listIntegrations,
    getIntegrationDetail: mocks.getIntegrationDetail,
    updateIntegration: mocks.updateIntegration,
    listIntegrationLogs: mocks.listIntegrationLogs,
  }
})
vi.mock('@/features/integrations/services/integration-test-runner', () => ({ runIntegrationTest: mocks.runIntegrationTest }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { GET as listGET } from '@/app/api/integrations/route'
import { GET as detailGET, PATCH } from '@/app/api/integrations/[id]/route'
import { POST as testPOST } from '@/app/api/integrations/[id]/test/route'
import { GET as logsGET } from '@/app/api/integrations/[id]/logs/route'
import { IntegrationUpdateError } from '@/features/integrations/services/integration-service'

const params = (id: string) => ({ params: Promise.resolve({ id }) })
const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (k: string) => keys.includes(k) })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('GET /api/integrations', () => {
  it('lista somente o que o usuário pode visualizar', async () => {
    mocks.requireAnyPermission.mockResolvedValue(ctx(['integrations.smtp.view']))
    mocks.listIntegrations.mockImplementation(async (can: (k: string) => boolean) =>
      [{ id: 'smtp', key: 'integrations.smtp.view' }, { id: 'pusher', key: 'integrations.pusher.view' }].filter((i) => can(i.key)),
    )
    const res = await listGET()
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.data.map((i: { id: string }) => i.id)).toEqual(['smtp'])
  })

  it('403 sem nenhuma permissão de integração', async () => {
    mocks.requireAnyPermission.mockRejectedValue(new mocks.AuthorizationError(403, 'Acesso restrito'))
    expect((await listGET()).status).toBe(403)
  })
})

describe('GET/PATCH /api/integrations/[id]', () => {
  it('404 para integração desconhecida', async () => {
    expect((await detailGET(new NextRequest('http://x'), params('nao-existe'))).status).toBe(404)
  })

  it('GET exige a permissão de visualização daquela integração', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.view']))
    mocks.getIntegrationDetail.mockResolvedValue({ id: 'smtp' })
    const res = await detailGET(new NextRequest('http://x'), params('smtp'))
    expect(res.status).toBe(200)
    expect(mocks.requirePermission).toHaveBeenCalledWith('integrations.smtp.view')
    expect(mocks.getIntegrationDetail).toHaveBeenCalledWith('smtp', false, false)
  })

  it('PATCH exige edição e valida o payload', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.edit']))
    const bad = await PATCH(
      new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ publicValues: { port: 'abc' } }) }),
      params('smtp'),
    )
    expect(bad.status).toBe(400)
    expect(mocks.requirePermission).toHaveBeenCalledWith('integrations.smtp.edit')
    expect(mocks.updateIntegration).not.toHaveBeenCalled()
  })

  it('PATCH salva e devolve o detalhe', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.edit']))
    mocks.updateIntegration.mockResolvedValue({ id: 'smtp' })
    const res = await PATCH(
      new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ publicValues: { port: 465 }, debugMode: true }) }),
      params('smtp'),
    )
    expect(res.status).toBe(200)
    expect(mocks.updateIntegration).toHaveBeenCalledWith(
      'smtp',
      { publicValues: { port: 465 }, debugMode: true },
      { userId: 'u1', authId: 'c1' },
      { canExplore: false },
    )
  })

  it('PATCH aceita a documentação Swagger e recusa URL que não é http(s)', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.edit', 'integrations.smtp.explore']))
    mocks.updateIntegration.mockResolvedValue({ id: 'smtp' })
    const ok = await PATCH(
      new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ swaggerUrl: 'https://api.exemplo.com/openapi.json' }) }),
      params('smtp'),
    )
    expect(ok.status).toBe(200)
    expect(mocks.updateIntegration).toHaveBeenCalledWith(
      'smtp',
      { swaggerUrl: 'https://api.exemplo.com/openapi.json' },
      { userId: 'u1', authId: 'c1' },
      { canExplore: true },
    )

    const bad = await PATCH(
      new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ swaggerUrl: 'ftp://arquivo' }) }),
      params('smtp'),
    )
    expect(bad.status).toBe(400)
  })

  it('PATCH traduz o erro de chave de criptografia ausente em 409', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.edit']))
    mocks.updateIntegration.mockRejectedValue(new IntegrationUpdateError('Configure INTEGRATIONS_ENCRYPTION_KEY', 409))
    const res = await PATCH(
      new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ secrets: { password: { action: 'set', value: 'x' } } }) }),
      params('smtp'),
    )
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/INTEGRATIONS_ENCRYPTION_KEY/)
  })


  it('PATCH sem permissão de edição → 403', async () => {
    mocks.requirePermission.mockRejectedValue(new mocks.AuthorizationError(403, 'Acesso restrito'))
    const res = await PATCH(new NextRequest('http://x', { method: 'PATCH', body: '{}' }), params('smtp'))
    expect(res.status).toBe(403)
  })
})

describe('POST /api/integrations/[id]/test', () => {
  it('transmite os eventos em NDJSON e termina com o resultado', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.view']))
    mocks.runIntegrationTest.mockImplementation(async (_id, options: { emit: (l: string, m: string) => void }) => {
      options.emit('step', 'Conectando')
      options.emit('success', 'Conectado')
      return { ok: true, latencyMs: 12, message: 'SMTP pronto' }
    })

    const res = await testPOST(new NextRequest('http://x', { method: 'POST' }), params('smtp'))
    expect(res.headers.get('content-type')).toContain('application/x-ndjson')
    const lines = (await res.text()).trim().split('\n').map((l) => JSON.parse(l))
    expect(lines.map((l) => l.type)).toEqual(['log', 'log', 'result'])
    expect(lines[0]).toMatchObject({ level: 'step', message: 'Conectando' })
    expect(lines[2]).toMatchObject({ ok: true, message: 'SMTP pronto' })
    expect(mocks.requirePermission).toHaveBeenCalledWith('integrations.smtp.view')
  })

  it('sem permissão de visualização não executa o teste', async () => {
    mocks.requirePermission.mockRejectedValue(new mocks.AuthorizationError(403, 'Acesso restrito'))
    const res = await testPOST(new NextRequest('http://x', { method: 'POST' }), params('smtp'))
    expect(res.status).toBe(403)
    expect(mocks.runIntegrationTest).not.toHaveBeenCalled()
  })
})

describe('GET /api/integrations/[id]/logs', () => {
  it('repassa o cursor "after" e o limite', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.pusher.view']))
    mocks.listIntegrationLogs.mockResolvedValue([])
    const res = await logsGET(new NextRequest('http://x/logs?after=2026-09-22T10:00:00.000Z&limit=50'), params('pusher'))
    expect(res.status).toBe(200)
    expect(mocks.listIntegrationLogs).toHaveBeenCalledWith('pusher', { after: new Date('2026-09-22T10:00:00.000Z'), limit: 50 })
  })
})
