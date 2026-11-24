import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getAuthContext: vi.fn(),
  handle: vi.fn(async () => ({ memories: [], next_cursor: null })),
  resolveCompany: vi.fn(),
  resolveAdmin: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany, getAuthContext: mocks.getAuthContext, requireRealAdministrator: vi.fn() }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/features/engramind/server/agent-memory-scopes', () => ({ resolveCompanyMemoryScope: mocks.resolveCompany, resolveAdminMemoryScope: mocks.resolveAdmin }))
vi.mock('@/features/engramind/server/scoped-proxy', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, handleScopedEngramind: mocks.handle }
})

import { GET as companyGet } from '@/app/api/[slug]/agent-memory/[...path]/route'
import { GET as adminGet, POST as adminPost } from '@/app/api/ai/agent-memory/[...path]/route'
import { AuthorizationError } from '@/lib/auth/errors'

const params = (path: string[], slug?: string) => ({ params: Promise.resolve({ path, ...(slug ? { slug } : {}) }) as never })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.handle.mockResolvedValue({ memories: [], next_cursor: null })
})

describe('rotas do universo de memórias (ZC-36)', () => {
  it('slug inexistente ou sem acesso → 404 genérica, sem resolver escopo', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    const res = await companyGet(new NextRequest('http://x/api/acme/agent-memory/empresa/memories'), params(['empresa', 'memories'], 'acme'))
    expect(res.status).toBe(404)
    expect(mocks.resolveCompany).not.toHaveBeenCalled()
    expect(mocks.handle).not.toHaveBeenCalled()
  })

  it('escopo desconhecido ou id inválido → 404', async () => {
    mocks.requireCompany.mockResolvedValue({ companyId: 'a', auth: { userId: 'u' }, can: () => true })
    for (const path of [['tenant', 'memories'], ['cliente', 'nao-e-id', 'memories']]) {
      const res = await companyGet(new NextRequest('http://x/api/acme/agent-memory/x'), params(path, 'acme'))
      expect(res.status).toBe(404)
    }
    expect(mocks.resolveCompany).not.toHaveBeenCalled()
  })

  it('escopo da empresa vem do slug resolvido; o resto do caminho vai ao proxy', async () => {
    const ctx = { companyId: 'a', auth: { userId: 'u' }, can: () => true }
    mocks.requireCompany.mockResolvedValue(ctx)
    mocks.resolveCompany.mockResolvedValue({ scope: true })
    const res = await companyGet(new NextRequest('http://x/api/acme/agent-memory/conversa/eeeeeeeeeeeeeeeeeeeeeeee/memories?status=active'), params(['conversa', 'eeeeeeeeeeeeeeeeeeeeeeee', 'memories'], 'acme'))
    expect(res.status).toBe(200)
    expect(mocks.resolveCompany).toHaveBeenCalledWith(ctx, { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' })
    expect(mocks.handle).toHaveBeenCalledWith({ scope: true }, expect.objectContaining({ method: 'GET', segments: ['memories'], query: { status: 'active' } }))
    expect(await res.json()).toEqual({ success: true, data: { memories: [], next_cursor: null } })
  })

  it('administração: sem integrations.ai.view → 403; escrever pede a intenção de escrita', async () => {
    mocks.getAuthContext.mockResolvedValue({ userId: 'u', can: () => false })
    expect((await adminGet(new NextRequest('http://x/api/ai/agent-memory/vendedor/memories'), params(['vendedor', 'memories']))).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue({ userId: 'u', can: () => true, companyAccess: 'all' })
    mocks.resolveAdmin.mockRejectedValueOnce(new AuthorizationError(403))
    const req = new NextRequest('http://x/api/ai/agent-memory/vendedor/memories', { method: 'POST', body: JSON.stringify({ channel: 'zaturno/vendedor/global', text: 'oi' }) })
    expect((await adminPost(req, params(['vendedor', 'memories']))).status).toBe(403)
    expect(mocks.resolveAdmin).toHaveBeenCalledWith(expect.anything(), { kind: 'vendedor' }, 'write')
    expect(mocks.handle).not.toHaveBeenCalled()
  })
})
