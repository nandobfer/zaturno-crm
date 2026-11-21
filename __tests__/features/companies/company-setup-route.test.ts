import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), complete: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext, requireRealAdministrator: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/features/companies/services/company-setup', () => ({ completeCompanySetup: mocks.complete }))

import { POST } from '@/app/api/users/me/company/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

const post = (body: unknown) => POST(new NextRequest('http://crm.test/api/users/me/company', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({}) })
const pending = buildAuthContext(makeUser(['vendedor'], [], { empresaPendente: true }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthContext.mockResolvedValue(pending)
  mocks.complete.mockResolvedValue({ companyId: 'c1', slug: 'acme' })
})

describe('POST /api/users/me/company ("Crie sua empresa", ZC-11)', () => {
  it('sem companies.edit e com a empresa pendente: 201 com a empresa criada (slug normalizado)', async () => {
    const res = await post({ nome: 'Acme', slug: 'Acme' })
    expect(res.status).toBe(201)
    await expect(res.json()).resolves.toEqual({ success: true, data: { companyId: 'c1', slug: 'acme' } })
    expect(mocks.complete).toHaveBeenCalledWith(pending, { nome: 'Acme', slug: 'acme' })
  })

  it('sem sessão → 401; dados inválidos → 400; recusas do serviço (409) repassadas', async () => {
    mocks.getAuthContext.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await post({ nome: 'Acme', slug: 'acme' })).status).toBe(401)
    expect((await post({ nome: 'A', slug: 'x' })).status).toBe(400)
    expect(mocks.complete).not.toHaveBeenCalled()
    mocks.complete.mockRejectedValueOnce(new DomainError(409, 'Sua conta já tem uma empresa. Recarregue a página.', 'COMPANY_SETUP_DONE'))
    const done = await post({ nome: 'Acme', slug: 'acme' })
    expect(done.status).toBe(409)
    await expect(done.json()).resolves.toMatchObject({ code: 'COMPANY_SETUP_DONE' })
  })
})
