import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), find: vi.fn(), updateOne: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    findOne: (...a: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...a) }) }),
    find: (...a: unknown[]) => ({ select: () => ({ lean: () => mocks.find(...a) }) }),
    updateOne: (...a: unknown[]) => mocks.updateOne(...a),
  },
}))

import { createMongoAssignmentStore } from '@/lib/auth/assignment-store'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const BRANCH = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const assignment = { roles: ['r1'], extra: { empresas: [{ companyId: COMPANY, filiais: [BRANCH], regionais: [] }] } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateOne.mockResolvedValue({ acknowledged: true })
})

describe('createMongoAssignmentStore (users.atribuicao)', () => {
  it('get lê a atribuição do perfil pela conta (authId)', async () => {
    mocks.findOne.mockResolvedValue({ atribuicao: assignment })
    expect(await createMongoAssignmentStore().get('auth-1')).toEqual(assignment)
    expect(mocks.findOne).toHaveBeenCalledWith({ authId: 'auth-1' })
  })

  it('get sem perfil ou sem atribuição devolve atribuição vazia (nunca acesso global)', async () => {
    mocks.findOne.mockResolvedValue(null)
    expect(await createMongoAssignmentStore().get('auth-x')).toEqual({ roles: [], extra: { empresas: [] } })
  })

  it('get descarta vínculos inválidos (tira acesso, nunca dá)', async () => {
    mocks.findOne.mockResolvedValue({ atribuicao: { roles: ['r1'], extra: { empresas: [{ companyId: 'invalido', filiais: [] }] } } })
    expect(await createMongoAssignmentStore().get('auth-1')).toEqual({ roles: ['r1'], extra: { empresas: [] } })
  })

  it('set grava a atribuição serializada no perfil da conta', async () => {
    await createMongoAssignmentStore().set('auth-1', assignment)
    expect(mocks.updateOne).toHaveBeenCalledWith({ authId: 'auth-1' }, { $set: { atribuicao: expect.objectContaining({ roles: ['r1'] }) } })
  })

  it('list devolve todas as contas e aplica o filtro', async () => {
    mocks.find.mockResolvedValue([
      { authId: 'auth-1', atribuicao: assignment },
      { authId: 'auth-2', atribuicao: { roles: [], extra: { empresas: [] } } },
    ])
    const store = createMongoAssignmentStore()
    expect((await store.list!()).map((row) => row.userId)).toEqual(['auth-1', 'auth-2'])
    expect((await store.list!((item) => item.roles.includes('r1'))).map((row) => row.userId)).toEqual(['auth-1'])
  })
})
