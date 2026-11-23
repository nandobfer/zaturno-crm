import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsBlockingMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  updateOne: vi.fn(),
  assertSlug: vi.fn(),
  createCompany: vi.fn(),
  removeCompany: vi.fn(),
  getAssignment: vi.fn(),
  setAssignment: vi.fn(),
  recordAudit: vi.fn(),
}))

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsBlockingMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
// ZC-26: o nascimento dos perfis da empresa tem teste próprio; aqui só o encaixe depois do vínculo.
const bootstrapRoles = vi.hoisted(() => vi.fn())
vi.mock('@/features/company-roles/services/company-role-bootstrap', () => ({ bootstrapCompanyRolesAfterCreate: bootstrapRoles }))
vi.mock('@/lib/db/models/User', () => ({
  User: { findOneAndUpdate: (...a: unknown[]) => ({ lean: () => mocks.claim(...a) }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/users/services/account-admin', () => ({ getAssignment: mocks.getAssignment, setAssignment: mocks.setAssignment }))
vi.mock('@/features/companies/services/company-service', () => ({
  assertSlugAvailable: mocks.assertSlug,
  createCompany: mocks.createCompany,
  removeCompanyAfterFailedSetup: mocks.removeCompany,
}))

import { completeCompanySetup } from '@/features/companies/services/company-setup'
import { buildAuthContext } from '@/lib/auth/context'
import { DomainError } from '@/lib/auth/company-route'
import { IDS, makeRoleRow, makeUser } from '../../helpers/auth'

const NOVA = 'eeeeeeeeeeeeeeeeeeeeeeee'
const OUTRA = 'ffffffffffffffffffffffff'
const PADRAO = 'cccccccccccccccccccccccc'
const pending = (empresaPendente = true) => buildAuthContext(makeUser(['vendedor'], [], { empresaPendente }))
const input = { nome: 'Acme', slug: 'acme' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.assertSlug.mockResolvedValue(undefined)
  mocks.claim.mockResolvedValue({ _id: IDS.user })
  mocks.createCompany.mockResolvedValue({ id: NOVA, slug: 'acme' })
  mocks.getAssignment.mockResolvedValue({ roles: [PADRAO], extra: { empresas: [] } })
  mocks.setAssignment.mockResolvedValue(undefined)
})

describe('"Crie sua empresa" do primeiro login com Google (ZC-11)', () => {
  it('cria a empresa ativa, vincula a conta existente mantendo os cargos e limpa a pendência de forma atômica', async () => {
    const auth = pending()
    await expect(completeCompanySetup(auth, input)).resolves.toEqual({ companyId: NOVA, slug: 'acme' })
    expect(mocks.claim).toHaveBeenCalledWith({ _id: String(auth.user._id), empresaPendente: true }, { $set: { empresaPendente: false } }, expect.anything())
    // ZC-23 (D24): também no primeiro login com o Google, quem cria a empresa fica em `criadaPor`.
    expect(mocks.createCompany).toHaveBeenCalledWith({ nome: 'Acme', slug: 'acme', ativa: true }, { userId: String(auth.user._id), authId: auth.user.authId }, { criadaPor: String(auth.user._id) })
    expect(mocks.setAssignment).toHaveBeenCalledWith(auth.user.authId, { roles: [PADRAO], extra: { empresas: [{ companyId: NOVA, filiais: [], regionais: [] }] } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Usuario', acao: 'ATUALIZAR', companyId: NOVA, depois: expect.objectContaining({ empresas: [NOVA], empresaPendente: false }) }))
    expect(mocks.removeCompany).not.toHaveBeenCalled()
    expect(mocks.updateOne).not.toHaveBeenCalled()
    // ZC-26: os perfis da empresa nascem com o dono já vinculado.
    expect(bootstrapRoles).toHaveBeenCalledWith(NOVA, { userId: String(auth.user._id), authId: auth.user.authId })
  })

  it('depois do vínculo, o perfil padrão (restrito a empresa) só alcança a empresa criada', () => {
    const ctx = buildAuthContext(makeUser(['vendedor'], [{ companyId: NOVA, filiais: [] }], { cargos: [makeRoleRow('vendedor')] }))
    expect(ctx.companyAccess).toBe('linked')
    expect(ctx.companyIds).toEqual([NOVA])
    expect(ctx.companyIds).not.toContain(OUTRA)
  })

  it('conta sem a marca (criada pelo admin ou que já criou a empresa) → 409 COMPANY_SETUP_DONE, nada é gravado', async () => {
    await expect(completeCompanySetup(pending(false), input)).rejects.toMatchObject({ status: 409, code: 'COMPANY_SETUP_DONE' })
    expect(mocks.claim).not.toHaveBeenCalled()
    expect(mocks.createCompany).not.toHaveBeenCalled()
  })

  it('outra aba já criou (a reserva não encontra a marca) → 409 sem criar a segunda empresa', async () => {
    mocks.claim.mockResolvedValue(null)
    await expect(completeCompanySetup(pending(), input)).rejects.toMatchObject({ code: 'COMPANY_SETUP_DONE' })
    expect(mocks.createCompany).not.toHaveBeenCalled()
  })

  it('slug já usado → 409 SLUG_TAKEN e a pendência continua', async () => {
    mocks.assertSlug.mockRejectedValue(new DomainError(409, 'Este identificador já está em uso por outra empresa', 'SLUG_TAKEN'))
    await expect(completeCompanySetup(pending(), input)).rejects.toMatchObject({ code: 'SLUG_TAKEN' })
    expect(mocks.claim).not.toHaveBeenCalled()
  })

  it('o vínculo falhou → a empresa é removida e a pendência volta', async () => {
    mocks.setAssignment.mockRejectedValue(new Error('store fora'))
    const auth = pending()
    await expect(completeCompanySetup(auth, input)).rejects.toThrow('store fora')
    expect(mocks.removeCompany).toHaveBeenCalledWith(NOVA, { userId: String(auth.user._id), authId: auth.user.authId }, expect.any(String))
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: String(auth.user._id) }, { $set: { empresaPendente: true } })
    expect(bootstrapRoles).not.toHaveBeenCalled()
  })

  it('a empresa falhou (corrida do slug) → nada a remover, a pendência volta', async () => {
    mocks.createCompany.mockRejectedValue(new DomainError(409, 'Este identificador já está em uso por outra empresa', 'SLUG_TAKEN'))
    await expect(completeCompanySetup(pending(), input)).rejects.toMatchObject({ code: 'SLUG_TAKEN' })
    expect(mocks.removeCompany).not.toHaveBeenCalled()
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: { empresaPendente: true } })
  })
})

describe('limite do plano (ZC-12)', () => {
  it('"Crie sua empresa" nunca é bloqueado pelo limite de usuários: o primeiro usuário sempre entra', async () => {
    await expect(completeCompanySetup(pending(), input)).resolves.toMatchObject({ companyId: NOVA })
  })
})
