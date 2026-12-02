import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsBlockingMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  exists: vi.fn(),
  findOne: vi.fn(),
  updateOne: vi.fn(),
  create: vi.fn(),
  roles: vi.fn(),
  recordAudit: vi.fn(),
  terms: vi.fn(),
  assertSlug: vi.fn(),
  createCompany: vi.fn(),
  removeCompany: vi.fn(),
  notify: vi.fn(async (_account: unknown) => undefined),
}))

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsBlockingMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
// ZC-26: o nascimento dos perfis da empresa tem teste próprio; aqui só o encaixe depois da conta criada.
const bootstrapRoles = vi.hoisted(() => vi.fn())
vi.mock('@/features/company-roles/services/company-role-bootstrap', () => ({ bootstrapCompanyRolesAfterCreate: bootstrapRoles }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    exists: mocks.exists,
    findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...args) }) }),
    updateOne: mocks.updateOne,
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/services/account-admin', () => ({
  createProfileWithAccount: mocks.create,
  newAccountIds: () => ({ _id: 'p-novo', authId: 'p-novo' }),
}))
vi.mock('@/features/companies/services/company-service', () => ({
  assertSlugAvailable: mocks.assertSlug,
  createCompany: mocks.createCompany,
  removeCompanyAfterFailedSetup: mocks.removeCompany,
}))
// ZC-82: a confirmação de cadastro é do módulo Autenticação (testada em account-invites.test.ts); aqui, quando sai.
vi.mock('@/features/auth/services/account-invites', () => ({ notifyAccountCreated: mocks.notify }))
vi.mock('@/features/auth/services/signup-settings', () => ({
  // Método "E-mail e senha" ligado (o desligado é coberto em register-route-password-off.test.ts).
  assertPasswordSignupEnabled: async () => undefined,
  signupRoleIds: mocks.roles,
  signupRequirements: async () => ({ roleIds: await mocks.roles(), versaoTermos: await mocks.terms() }),
}))

import { findOrCreateGoogleAccount, registerAccount, registerAccountWithCompany } from '@/features/auth/services/account-signup'
import { DomainError } from '@/lib/auth/company-route'

const PADRAO = 'cccccccccccccccccccccccc'
const EMPRESA = 'eeeeeeeeeeeeeeeeeeeeeeee'
const novo = { nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 3 }
const unavailable = () => new DomainError(503, 'Cadastro indisponível', 'SIGNUP_UNAVAILABLE')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles.mockResolvedValue([PADRAO])
  mocks.terms.mockResolvedValue(3)
  mocks.exists.mockResolvedValue(null)
  mocks.findOne.mockResolvedValue(null)
  mocks.create.mockImplementation(async (input: { nome: string; email: string }) => ({ _id: 'p-novo', authId: 'p-novo', nome: input.nome, email: input.email }))
  mocks.assertSlug.mockResolvedValue(undefined)
  mocks.createCompany.mockResolvedValue({ id: EMPRESA, slug: 'acme' })
  mocks.removeCompany.mockResolvedValue(undefined)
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

describe('autocadastro com a empresa (ZC-11)', () => {
  const comEmpresa = { ...novo, empresa: { nome: 'Acme', slug: 'acme' } }

  it('cria a empresa ativa e a conta vinculada SÓ a ela, com o perfil padrão e o aceite; a auditoria da empresa já leva o autor', async () => {
    await expect(registerAccountWithCompany(comEmpresa)).resolves.toEqual({ id: 'p-novo', email: 'ana@x.com', companyId: EMPRESA, slug: 'acme' })
    // ZC-23 (D24): quem criou a empresa no autocadastro fica gravado em `criadaPor`.
    expect(mocks.createCompany).toHaveBeenCalledWith({ nome: 'Acme', slug: 'acme', ativa: true }, { userId: 'p-novo', authId: 'p-novo' }, { criadaPor: 'p-novo' })
    expect(mocks.create).toHaveBeenCalledWith(
      { ids: { _id: 'p-novo', authId: 'p-novo' }, nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', aceiteTermos: { versao: 3, aceitoEm: expect.any(Date) } },
      { roles: [PADRAO], extra: { empresas: [{ companyId: EMPRESA, filiais: [], regionais: [] }] } },
      'self-signup',
    )
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Usuario', depois: expect.objectContaining({ empresas: [EMPRESA], origem: 'autocadastro' }) }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain('S3nhaForte!')
    expect(mocks.removeCompany).not.toHaveBeenCalled()
    // ZC-26: só depois da conta criada (o teto é o perfil do dono) os perfis da empresa nascem.
    expect(bootstrapRoles).toHaveBeenCalledWith(EMPRESA, { userId: 'p-novo', authId: 'p-novo' })
  })

  it('e-mail já cadastrado → 409 EMAIL_TAKEN sem criar a empresa', async () => {
    mocks.exists.mockResolvedValueOnce({ _id: 'x' })
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' })
    expect(mocks.createCompany).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('slug já usado → 409 SLUG_TAKEN sem criar a empresa nem a conta', async () => {
    mocks.assertSlug.mockRejectedValueOnce(new DomainError(409, 'Este identificador já está em uso por outra empresa', 'SLUG_TAKEN'))
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toMatchObject({ status: 409, code: 'SLUG_TAKEN' })
    expect(mocks.createCompany).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('a conta falha depois da empresa (corrida do e-mail ou erro qualquer) → a empresa é removida', async () => {
    mocks.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' })
    expect(mocks.removeCompany).toHaveBeenCalledWith(EMPRESA, { userId: 'p-novo', authId: 'p-novo' }, expect.any(String))

    mocks.create.mockRejectedValueOnce(new Error('falhou'))
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toThrow('falhou')
    expect(mocks.removeCompany).toHaveBeenCalledTimes(2)
  })

  it('versão dos termos desatualizada ou cadastro fechado: nada é gravado', async () => {
    mocks.terms.mockResolvedValueOnce(4)
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toMatchObject({ code: 'LEGAL_VERSION_OUTDATED' })
    mocks.roles.mockRejectedValueOnce(unavailable())
    await expect(registerAccountWithCompany(comEmpresa)).rejects.toMatchObject({ code: 'SIGNUP_UNAVAILABLE' })
    expect(mocks.createCompany).not.toHaveBeenCalled()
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

  it('e-mail novo: cria a conta sem senha com o perfil padrão e a empresa pendente (ZC-11)', async () => {
    const outcome = await findOrCreateGoogleAccount({ email: 'novo@x.com', name: 'Novo Usuário' })
    expect(mocks.create).toHaveBeenCalledWith({ nome: 'Novo Usuário', email: 'novo@x.com', empresaPendente: true }, { roles: [PADRAO], extra: { empresas: [] } }, 'google-signin')
    expect(outcome).toMatchObject({ status: 'ok', created: true, user: { id: 'p-novo' } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ origem: 'google', empresaPendente: true }) }))
    expect(mocks.createCompany).not.toHaveBeenCalled()
  })

  it('e-mail novo sem perfil padrão: SIGNUP_UNAVAILABLE; sem e-mail: no-email', async () => {
    mocks.roles.mockRejectedValue(unavailable())
    await expect(findOrCreateGoogleAccount({ email: 'novo@x.com' })).rejects.toMatchObject({ code: 'SIGNUP_UNAVAILABLE' })
    await expect(findOrCreateGoogleAccount({ email: '' })).resolves.toEqual({ status: 'no-email' })
  })
})

describe('confirmação de cadastro (ZC-82)', () => {
  const SEMPRE = { nome: 'Ana Souza', email: 'ana@x.com' }

  it('sai no autocadastro (com e sem empresa) para a conta nova', async () => {
    await registerAccount(novo)
    expect(mocks.notify).toHaveBeenCalledWith({ accountId: 'p-novo', ...SEMPRE })
    mocks.notify.mockClear()
    await registerAccountWithCompany({ ...novo, empresa: { nome: 'Acme', slug: 'acme' } })
    expect(mocks.notify).toHaveBeenCalledWith({ accountId: 'p-novo', ...SEMPRE })
  })

  it('sai no primeiro login com Google que cria a conta; não sai quando a conta já existia', async () => {
    await findOrCreateGoogleAccount({ sub: 'g1', email: 'ana@x.com', name: 'Ana Souza' })
    expect(mocks.notify).toHaveBeenCalledWith({ accountId: 'p-novo', ...SEMPRE })
    mocks.notify.mockClear()
    mocks.findOne.mockResolvedValue({ _id: 'p1', authId: 'p1', nome: 'Ana', email: 'ana@x.com', ativo: true })
    await findOrCreateGoogleAccount({ sub: 'g1', email: 'ana@x.com', name: 'Ana' })
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('não sai quando o cadastro falha (e-mail já usado)', async () => {
    mocks.exists.mockResolvedValue({ _id: 'x' })
    await expect(registerAccount(novo)).rejects.toMatchObject({ status: 409 })
    expect(mocks.notify).not.toHaveBeenCalled()
  })
})

describe('limite do plano (ZC-12)', () => {
  it('o cadastro com a empresa nunca é bloqueado pelo limite de usuários: o primeiro usuário sempre entra', async () => {
    await expect(registerAccountWithCompany({ ...novo, empresa: { nome: 'Acme', slug: 'acme' } })).resolves.toMatchObject({ companyId: EMPRESA })
  })
})
