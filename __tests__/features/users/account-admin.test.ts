import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ save: vi.fn(), set: vi.fn(), setAssignment: vi.fn(), deleteOne: vi.fn() }))

vi.mock('@/lib/db/models/User', () => {
  function User(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data)
  }
  User.prototype.set = function (...args: unknown[]) {
    mocks.set(...args)
  }
  User.prototype.save = function () {
    return mocks.save({ ...this })
  }
  User.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(User, { deleteOne: mocks.deleteOne })
  return { User }
})
vi.mock('@/lib/auth/password', () => ({ hashPassword: async (senha: string) => `hash:${senha}` }))
vi.mock('@/lib/auth/access', () => ({ getAccessControl: () => ({ assignments: { set: mocks.setAssignment } }) }))

import { createProfileWithAccount, newAccountIds } from '@/features/users/services/account-admin'

const assignment = { roles: ['r1'], extra: { empresas: [] } }

beforeEach(() => vi.clearAllMocks())

describe('criação de conta + perfil (porta única)', () => {
  it('ids: authId é sempre String(_id)', () => {
    const ids = newAccountIds()
    expect(ids.authId).toMatch(/^[a-f0-9]{24}$/)
    expect(String(ids._id)).toBe(ids.authId)
  })

  it('grava o perfil com o hash da senha, a atribuição pela conta e devolve sem o hash', async () => {
    const row = await createProfileWithAccount({ nome: 'Ana', email: 'ana@x.com', telefone: '5544999990001', senha: 'S3nhaForte!' }, assignment, 'auth-admin')
    const saved = mocks.save.mock.calls[0]![0] as Record<string, unknown>
    expect(saved).toMatchObject({ nome: 'Ana', email: 'ana@x.com', telefone: '5544999990001', ativo: true, senhaHash: 'hash:S3nhaForte!' })
    expect(String(saved._id)).toBe(saved.authId)
    expect(mocks.set).toHaveBeenCalledWith('_auditContext', expect.objectContaining({ userId: 'auth-admin' }))
    expect(mocks.setAssignment).toHaveBeenCalledWith(saved.authId, assignment)
    expect(row).not.toHaveProperty('senhaHash')
    expect(row.authId).toBe(saved.authId)
  })

  it('sem senha (primeiro login com Google): perfil sem hash, celular vazio', async () => {
    await createProfileWithAccount({ nome: 'Bia', email: 'bia@x.com' }, assignment, 'google-signin')
    expect(mocks.save.mock.calls[0]![0]).toMatchObject({ senhaHash: null, telefone: '', aceiteTermos: null, empresaPendente: false })
  })

  it('ZC-11: ids pré-gerados e a marca de empresa pendente vão para o perfil', async () => {
    const ids = newAccountIds()
    await createProfileWithAccount({ ids, nome: 'Bia', email: 'bia@x.com', empresaPendente: true }, assignment, 'google-signin')
    expect(mocks.save.mock.calls[0]![0]).toMatchObject({ _id: ids._id, authId: ids.authId, empresaPendente: true })
  })

  it('ZC-11: a atribuição falhou → o perfil recém-criado é apagado e o erro segue (nunca fica conta órfã)', async () => {
    mocks.setAssignment.mockRejectedValueOnce(new Error('store fora'))
    const ids = newAccountIds()
    await expect(createProfileWithAccount({ ids, nome: 'Bia', email: 'bia@x.com' }, assignment, 'google-signin')).rejects.toThrow('store fora')
    expect(mocks.deleteOne).toHaveBeenCalledWith({ _id: ids._id })
  })

  it('ZC-9: o aceite dos termos do autocadastro é gravado no mesmo insert do perfil', async () => {
    const aceitoEm = new Date('2026-11-21T12:00:00Z')
    await createProfileWithAccount({ nome: 'Ana', email: 'ana@x.com', senha: 'S3nhaForte!', aceiteTermos: { versao: 3, aceitoEm } }, assignment, 'self-signup')
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0]![0]).toMatchObject({ aceiteTermos: { versao: 3, aceitoEm } })
  })

  it('Mongo falhou: nenhuma atribuição gravada', async () => {
    mocks.save.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(createProfileWithAccount({ nome: 'Ana', email: 'ana@x.com', senha: 'S3nhaForte!' }, assignment, 'x')).rejects.toThrow('mongo fora')
    expect(mocks.setAssignment).not.toHaveBeenCalled()
  })
})
