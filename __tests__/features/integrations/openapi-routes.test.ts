import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(
      readonly status: 401 | 403,
      message: string,
      readonly missing: string[] = [],
    ) {
      super(message)
    }
  }
  return {
    AuthorizationError,
    requirePermission: vi.fn(),
    getExplorerSpec: vi.fn(),
    executeExplorerOperation: vi.fn(),
  }
})

vi.mock('@/lib/auth/server', () => ({
  AuthorizationError: mocks.AuthorizationError,
  requirePermission: mocks.requirePermission,
  isAuthorizationError: (e: unknown) => e instanceof mocks.AuthorizationError,
  authErrorResponse: (e: InstanceType<typeof mocks.AuthorizationError>) =>
    Response.json({ success: false, error: e.message, missing: e.missing }, { status: e.status }),
}))
vi.mock('@/features/integrations/openapi/explorer-service', async () => {
  const actual = await vi.importActual<typeof import('@/features/integrations/openapi/explorer-service')>(
    '@/features/integrations/openapi/explorer-service',
  )
  return {
    ExplorerError: actual.ExplorerError,
    getExplorerSpec: mocks.getExplorerSpec,
    executeExplorerOperation: mocks.executeExplorerOperation,
  }
})
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { GET as openapiGET } from '@/app/api/integrations/[id]/openapi/route'
import { POST as explorePOST } from '@/app/api/integrations/[id]/explore/route'
import { ExplorerError } from '@/features/integrations/openapi/explorer-service'
import { OpenApiSpecError } from '@/features/integrations/openapi/parser'

const params = (id: string) => ({ params: Promise.resolve({ id }) })
const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (k: string) => keys.includes(k) })
const post = (body: unknown) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) })

beforeEach(() => vi.clearAllMocks())

describe('GET /api/integrations/[id]/openapi', () => {
  it('exige visualizar E explorar a integração', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.view']))
    const res = await openapiGET(new NextRequest('http://x'), params('smtp'))
    expect(res.status).toBe(403)
    expect((await res.json()).missing).toEqual(['integrations.smtp.explore'])
    expect(mocks.requirePermission).toHaveBeenCalledWith('integrations.smtp.view')
    expect(mocks.getExplorerSpec).not.toHaveBeenCalled()
  })

  it('devolve a especificação e repassa ?refresh=1', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.view', 'integrations.smtp.explore']))
    mocks.getExplorerSpec.mockResolvedValue({ spec: { operations: [] } })
    const res = await openapiGET(new NextRequest('http://x?refresh=1'), params('smtp'))
    expect(res.status).toBe(200)
    expect(mocks.getExplorerSpec).toHaveBeenCalledWith('smtp', { refresh: true })
  })

  it('especificação inválida vira 422 com a mensagem em pt-BR', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.smtp.view', 'integrations.smtp.explore']))
    mocks.getExplorerSpec.mockRejectedValue(new OpenApiSpecError('A URL não publica uma especificação OpenAPI 3.x'))
    const res = await openapiGET(new NextRequest('http://x'), params('smtp'))
    expect(res.status).toBe(422)
    expect((await res.json()).error).toBe('A URL não publica uma especificação OpenAPI 3.x')
  })

  it('404 para integração desconhecida', async () => {
    const res = await openapiGET(new NextRequest('http://x'), params('nao-existe'))
    expect(res.status).toBe(404)
  })
})

describe('POST /api/integrations/[id]/explore', () => {
  it('exige explorar; sem a permissão não executa', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.storage_s3.view', 'integrations.storage_s3.edit']))
    const res = await explorePOST(post({ operation: 'GET /jobs' }), params('storage_s3'))
    expect(res.status).toBe(403)
    expect(mocks.executeExplorerOperation).not.toHaveBeenCalled()
  })

  it('valida o corpo (operação obrigatória, campos desconhecidos recusados)', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.storage_s3.view', 'integrations.storage_s3.explore']))
    expect((await explorePOST(post({}), params('storage_s3'))).status).toBe(400)
    expect((await explorePOST(post({ operation: 'GET /jobs', url: 'https://evil' }), params('storage_s3'))).status).toBe(400)
    expect(mocks.executeExplorerOperation).not.toHaveBeenCalled()
  })

  it('executa com o autor e traduz ExplorerError', async () => {
    mocks.requirePermission.mockResolvedValue(ctx(['integrations.storage_s3.view', 'integrations.storage_s3.explore']))
    mocks.executeExplorerOperation.mockResolvedValue({ status: 200, body: '[]' })
    const ok = await explorePOST(post({ operation: 'GET /jobs', query: { limit: '5' } }), params('storage_s3'))
    expect(ok.status).toBe(200)
    expect(mocks.executeExplorerOperation).toHaveBeenCalledWith(
      'storage_s3',
      { operation: 'GET /jobs', query: { limit: '5' } },
      { userId: 'u1', authId: 'c1' },
      expect.anything(),
    )

    mocks.executeExplorerOperation.mockRejectedValue(new ExplorerError('A integração não respondeu em 30 segundos', 504))
    const timeout = await explorePOST(post({ operation: 'GET /jobs' }), params('storage_s3'))
    expect(timeout.status).toBe(504)
  })
})
