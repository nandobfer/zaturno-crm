import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), get: vi.fn(), update: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/features/auth/services/signup-settings', async () => {
  const actual = await vi.importActual<typeof import('@/features/auth/services/signup-settings')>('@/features/auth/services/signup-settings')
  return { signupSettingsSchema: actual.signupSettingsSchema, getSignupSettings: mocks.get, updateSignupSettings: mocks.update }
})

import { GET, PATCH } from '@/features/integrations/routes/perfix/settings/route'
import { AuthorizationError } from '@/lib/auth/errors'

const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const patch = (body: unknown) => PATCH(new NextRequest('http://crm.test/api/integrations/perfix/settings', { method: 'PATCH', body: JSON.stringify(body) }), noParams)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ defaultRoleId: null, version: 0, roleOptions: [] })
  mocks.update.mockResolvedValue({ defaultRoleId: 'b00000000000000000000000', version: 1 })
})

describe('/api/integrations/perfix/settings', () => {
  it('sem sessão → 401; sem permissão de ver → 403', async () => {
    mocks.getAuthContext.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await GET(new NextRequest('http://crm.test/x'), noParams)).status).toBe(401)
    mocks.getAuthContext.mockResolvedValueOnce(ctx([]))
    expect((await GET(new NextRequest('http://crm.test/x'), noParams)).status).toBe(403)
  })

  it('ver exige integrations.perfix.view; salvar exige integrations.perfix.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.perfix.view']))
    expect((await GET(new NextRequest('http://crm.test/x'), noParams)).status).toBe(200)
    expect((await patch({ defaultRoleId: null, version: 0 })).status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('salva com o payload validado (campo desconhecido → 400)', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.perfix.view', 'integrations.perfix.edit']))
    expect((await patch({ defaultRoleId: 'b00000000000000000000000', version: 0 })).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith({ defaultRoleId: 'b00000000000000000000000', version: 0 }, expect.objectContaining({ userId: 'u1' }))
    expect((await patch({ defaultRoleId: null, version: 0, extra: true })).status).toBe(400)
  })
})
