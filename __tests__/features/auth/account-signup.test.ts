import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  exists: vi.fn(),
  findOne: vi.fn(),
  updateOne: vi.fn(),
  create: vi.fn(),
  roles: vi.fn(),
  recordAudit: vi.fn(),
  terms: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    exists: mocks.exists,
    findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...args) }) }),
    updateOne: mocks.updateOne,
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/services/account-admin', () => ({ createProfileWithAccount: mocks.create }))
vi.mock('@/features/auth/services/signup-settings', () => ({
  signupRoleIds: mocks.roles,
  signupRequirements: async () => ({ roleIds: await mocks.roles(), versaoTermos: await mocks.terms() }),
}))

import { findOrCreateGoogleAccount, registerAccount } from '@/features/auth/services/account-signup'
import { DomainError } from '@/lib/auth/company-route'

const PADRAO = 'cccccccccccccccccccccccc'
const novo = { nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 3 }
const unavailable = () => new DomainError(503, 'Cadastro indisponível', 'SIGNUP_UNAVAILABLE')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles.mockResolvedValue([PADRAO])
  mocks.terms.mockResolvedValue(3)
  mocks.exists.mockResolvedValue(null)
  mocks.findOne.mockResolvedValue(null)
  mocks.create.mockImplementation(async (input: { nome: string; email: string }) => ({ _id: 'p-novo', authId: 'p-novo', nome: input.nome, email: input.email }))
})

describe('autocadastro', () => {
  it('cria a conta com a senha e o perfil padrão, sem empresa; audita sem a senha', async () => {
    await expect(registerAccount(novo)).resolves.toEqual({ id: 'p-novo', email: 'ana@x.com' })
    expect(mocks.create).toHaveBeenCalledWith(
      { nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', aceiteTermos: { versao: 3, aceitoEm: expect.any(Date) } },
      { roles: [PADRAO], extra: { empresas: [] } },
      'self-signup',
    )
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CRIAR', entidade: 'Usuario', depois: expect.objectContaining({ origem: 'autocadastro', cargos: [PADRAO] }) }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain('S3nhaForte!')
  })

  it('ZC-9: a conta nasce com o aceite da versão vigente na própria criação do perfil (sem gravação separada), auditado; a versão é lida uma vez', async () => {
    await registerAccount(novo)
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ aceiteTermos: { versao: 3, aceitoEm: expect.any(Date) } })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    expect(mocks.terms).toHaveBeenCalledTimes(1)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ aceiteTermos: { versao: 3, aceitoEm: expect.any(String) } }) }))
  })

  it('ZC-9: aceite de uma versão que não é mais a vigente → 409 LEGAL_VERSION_OUTDATED, nada é gravado', async () => {
    mocks.terms.mockResolvedValue(4)
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 409, code: 'LEGAL_VERSION_OUTDATED' })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('ZC-9: sem termos publicados → 503 e nada é gravado', async () => {
    mocks.terms.mockRejectedValue(unavailable())
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 503, code: 'SIGNUP_UNAVAILABLE' })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('e-mail já usado → 409 (inclusive na corrida do índice único)', async () => {
    mocks.exists.mockResolvedValueOnce({ _id: 'x' })
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 409, message: 'Já existe uma conta com este e-mail.' })
    mocks.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 409 })
  })

  it('sem perfil padrão válido → 503 e nada é gravado', async () => {
    mocks.roles.mockRejectedValue(unavailable())
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 503, code: 'SIGNUP_UNAVAILABLE' })
    expect(mocks.create).not.toHaveBeenCalled()
  })
})

describe('primeiro login com Google', () => {
  it('e-mail já cadastrado e ativo: entra na conta existente sem criar outra', async () => {
    mocks.findOne.mockResolvedValue({ _id: 'p1', authId: 'p1', nome: 'Bia', email: 'bia@x.com', ativo: true })
    const outcome = await findOrCreateGoogleAccount({ email: 'BIA@x.com', name: 'Bia G' })
    expect(outcome).toEqual({ status: 'ok', user: { id: 'p1', email: 'bia@x.com', name: 'Bia' }, created: false })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'p1' }, { $set: { ultimoAcesso: expect.any(Date) } })
  })

  it('e-mail cadastrado mas desativado: não entra', async () => {
    mocks.findOne.mockResolvedValue({ _id: 'p1', authId: 'p1', nome: 'Bia', email: 'bia@x.com', ativo: false })
    await expect(findOrCreateGoogleAccount({ email: 'bia@x.com' })).resolves.toEqual({ status: 'inactive' })
  })

  it('e-mail novo: cria a conta sem senha com o perfil padrão', async () => {
    const outcome = await findOrCreateGoogleAccount({ email: 'novo@x.com', name: 'Novo Usuário' })
    expect(mocks.create).toHaveBeenCalledWith({ nome: 'Novo Usuário', email: 'novo@x.com' }, { roles: [PADRAO], extra: { empresas: [] } }, 'google-signin')
    expect(outcome).toMatchObject({ status: 'ok', created: true, user: { id: 'p-novo' } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ origem: 'google' }) }))
  })

  it('e-mail novo sem perfil padrão: SIGNUP_UNAVAILABLE; sem e-mail: no-email', async () => {
    mocks.roles.mockRejectedValue(unavailable())
    await expect(findOrCreateGoogleAccount({ email: 'novo@x.com' })).rejects.toMatchObject({ code: 'SIGNUP_UNAVAILABLE' })
    await expect(findOrCreateGoogleAccount({ email: '' })).resolves.toEqual({ status: 'no-email' })
  })
})
