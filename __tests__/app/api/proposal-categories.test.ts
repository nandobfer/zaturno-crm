import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  categoryFind: vi.fn(),
  categoryFindOne: vi.fn(),
  categoryExists: vi.fn(),
  categoryCount: vi.fn(),
  categoryDelete: vi.fn(),
  categorySave: vi.fn(),
  templateExists: vi.fn(),
  recordAudit: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: vi.fn() }))
vi.mock('@/lib/db/models/ProposalTemplate', () => ({ ProposalTemplate: { exists: mocks.templateExists, aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/ProposalCategory', () => {
  function ProposalCategory(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'ca0000000000000000000009' })
  }
  ProposalCategory.prototype.set = vi.fn()
  ProposalCategory.prototype.save = function () {
    return mocks.categorySave(this)
  }
  ProposalCategory.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(ProposalCategory, {
    find: (...a: unknown[]) => chain(mocks.categoryFind(...a)),
    findOne: (...a: unknown[]) => chain(mocks.categoryFindOne(...a)),
    exists: mocks.categoryExists,
    countDocuments: mocks.categoryCount,
    deleteOne: mocks.categoryDelete,
    updateOne: vi.fn(),
  })
  return { ProposalCategory }
})

import * as categoriesRoute from '@/app/api/[slug]/settings/proposal-categories/route'
import { categoryKey, createProposalCategory, removeProposalCategory } from '@/features/proposals/services/proposal-category-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const CATEGORY = 'ca0000000000000000000001'
const propostas = { _id: CATEGORY, nome: 'Propostas', titulo: 'Proposta', artigo: 'a', ordem: 0 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.categoryFind.mockReturnValue([propostas])
  mocks.categoryFindOne.mockReturnValue(propostas)
  mocks.categoryExists.mockResolvedValue(null)
  mocks.categoryCount.mockResolvedValue(2)
  mocks.templateExists.mockResolvedValue(null)
})

describe('categorias dos modelos de proposta (RN-036, RN-037)', () => {
  it('nome único sem diferença de acento e maiúsculas', async () => {
    expect(categoryKey('  Orçamentos  Técnicos ')).toBe(categoryKey('orcamentos tecnicos'))
    mocks.categoryExists.mockResolvedValue({ _id: 'x' })
    await expect(createProposalCategory(companyCtx(['admin']), { nome: 'ORÇAMENTOS', titulo: 'Orçamento', artigo: 'o' })).rejects.toMatchObject({ status: 422, code: 'CATEGORY_DUPLICATED' })
  })

  it('cria com o artigo e audita', async () => {
    mocks.categoryFindOne.mockReturnValue({ ordem: 0 })
    const dto = await createProposalCategory(companyCtx(['admin']), { nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o' })
    expect(dto).toMatchObject({ nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o', ordem: 1 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CategoriaProposta', acao: 'CRIAR' }))
  })

  it('só quem edita modelos com escopo global gerencia categorias (Gerente de filial não)', async () => {
    await expect(createProposalCategory(companyCtx(['gerente']), { nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o' })).rejects.toMatchObject({ status: 403, code: 'CATEGORY_FORBIDDEN' })
  })

  it('categoria com modelos e a última categoria não são excluídas', async () => {
    mocks.templateExists.mockResolvedValue({ _id: 't1' })
    await expect(removeProposalCategory(companyCtx(['admin']), CATEGORY)).rejects.toMatchObject({ status: 409, code: 'CATEGORY_HAS_TEMPLATES' })
    mocks.templateExists.mockResolvedValue(null)
    mocks.categoryCount.mockResolvedValue(1)
    await expect(removeProposalCategory(companyCtx(['admin']), CATEGORY)).rejects.toMatchObject({ status: 409, code: 'CATEGORY_LAST' })
    expect(mocks.categoryDelete).not.toHaveBeenCalled()
    mocks.categoryCount.mockResolvedValue(2)
    await removeProposalCategory(companyCtx(['admin']), CATEGORY)
    expect(mocks.categoryDelete).toHaveBeenCalledTimes(1)
  })

  it('rota: slug inexistente → 404; sem settings.sales.view → 403; lista com "podeGerenciar"', async () => {
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await categoriesRoute.GET(new NextRequest('http://x'), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await categoriesRoute.GET(new NextRequest('http://x'), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['admin']))
    const res = await categoriesRoute.GET(new NextRequest('http://x'), params)
    expect(await res.json()).toMatchObject({ data: { categorias: [{ nome: 'Propostas', titulo: 'Proposta' }], podeGerenciar: true } })
  })
})
