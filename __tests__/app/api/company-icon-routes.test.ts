import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** Ícone da empresa na administração global (ZC-22): criar e editar aceitam o catálogo do lucide e os apelidos antigos. */

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  createCompany: vi.fn(),
  updateCompany: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/features/companies/services/company-service', () => ({
  listCompanies: vi.fn(),
  getCompany: vi.fn(),
  createCompany: mocks.createCompany,
  updateCompany: mocks.updateCompany,
}))
// ZC-26: o nascimento dos perfis da empresa tem teste próprio.
const bootstrapRoles = vi.hoisted(() => vi.fn())
vi.mock('@/features/company-roles/services/company-role-bootstrap', () => ({ bootstrapCompanyRolesAfterCreate: bootstrapRoles }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { POST as createRoute } from '@/app/api/companies/route'
import { PATCH as updateRoute } from '@/app/api/companies/[id]/route'

const ID = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const ctx = (keys: string[]) => ({
  userId: 'u1',
  authId: 'c1',
  isAdministrator: false,
  can: (key: string) => keys.includes(key),
  canAny: (list: string[]) => list.some((key) => keys.includes(key)),
})
const request = (method: string, path: string, body: unknown) => new NextRequest(`http://localhost/api/${path}`, { method, body: JSON.stringify(body) })
const nova = { nome: 'CRM Foguete', slug: 'foguete', ativa: true }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthContext.mockResolvedValue(ctx(['companies.view', 'companies.edit']))
  mocks.createCompany.mockImplementation(async (input: object) => ({ id: ID, ...input }))
  mocks.updateCompany.mockImplementation(async (id: string, input: object) => ({ id, ...input }))
})

describe('ícone da empresa nas rotas da administração (ZC-22)', () => {
  it('criar com ícone novo do lucide → 201 e grava o nome', async () => {
    const res = await createRoute(request('POST', 'companies', { ...nova, icone: 'rocket' }), { params: Promise.resolve({}) })
    expect(res.status).toBe(201)
    expect(mocks.createCompany.mock.calls[0]![0]).toMatchObject({ icone: 'rocket' })
    // ZC-26: empresa da Administração já nasce com os perfis (teto = Administrador).
    expect(bootstrapRoles).toHaveBeenCalledWith(ID, { userId: 'u1', authId: 'c1' })
  })

  it('editar com ícone novo ou apelido antigo → 200', async () => {
    const params = { params: Promise.resolve({ id: ID }) }
    expect((await updateRoute(request('PATCH', `companies/${ID}`, { icone: 'shopping-bag' }), params)).status).toBe(200)
    expect((await updateRoute(request('PATCH', `companies/${ID}`, { icone: 'predio' }), params)).status).toBe(200)
    expect(mocks.updateCompany.mock.calls.map(([, input]) => input)).toEqual([{ icone: 'shopping-bag' }, { icone: 'predio' }])
  })

  it('ícone inexistente → 400 "Ícone inválido" ao criar e ao editar, sem gravar', async () => {
    const created = await createRoute(request('POST', 'companies', { ...nova, icone: 'foguete' }), { params: Promise.resolve({}) })
    expect(created.status).toBe(400)
    expect(JSON.stringify(await created.json())).toContain('Ícone inválido')
    const updated = await updateRoute(request('PATCH', `companies/${ID}`, { icone: 'ShoppingBag' }), { params: Promise.resolve({ id: ID }) })
    expect(updated.status).toBe(400)
    expect(mocks.createCompany).not.toHaveBeenCalled()
    expect(mocks.updateCompany).not.toHaveBeenCalled()
  })

  it('sem companies.edit → 403, sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['companies.view']))
    expect((await createRoute(request('POST', 'companies', { ...nova, icone: 'rocket' }), { params: Promise.resolve({}) })).status).toBe(403)
    expect(mocks.createCompany).not.toHaveBeenCalled()
  })
})
