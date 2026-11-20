import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), deleteUser: vi.fn(), updateUser: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/features/users/services/user-admin-service', () => ({ deleteUser: mocks.deleteUser, updateUser: mocks.updateUser }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { DELETE } from '@/app/api/users/[id]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'

const TARGET = 'eeeeeeeeeeeeeeeeeeeeeeee'
const req = () => new NextRequest(`http://localhost/api/users/${TARGET}`, { method: 'DELETE' })
const params = { params: Promise.resolve({ id: TARGET }) }
const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', isAdministrator: false, can: (k: string) => keys.includes(k), canAny: () => false })

beforeEach(() => vi.clearAllMocks())

describe('DELETE /api/users/[id]', () => {
  it('exclui com users.edit', async () => {
    const auth = ctx(['users.view', 'users.edit'])
    mocks.getAuthContext.mockResolvedValue(auth)
    const res = await DELETE(req(), params)
    expect(res.status).toBe(200)
    expect(mocks.deleteUser).toHaveBeenCalledWith(TARGET, auth)
  })

  it('403 sem users.edit e 401 sem sessão, sem chamar o serviço', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.view']))
    expect((await DELETE(req(), params)).status).toBe(403)

    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await DELETE(req(), params)).status).toBe(401)
    expect(mocks.deleteUser).not.toHaveBeenCalled()
  })

  it('repassa a recusa do serviço (ex.: excluir a própria conta → 409)', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['users.edit']))
    mocks.deleteUser.mockRejectedValue(new DomainError(409, 'Você não pode excluir sua própria conta', 'SELF_DELETE'))
    const res = await DELETE(req(), params)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/própria conta/)
  })
})
