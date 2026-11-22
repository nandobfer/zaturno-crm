import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  companyExists: vi.fn(),
  regionExists: vi.fn(),
  regionSave: vi.fn(),
  branchExists: vi.fn(),
  branchSave: vi.fn(),
  branchFindOne: vi.fn(),
  branchUpdate: vi.fn(),
  recordAudit: vi.fn(),
}))

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) })

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { exists: mocks.companyExists } }))
vi.mock('@/lib/db/models/Region', () => {
  function Region(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'cccccccccccccccccccccccc' })
  }
  Region.prototype.set = vi.fn()
  Region.prototype.save = function () {
    return mocks.regionSave(this)
  }
  Region.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(Region, { exists: mocks.regionExists, find: () => ({ select: () => lean([{ _id: 'cccccccccccccccccccccccc', nome: 'PR + SC' }]) }) })
  return { Region }
})
vi.mock('@/lib/db/models/Branch', () => {
  function Branch(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: '111111111111111111111111' })
  }
  Branch.prototype.set = vi.fn()
  Branch.prototype.save = function () {
    return mocks.branchSave(this)
  }
  Branch.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(Branch, {
    exists: mocks.branchExists,
    findOne: () => ({ lean: () => mocks.branchFindOne() }),
    findOneAndUpdate: () => ({ lean: () => mocks.branchUpdate() }),
    find: () => ({ select: () => ({ lean: async () => [] }) }),
  })
  return { Branch }
})
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))

import { createRegion, listRegions } from '@/features/companies/services/region-service'
import { createBranch, updateBranch } from '@/features/companies/services/branch-service'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { regionInputSchema } from '@/features/companies/schemas'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const REGION = 'cccccccccccccccccccccccc'
const actor = { userId: 'u1', authId: 'c1' }
const branch = { codigo: 'CHA01', nome: 'Chapecó', cidade: 'Chapecó', uf: 'SC' as const, regionalId: REGION, ativa: true }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companyExists.mockResolvedValue({ _id: COMPANY })
  mocks.regionExists.mockResolvedValue(null)
  mocks.branchExists.mockResolvedValue(null)
})

describe('cadastro de regionais', () => {
  it('cria a regional com código em maiúsculas e audita', async () => {
    const dto = await createRegion(COMPANY, regionInputSchema.parse({ codigo: 'pr-sc', nome: 'PR + SC', ativa: true }), actor)
    expect(dto).toMatchObject({ codigo: 'PR-SC', nome: 'PR + SC', filiaisCount: 0 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Regional', acao: 'CRIAR', companyId: COMPANY }))
  })

  it('código ou nome repetido na empresa → 409', async () => {
    mocks.regionExists.mockResolvedValueOnce({ _id: 'x' })
    await expect(createRegion(COMPANY, { codigo: '32', nome: 'PR + SC', ativa: true }, actor)).rejects.toMatchObject({ status: 409, code: 'REGION_CODE_TAKEN' })
    expect(mocks.regionSave).not.toHaveBeenCalled()
  })

  it('empresa inexistente → 404', async () => {
    mocks.companyExists.mockResolvedValue(null)
    await expect(listRegions(COMPANY)).rejects.toMatchObject({ status: 404 })
  })
})

describe('regional na filial', () => {
  it('filial com regional ativa da empresa mostra o nome da regional', async () => {
    mocks.regionExists.mockResolvedValue({ _id: REGION })
    const dto = await createBranch(COMPANY, branch, actor)
    expect(mocks.regionExists).toHaveBeenCalledWith({ _id: REGION, companyId: COMPANY, ativa: true })
    expect(dto).toMatchObject({ regionalId: REGION, regional: 'PR + SC' })
  })

  it('regional de outra empresa ou inativa → 400, sem gravar a filial', async () => {
    await expect(createBranch(COMPANY, branch, actor)).rejects.toMatchObject({ status: 400, code: 'INVALID_REGION' })
    expect(mocks.branchSave).not.toHaveBeenCalled()
  })
})

describe('limite de filiais do plano (ZC-12)', () => {
  const BRANCH = '111111111111111111111111'
  const limit = () => new PlanLimitError({ feature: 'filiais', plano: 'Lua', limite: 1, necessario: 1, saldo: 0 }, false)

  it('filial ativa nova passa pelo limite; no limite, nada é gravado; filial inativa não conta', async () => {
    mocks.regionExists.mockResolvedValue({ _id: REGION })
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    await expect(createBranch(COMPANY, branch, actor)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.branchSave).not.toHaveBeenCalled()
    vi.mocked(assertCanAdd).mockClear()
    await createBranch(COMPANY, { ...branch, ativa: false }, actor)
    expect(assertCanAdd).not.toHaveBeenCalled()
  })

  it('reativar uma filial passa pelo limite; inativar não', async () => {
    mocks.branchFindOne.mockResolvedValue({ _id: BRANCH, companyId: COMPANY, ...branch, ativa: false })
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    await expect(updateBranch(COMPANY, BRANCH, { ativa: true }, actor)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.branchUpdate).not.toHaveBeenCalled()
    mocks.branchFindOne.mockResolvedValue({ _id: BRANCH, companyId: COMPANY, ...branch, ativa: true })
    mocks.branchUpdate.mockResolvedValue({ _id: BRANCH, companyId: COMPANY, ...branch, ativa: false })
    vi.mocked(assertCanAdd).mockClear()
    await updateBranch(COMPANY, BRANCH, { ativa: false }, actor)
    expect(assertCanAdd).not.toHaveBeenCalled()
  })
})
