import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn(), verify: vi.fn(), dummy: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: { findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...args) }) }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/auth/password', () => ({ verifyPassword: mocks.verify, rejectWithEqualTiming: mocks.dummy }))

import { authorizeCredentials } from '@/features/auth/services/credentials'

const profile = { _id: 'p1', authId: 'p1', nome: 'Ana', email: 'ana@x.com', ativo: true, senhaHash: 'hash' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findOne.mockResolvedValue(profile)
  mocks.verify.mockImplementation(async (senha: string) => senha === 'S3nhaForte!')
  mocks.dummy.mockResolvedValue(false)
})

describe('login por e-mail e senha', () => {
  it('e-mail (em minúsculas) e senha certos: entra com id = authId e registra o último acesso', async () => {
    const outcome = await authorizeCredentials({ email: ' ANA@x.com ', senha: 'S3nhaForte!' })
    expect(mocks.findOne).toHaveBeenCalledWith({ email: 'ana@x.com' })
    expect(outcome).toEqual({ status: 'ok', user: { id: 'p1', email: 'ana@x.com', name: 'Ana' } })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'p1' }, { $set: { ultimoAcesso: expect.any(Date) } })
  })

  it('campos vazios, senha errada ou e-mail desconhecido: inválido (sem revelar qual)', async () => {
    await expect(authorizeCredentials({ email: '', senha: '' })).resolves.toEqual({ status: 'invalid' })
    await expect(authorizeCredentials({ email: 'ana@x.com', senha: 'errada' })).resolves.toEqual({ status: 'invalid' })
    mocks.findOne.mockResolvedValue(null)
    await expect(authorizeCredentials({ email: 'nao@x.com', senha: 'S3nhaForte!' })).resolves.toEqual({ status: 'invalid' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('e-mail desconhecido ou perfil sem senha também passam pelo bcrypt (tempo igual: não revela o e-mail)', async () => {
    mocks.findOne.mockResolvedValue(null)
    await authorizeCredentials({ email: 'nao@x.com', senha: 'S3nhaForte!' })
    expect(mocks.dummy).toHaveBeenCalledWith('S3nhaForte!')
    mocks.findOne.mockResolvedValue({ ...profile, senhaHash: null })
    await authorizeCredentials({ email: 'ana@x.com', senha: 'S3nhaForte!' })
    expect(mocks.dummy).toHaveBeenCalledTimes(2)
    // E-mail com senha confere o hash real, não o descartável.
    mocks.findOne.mockResolvedValue(profile)
    await authorizeCredentials({ email: 'ana@x.com', senha: 'errada' })
    expect(mocks.dummy).toHaveBeenCalledTimes(2)
  })

  it('perfil criado pelo Google (sem senha) não entra por senha', async () => {
    mocks.findOne.mockResolvedValue({ ...profile, senhaHash: null })
    await expect(authorizeCredentials({ email: 'ana@x.com', senha: 'S3nhaForte!' })).resolves.toEqual({ status: 'invalid' })
  })

  it('desativado: "sem acesso" só depois de a senha conferir; com a senha errada continua inválido', async () => {
    mocks.findOne.mockResolvedValue({ ...profile, ativo: false })
    await expect(authorizeCredentials({ email: 'ana@x.com', senha: 'S3nhaForte!' })).resolves.toEqual({ status: 'inactive' })
    await expect(authorizeCredentials({ email: 'ana@x.com', senha: 'errada' })).resolves.toEqual({ status: 'invalid' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})
