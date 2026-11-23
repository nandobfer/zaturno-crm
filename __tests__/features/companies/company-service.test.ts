import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock, companyPlanServiceMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  company: {
    findOne: vi.fn(),
    findById: vi.fn(),
    estimatedDocumentCount: vi.fn(),
    updateMany: vi.fn(),
    findOneAndUpdate: vi.fn(),
    save: vi.fn(),
    deleteOne: vi.fn(),
    lastDoc: null as Record<string, unknown> | null,
  },
  branchExists: vi.fn(),
  recordAudit: vi.fn(),
  publishIdentity: vi.fn(),
  uploadFile: vi.fn(),
}))

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) })

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/company-plan/services/company-plan-service', () => companyPlanServiceMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => {
  function Company(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'cccccccccccccccccccccccc' })
    mocks.company.lastDoc = this
  }
  Company.prototype.set = vi.fn()
  Company.prototype.save = function () {
    return mocks.company.save(this)
  }
  Company.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(Company, {
    findOne: (...args: unknown[]) => lean(mocks.company.findOne(...args)),
    findById: (...args: unknown[]) => lean(mocks.company.findById(...args)),
    estimatedDocumentCount: mocks.company.estimatedDocumentCount,
    updateMany: mocks.company.updateMany,
    findOneAndUpdate: (...args: unknown[]) => lean(mocks.company.findOneAndUpdate(...args)),
    deleteOne: mocks.company.deleteOne,
  })
  return { Company }
})
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: mocks.branchExists, countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: vi.fn(async () => null), companyLogoKey: vi.fn(), companyCoverKey: vi.fn(() => 'companies/c/capa.jpg') }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile }))
vi.mock('@/features/companies/services/company-events', () => ({ publishCompanyIdentityUpdated: mocks.publishIdentity }))

import { createCompany, removeCompanyAfterFailedSetup, removeCompanyCover, updateCompany, updateCompanyCoverFocus, uploadCompanyCover } from '@/features/companies/services/company-service'
import { companyInputSchema, companyUpdateSchema } from '@/features/companies/schemas'

const actor = { userId: 'u1', authId: 'c1' }
const input = { nome: 'Acme', slug: 'acme', ativa: true, corPrimaria: '#0B57C4', corSecundaria: null }
const existing = (over: Record<string, unknown> = {}) => ({
  _id: 'cccccccccccccccccccccccc',
  slug: 'acme',
  nome: 'Acme',
  ativa: true,
  cores: { primaria: '#0B57C4' },
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.findOne.mockResolvedValue(null)
  mocks.company.save.mockResolvedValue(undefined)
})

describe('schema da empresa', () => {
  it('recusa slug reservado ou fora do formato, com mensagens pt-BR', () => {
    expect(companyInputSchema.safeParse({ ...input, slug: 'cadastros' }).error?.issues[0].message).toMatch(/reservado/)
    expect(companyInputSchema.safeParse({ ...input, slug: '-acme' }).success).toBe(false)
    expect(companyInputSchema.safeParse({ ...input, corPrimaria: 'azul' }).error?.issues[0].message).toMatch(/#RRGGBB/)
  })
})

describe('createCompany', () => {
  it('cria e audita, sem empresa de entrada (#12): nada de marcar a primeira nem desmarcar as demais', async () => {
    mocks.company.estimatedDocumentCount.mockResolvedValue(0)
    const dto = await createCompany(input, actor)
    expect('entrada' in dto).toBe(false)
    expect('filialEntradaId' in dto).toBe(false)
    expect(mocks.company.lastDoc).not.toHaveProperty('entrada')
    expect(mocks.company.lastDoc).not.toHaveProperty('filialEntradaId')
    expect(mocks.company.updateMany).not.toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Empresa', acao: 'CRIAR' }))
  })

  it('slug já usado → 409', async () => {
    mocks.company.findOne.mockResolvedValue(existing({ _id: 'outra' }))
    await expect(createCompany(input, actor)).rejects.toMatchObject({ status: 409 })
  })
})

describe('updateCompany', () => {
  it('troca de slug é auditada com antes/depois', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    mocks.company.findOneAndUpdate.mockResolvedValue(existing({ slug: 'acme-nova' }))
    await updateCompany('cccccccccccccccccccccccc', { slug: 'acme-nova' }, actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { slug: 'acme' }, depois: { slug: 'acme-nova' } }))
  })

  it('regressão #12: o schema descarta empresa e filial de entrada; o serviço nunca grava esses campos', async () => {
    const parsed = companyUpdateSchema.parse({ nome: 'Acme', entrada: true, filialEntradaId: '111111111111111111111111' })
    expect(parsed).toEqual({ nome: 'Acme' })
    mocks.company.findById.mockResolvedValue(existing())
    mocks.company.findOneAndUpdate.mockResolvedValue(existing())
    await updateCompany('cccccccccccccccccccccccc', { nome: 'Acme', entrada: true, filialEntradaId: '111111111111111111111111' } as never, actor)
    const [, update] = mocks.company.findOneAndUpdate.mock.calls[0]
    expect(update.$set).toEqual({ nome: 'Acme' })
    expect(mocks.company.updateMany).not.toHaveBeenCalled()
    expect(mocks.branchExists).not.toHaveBeenCalled()
  })

  it('empresa inexistente → 404', async () => {
    mocks.company.findById.mockResolvedValue(null)
    await expect(updateCompany('cccccccccccccccccccccccc', { nome: 'X' }, actor)).rejects.toMatchObject({ status: 404 })
  })
})

describe('identidade do CRM (#189)', () => {
  const ID = 'cccccccccccccccccccccccc'

  it('descrição, ícone e fundo do menu são auditados e avisam o hub em tempo real', async () => {
    mocks.company.findById.mockResolvedValue(existing({ descricao: '', icone: 'predio', menu: 'marca' }))
    mocks.company.findOneAndUpdate.mockResolvedValue(existing({ descricao: 'Pneus', icone: 'caminhao', menu: 'escuro' }))
    const dto = await updateCompany(ID, { descricao: 'Pneus', icone: 'caminhao', menu: 'escuro' }, actor)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { descricao: '', icone: 'predio', menu: 'marca' }, depois: { descricao: 'Pneus', icone: 'caminhao', menu: 'escuro' } }))
    expect(mocks.publishIdentity).toHaveBeenCalledWith(ID)
    expect(dto).toMatchObject({ descricao: 'Pneus', icone: 'caminhao', menu: 'escuro', capa: null })
  })

  it('mudança fora da identidade (ex.: ativa) não avisa o hub', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    mocks.company.findOneAndUpdate.mockResolvedValue(existing({ ativa: false }))
    await updateCompany(ID, { ativa: false }, actor)
    expect(mocks.publishIdentity).not.toHaveBeenCalled()
  })

  it('schema do tema: descrição até 80 caracteres e ícone do lucide ou apelido antigo (ZC-22)', () => {
    expect(companyInputSchema.safeParse({ ...input, descricao: 'x'.repeat(81) }).success).toBe(false)
    const invalid = companyInputSchema.safeParse({ ...input, icone: 'foguete' })
    expect(invalid.success).toBe(false)
    expect(invalid.error?.issues[0]?.message).toBe('Ícone inválido')
    expect(companyInputSchema.safeParse({ ...input, icone: 'Building2' }).success).toBe(false)
    expect(companyInputSchema.safeParse({ ...input, descricao: 'Pneus', icone: 'caminhao', menu: 'claro' }).success).toBe(true)
    expect(companyInputSchema.safeParse({ ...input, icone: 'rocket' }).success).toBe(true)
    expect(companyUpdateSchema.safeParse({ icone: 'building-2' }).success).toBe(true)
  })

  it('capa: recusa formato fora de JPG/PNG/WebP com a mensagem da issue', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    const gif = new File(['x'], 'capa.gif', { type: 'image/gif' })
    await expect(uploadCompanyCover(ID, gif, { focoX: 50, focoY: 50 }, actor)).rejects.toMatchObject({ status: 400, message: 'Envie uma imagem JPG, PNG ou WebP de até 2 MB' })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('capa: envia, grava o enquadramento, audita e avisa o hub', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    mocks.company.findOneAndUpdate.mockResolvedValue(existing({ capa: { key: 'companies/c/capa.jpg', focoX: 30, focoY: 60 } }))
    await uploadCompanyCover(ID, new File(['x'], 'capa.jpg', { type: 'image/jpeg' }), { focoX: 30, focoY: 60 }, actor)
    expect(mocks.uploadFile).toHaveBeenCalledWith('companies/c/capa.jpg', expect.anything(), 'image/jpeg')
    expect(mocks.company.findOneAndUpdate.mock.calls[0]![1].$set.capa).toMatchObject({ key: 'companies/c/capa.jpg', focoX: 30, focoY: 60 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { capa: null }, depois: { capa: 'companies/c/capa.jpg', focoX: 30, focoY: 60 } }))
    expect(mocks.publishIdentity).toHaveBeenCalledWith(ID)
  })

  it('reenquadrar sem capa → 404; remover a capa audita e avisa', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    await expect(updateCompanyCoverFocus(ID, { focoX: 10, focoY: 10 }, actor)).rejects.toMatchObject({ status: 404 })

    mocks.company.findById.mockResolvedValue(existing({ capa: { key: 'k', focoX: 50, focoY: 50 } }))
    mocks.company.findOneAndUpdate.mockResolvedValue(existing())
    await removeCompanyCover(ID, actor)
    expect(mocks.company.findOneAndUpdate.mock.calls[0]![1].$set).toEqual({ capa: null })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { capa: 'k' }, depois: { capa: null } }))
    expect(mocks.publishIdentity).toHaveBeenCalledWith(ID)
  })
})

describe('compensação do autocadastro (ZC-11)', () => {
  it('remove a empresa criada para o cadastro que falhou e audita EXCLUIR com o motivo', async () => {
    const actor = { userId: 'u1', authId: 'u1' }
    await removeCompanyAfterFailedSetup('cccccccccccccccccccccccc', actor, 'falha ao criar a conta')
    expect(mocks.company.deleteOne).toHaveBeenCalledWith({ _id: 'cccccccccccccccccccccccc' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Empresa', acao: 'EXCLUIR', entidadeId: 'cccccccccccccccccccccccc', depois: { motivo: 'falha ao criar a conta' } }))
  })
})
