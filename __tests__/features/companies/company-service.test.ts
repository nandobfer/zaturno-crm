import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  company: {
    findOne: vi.fn(),
    findById: vi.fn(),
    estimatedDocumentCount: vi.fn(),
    updateMany: vi.fn(),
    findOneAndUpdate: vi.fn(),
    save: vi.fn(),
    lastDoc: null as Record<string, unknown> | null,
  },
  branchExists: vi.fn(),
  recordAudit: vi.fn(),
  publishIdentity: vi.fn(),
  uploadFile: vi.fn(),
}))

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) })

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
  })
  return { Company }
})
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: mocks.branchExists, countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: vi.fn(async () => null), companyLogoKey: vi.fn(), companyCoverKey: vi.fn(() => 'companies/c/capa.jpg') }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile }))
vi.mock('@/features/companies/services/company-events', () => ({ publishCompanyIdentityUpdated: mocks.publishIdentity }))

import { createCompany, removeCompanyCover, updateCompany, updateCompanyCoverFocus, uploadCompanyCover } from '@/features/companies/services/company-service'
import { companyInputSchema } from '@/features/companies/schemas'

const actor = { userId: 'u1', authId: 'c1' }
const input = { nome: 'Acme', slug: 'acme', ativa: true, corPrimaria: '#0B57C4', corSecundaria: null, entrada: false, filialEntradaId: null }
const existing = (over: Record<string, unknown> = {}) => ({
  _id: 'cccccccccccccccccccccccc',
  slug: 'acme',
  nome: 'Acme',
  ativa: true,
  cores: { primaria: '#0B57C4' },
  entrada: false,
  filialEntradaId: null,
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
  it('a primeira empresa nasce como empresa de entrada e é auditada', async () => {
    mocks.company.estimatedDocumentCount.mockResolvedValue(0)
    const dto = await createCompany(input, actor)
    expect(dto.entrada).toBe(true)
    expect(mocks.company.updateMany).toHaveBeenCalledWith(
      { _id: { $ne: 'cccccccccccccccccccccccc' }, entrada: true },
      expect.objectContaining({ $set: { entrada: false, filialEntradaId: null } }),
    )
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Empresa', acao: 'CRIAR' }))
  })

  it('demais empresas não viram entrada automaticamente', async () => {
    mocks.company.estimatedDocumentCount.mockResolvedValue(3)
    expect((await createCompany(input, actor)).entrada).toBe(false)
    expect(mocks.company.updateMany).not.toHaveBeenCalled()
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

  it('não desmarca a empresa de entrada atual sem escolher outra', async () => {
    mocks.company.findById.mockResolvedValue(existing({ entrada: true }))
    await expect(updateCompany('cccccccccccccccccccccccc', { entrada: false }, actor)).rejects.toMatchObject({ status: 409 })
  })

  it('marcar outra como entrada desmarca a anterior', async () => {
    mocks.company.findById.mockResolvedValue(existing())
    mocks.company.findOneAndUpdate.mockResolvedValue(existing({ entrada: true }))
    await updateCompany('cccccccccccccccccccccccc', { entrada: true }, actor)
    expect(mocks.company.updateMany).toHaveBeenCalled()
  })

  it('filial de entrada precisa ser da própria empresa', async () => {
    mocks.company.findById.mockResolvedValue(existing({ entrada: true }))
    mocks.branchExists.mockResolvedValue(null)
    await expect(updateCompany('cccccccccccccccccccccccc', { filialEntradaId: '111111111111111111111111' }, actor)).rejects.toMatchObject({ status: 400 })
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

  it('schema do tema: descrição até 80 caracteres e ícone da lista', () => {
    expect(companyInputSchema.safeParse({ ...input, descricao: 'x'.repeat(81) }).success).toBe(false)
    expect(companyInputSchema.safeParse({ ...input, icone: 'foguete' }).success).toBe(false)
    expect(companyInputSchema.safeParse({ ...input, descricao: 'Pneus', icone: 'caminhao', menu: 'claro' }).success).toBe(true)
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
