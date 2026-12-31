import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** Rotas dos formulários da Meta (ZC-96): empresa (404), permissão (403), corpo (400) e o caminho feliz. */
const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), start: vi.fn(), complete: vi.fn(), connect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/marketing/meta-lead-ads/services/connection-service', () => ({ startAuthorization: mocks.start, completeAuthorization: mocks.complete, connectPage: mocks.connect }))

import { POST as START, PUT as COMPLETE } from '@/app/api/[slug]/marketing/meta-lead-ads/authorization/route'
import { POST as CONNECT } from '@/app/api/[slug]/marketing/meta-lead-ads/pages/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const SESSION = 'abababababababababababab'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const request = (method: string, body?: unknown) => new NextRequest('http://x/api/acme/marketing/meta-lead-ads', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const calls = () => [START(request('POST'), params), COMPLETE(request('PUT', { sessaoId: SESSION, code: 'c' }), params), CONNECT(request('POST', { sessaoId: SESSION, pageId: '10' }), params)]
const statuses = async () => (await Promise.all(calls())).map((response) => response.status)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.start.mockResolvedValue({ sessaoId: SESSION })
  mocks.complete.mockResolvedValue([])
  mocks.connect.mockResolvedValue({ id: 'p' })
})

describe('rotas dos formulários da Meta', () => {
  it('quem configura abre a autorização, troca o código e conecta', async () => {
    expect(await statuses()).toEqual([200, 200, 200])
    expect(mocks.connect).toHaveBeenCalledWith(expect.anything(), { sessaoId: SESSION, pageId: '10' })
  })

  it('empresa sem acesso é 404 e sem marketing.configure é 403, sem chegar à Meta', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404, 'Não encontrado'))
    expect(await statuses()).toEqual([404, 404, 404])
    const ctx = companyCtx(['admin'])
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key !== 'marketing.configure' && ctx.can(key as never) })
    expect(await statuses()).toEqual([403, 403, 403])
    for (const mock of [mocks.start, mocks.complete, mocks.connect]) expect(mock).not.toHaveBeenCalled()
  })

  it('corpo inválido é 400', async () => {
    expect((await COMPLETE(request('PUT', { sessaoId: 'x', code: '' }), params)).status).toBe(400)
    expect((await CONNECT(request('POST', { sessaoId: SESSION }), params)).status).toBe(400)
  })
})
