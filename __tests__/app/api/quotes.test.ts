import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { planLimitsMock } from '../../helpers/plan-limits'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  leadFindOne: vi.fn(),
  offerFind: vi.fn(),
  productFind: vi.fn(),
  quoteExists: vi.fn(),
  quoteFindOne: vi.fn(),
  quoteFindOneAndUpdate: vi.fn(),
  quoteSave: vi.fn(),
  quoteFind: vi.fn(),
  quoteUpdateMany: vi.fn(),
  proposalUpdateMany: vi.fn(),
  proposalAggregate: vi.fn(),
  recordAudit: vi.fn(),
  onFirstQuote: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn(), userChannel: vi.fn() }))
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: { create: vi.fn() } }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onFirstQuote: mocks.onFirstQuote }))
vi.mock('@/features/products/services/product-image', () => ({ productImageUrl: vi.fn(async () => null) }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { findOne: (...a: unknown[]) => chain(mocks.leadFindOne(...a)) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain({ filialId: '111111111111111111111111' }) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain({ nome: 'Maringá Centro', uf: 'PR', ativa: true }) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: (...a: unknown[]) => chain(mocks.offerFind(...a)) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: (...a: unknown[]) => chain(mocks.productFind(...a)) } }))
vi.mock('@/lib/db/models/Quote', () => {
  function Quote(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'q1', createdAt: new Date() })
  }
  Quote.prototype.set = vi.fn()
  Quote.prototype.save = function () {
    return mocks.quoteSave(this)
  }
  Quote.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(Quote, {
    exists: mocks.quoteExists,
    findOne: (...a: unknown[]) => chain(mocks.quoteFindOne(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.quoteFindOneAndUpdate(...a)),
    find: (...a: unknown[]) => chain(mocks.quoteFind(...a)),
    updateMany: mocks.quoteUpdateMany,
  })
  return { Quote }
})
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { updateMany: mocks.proposalUpdateMany, aggregate: mocks.proposalAggregate } }))
vi.mock('@/lib/db/models/Counter', () => ({ nextSequence: vi.fn(async () => 45) }))

import { GET as catalogRoute } from '@/app/api/[slug]/leads/[id]/quotes/catalog/route'
import { POST as cancelRoute } from '@/app/api/[slug]/leads/[id]/quotes/[quoteId]/cancel/route'
import { cancelQuote, createQuote, listQuoteCatalog, updateQuote } from '@/features/funnel/services/quote-service'
import { quotableFilter } from '@/features/offers/services/offer-service'
import { quoteItemInputSchema } from '@/features/funnel/schemas'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'
import { consumeQuota, PlanLimitError, releaseQuota } from '@/features/company-plan/services/plan-limits'

const LEAD = '0000000000000000000000a1'
const PNEU = 'd0000000000000000000000d'
const ALINHAMENTO = 'd0000000000000000000000e'
const OFFER_A = 'f0000000000000000000000a'
const OFFER_B = 'f0000000000000000000000b'
// Preço cheio de todas as UFs; a filial do cliente (PR) cai para ele.
const precos = (valor: number) => [{ uf: '*', vigenteDesde: new Date(0), valores: { a_vista: valor } }]
const pneu = { _id: PNEU, sku: 'PNEU-1', nome: 'Pneu 185/65 R15', unidade: 'un', precos: precos(100), ativo: true }
const alinhamento = { _id: ALINHAMENTO, sku: 'SRV-1', nome: 'Alinhamento', unidade: 'serv', precos: precos(120), ativo: true }
// Duas ofertas cotáveis com o pneu: 10% (90) e R$ 15 de desconto (85) → vale a de menor preço.
const offerA = { _id: OFFER_A, nome: 'Outubro', itens: [{ _id: 'ia', productId: PNEU, desconto: { tipo: 'percentual', valor: 10 } }] }
const offerB = { _id: OFFER_B, nome: 'Queima', itens: [{ _id: 'ib', productId: PNEU, desconto: { tipo: 'valor', valor: 15 } }] }
const QUOTE = 'b0000000000000000000000b'
const openQuote = (over: Record<string, unknown> = {}) => ({
  _id: QUOTE, leadId: LEAD, status: 'aberta', total: 340,
  itens: [{ _id: 'i1', productId: PNEU, offerId: OFFER_B, ofertaNome: 'Queima', descricao: 'PNEU-1 · Pneu 185/65 R15', unidade: 'un', quantidade: 4, precoTabela: 100, pisoPreco: 85, precoUnitario: 85, subtotal: 340 }],
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c1', filialId: '111111111111111111111111', etapa: 'lead' })
  mocks.offerFind.mockReturnValue([offerA, offerB])
  mocks.productFind.mockReturnValue([pneu, alinhamento])
  mocks.quoteExists.mockResolvedValue(null)
  mocks.proposalAggregate.mockResolvedValue([])
  mocks.proposalUpdateMany.mockResolvedValue({ modifiedCount: 0 })
  mocks.quoteFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...openQuote(), ...update.$set }))
})

describe('limite de cotações por mês do plano (ZC-12)', () => {
  it('criar consome 1 cotação do ciclo; no limite, nada é gravado', async () => {
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([alinhamento])
    const ctx = companyCtx(['gerente'])
    await createQuote(ctx, LEAD, { itens: [{ productId: ALINHAMENTO, quantidade: 2 }] })
    expect(consumeQuota).toHaveBeenCalledWith(String(ctx.companyId), [{ feature: 'cotacoes_mes', n: 1 }])
    mocks.quoteSave.mockClear()
    vi.mocked(consumeQuota).mockRejectedValueOnce(new PlanLimitError({ feature: 'cotacoes_mes', plano: 'Lua', limite: 3, necessario: 1, saldo: 0 }, false))
    await expect(createQuote(ctx, LEAD, { itens: [{ productId: ALINHAMENTO, quantidade: 2 }] })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED', message: 'Seu plano Lua permite 3 cotações por mês. Para continuar, melhore o seu plano.' })
    expect(mocks.quoteSave).not.toHaveBeenCalled()
  })

  it('falha ao gravar devolve a cotação reservada', async () => {
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([alinhamento])
    mocks.quoteSave.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: ALINHAMENTO, quantidade: 2 }] })).rejects.toThrow('mongo fora')
    expect(releaseQuota).toHaveBeenCalledTimes(1)
  })
})

describe('cotação aberta: qualquer produto ativo', () => {
  it('regressão: sem nenhuma oferta cotável a cotação é criada pelo preço de tabela', async () => {
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([alinhamento])
    const quote = await createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: ALINHAMENTO, quantidade: 2 }] })
    expect(quote.itens[0]).toMatchObject({ productId: ALINHAMENTO, offerId: null, ofertaNome: null, precoUnitario: 120, precoTabela: 120, subtotal: 240 })
    expect(quote.total).toBe(240)
    expect(quote.economia).toBe(0)
  })

  it('produto em oferta entra pelo MENOR preço entre as ofertas cotáveis da filial do cliente', async () => {
    const quote = await createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 4 }] })
    expect(quote.itens[0]).toMatchObject({ offerId: OFFER_B, ofertaNome: 'Queima', precoTabela: 100, precoUnitario: 85, subtotal: 340, descricao: 'PNEU-1 · Pneu 185/65 R15' })
    expect(quote.economia).toBe(60)
    const filter = mocks.offerFind.mock.calls[0]![0]
    expect(filter).toMatchObject({ ativa: true })
    expect(JSON.stringify(filter.$or)).toContain('111111111111111111111111')
  })

  it('mistura itens com e sem oferta na mesma cotação', async () => {
    const quote = await createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }, { productId: ALINHAMENTO, quantidade: 1 }] })
    expect(quote.itens.map((item) => item.ofertaNome)).toEqual(['Queima', null])
    expect(quote.total).toBe(205)
  })

  it('produto inativo, de outra empresa ou repetido é recusado', async () => {
    mocks.productFind.mockReturnValue([{ ...pneu, ativo: false }])
    await expect(createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })).rejects.toMatchObject({ code: 'PRODUCT_INACTIVE' })
    mocks.productFind.mockReturnValue([])
    await expect(createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' })
    mocks.productFind.mockReturnValue([pneu])
    await expect(createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }, { productId: PNEU, quantidade: 2 }] })).rejects.toMatchObject({ code: 'PRODUCT_DUPLICATED' })
  })

  it('primeira cotação move o lead para Venda quente (automático)', async () => {
    await createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })
    expect(mocks.onFirstQuote).toHaveBeenCalled()
    mocks.quoteExists.mockResolvedValue({ _id: 'q0' })
    mocks.onFirstQuote.mockClear()
    await createQuote(companyCtx(['gerente']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })
    expect(mocks.onFirstQuote).not.toHaveBeenCalled()
  })

  it('item já cotado mantém o preço congelado mesmo após o produto e a oferta mudarem', async () => {
    mocks.quoteFindOne.mockReturnValue({
      _id: 'q1', status: 'aberta', total: 10,
      itens: [{ _id: 'i1', productId: PNEU, offerId: OFFER_A, ofertaNome: 'Outubro', descricao: 'Pneu', unidade: 'un', quantidade: 1, precoTabela: 12, precoUnitario: 10, subtotal: 10 }],
    })
    mocks.productFind.mockReturnValue([{ ...pneu, precos: precos(999) }])
    const quote = await updateQuote(companyCtx(['gerente']), LEAD, 'b0000000000000000000000b', { itens: [{ id: 'i1', quantidade: 4 }] })
    expect(quote.itens[0]).toMatchObject({ precoUnitario: 10, subtotal: 40 })
    expect(quote.total).toBe(40)
    expect(quote.economia).toBe(8)
  })

  it('catálogo: filtra com/sem oferta e mostra o preço com que o produto entraria', async () => {
    const ctx = companyCtx(['gerente'])
    const all = (await listQuoteCatalog(ctx, LEAD, { oferta: 'todos' })).produtos
    expect(all.map((item) => [item.sku, item.preco, item.oferta?.nome ?? null])).toEqual([['PNEU-1', 85, 'Queima'], ['SRV-1', 120, null]])
    expect((await listQuoteCatalog(ctx, LEAD, { oferta: 'com' })).produtos.map((item) => item.sku)).toEqual(['PNEU-1'])
    expect((await listQuoteCatalog(ctx, LEAD, { oferta: 'sem' })).produtos.map((item) => item.sku)).toEqual(['SRV-1'])
    expect((await listQuoteCatalog(ctx, LEAD, { oferta: 'todos', busca: 'alinh' })).produtos.map((item) => item.sku)).toEqual(['SRV-1'])
  })

  it('catálogo: slug inexistente → 404; sem quotes.edit → 403', async () => {
    const req = new NextRequest('http://x/api/acme/leads/a1/quotes/catalog')
    const params = { params: Promise.resolve({ slug: 'acme', id: LEAD }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await catalogRoute(req, params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await catalogRoute(req, params)).status).toBe(403)
  })

  it('filtro de cotáveis considera a vigência no instante', () => {
    const now = new Date('2026-09-10T00:00:00Z')
    expect(quotableFilter('c', '111111111111111111111111', now).$and).toEqual([{ $or: [{ 'vigencia.fim': null }, { 'vigencia.fim': { $gte: now } }] }])
  })
})

describe('cotação: vários produtos, piso de preço e cancelamento', () => {
  it('3 produtos (oferta A, sem oferta e oferta B): preço certo de cada um e total correto (CA-046, CA-047)', async () => {
    const PNEU2 = 'd0000000000000000000000f'
    const pneu2 = { _id: PNEU2, sku: 'PNEU-2', nome: 'Pneu 175/70 R14', unidade: 'un', precos: precos(200), ativo: true }
    mocks.productFind.mockReturnValue([pneu, alinhamento, pneu2])
    mocks.offerFind.mockReturnValue([{ _id: OFFER_A, nome: 'Outubro', itens: [{ _id: 'ia2', productId: PNEU2, desconto: { tipo: 'percentual', valor: 10 } }] }, offerB])
    const quote = await createQuote(companyCtx(['vendedor']), LEAD, {
      itens: [
        { productId: PNEU2, quantidade: 2 },
        { productId: ALINHAMENTO, quantidade: 1 },
        { productId: PNEU, quantidade: 4 },
      ],
    })
    expect(quote.itens.map((item) => [item.ofertaNome, item.precoUnitario, item.pisoPreco, item.subtotal])).toEqual([
      ['Outubro', 180, 180, 360],
      [null, 120, 120, 120],
      ['Queima', 85, 85, 340],
    ])
    expect(quote.total).toBe(820)
    expect(quote.economia).toBe(100)
  })

  it('preço abaixo do piso é recusado com o piso indicado; acima é aceito (CA-006, CA-007)', async () => {
    await expect(createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1, precoUnitario: 80 }] })).rejects.toMatchObject({
      status: 422,
      code: 'PRICE_BELOW_FLOOR',
      message: 'O preço mínimo de PNEU-1 · Pneu 185/65 R15 é R$ 85,00.',
    })
    const quote = await createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1, precoUnitario: 95 }] })
    expect(quote.itens[0]).toMatchObject({ pisoPreco: 85, precoUnitario: 95, subtotal: 95 })
    // Preço acima da tabela não gera economia negativa.
    expect((await createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1, precoUnitario: 130 }] })).economia).toBe(0)
  })

  it('produto grátis entra como brinde a R$ 0,00; R$ 0,00 num produto pago é recusado pelo piso (ZC-35)', async () => {
    const BRINDE = 'd0000000000000000000000e'
    mocks.productFind.mockReturnValue([pneu, { _id: BRINDE, sku: 'BRINDE', nome: 'Chaveiro', unidade: 'un', precos: precos(0), ativo: true }])
    mocks.offerFind.mockReturnValue([])
    const quote = await createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: BRINDE, quantidade: 2, precoUnitario: 0 }] })
    expect(quote.itens[0]).toMatchObject({ pisoPreco: 0, precoUnitario: 0, precoTabela: 0, subtotal: 0 })
    expect(quoteItemInputSchema.safeParse({ productId: BRINDE, quantidade: 1, precoUnitario: 0 }).success).toBe(true)
    expect(quoteItemInputSchema.safeParse({ productId: BRINDE, quantidade: 1, precoUnitario: -1 }).success).toBe(false)
    await expect(createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1, precoUnitario: 0 }] })).rejects.toMatchObject({ code: 'PRICE_BELOW_FLOOR' })
  })

  it('editar: ajuste acima do piso grava e marca a alteração; abaixo do piso é recusado', async () => {
    mocks.quoteFindOne.mockReturnValue(openQuote())
    await expect(updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { itens: [{ id: 'i1', quantidade: 4, precoUnitario: 84 }] })).rejects.toMatchObject({ code: 'PRICE_BELOW_FLOOR' })
    const quote = await updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { itens: [{ id: 'i1', quantidade: 4, precoUnitario: 90 }] })
    expect(quote).toMatchObject({ total: 360 })
    expect(mocks.quoteFindOneAndUpdate.mock.calls[0]![1].$set.itensAlteradosEm).toBeInstanceOf(Date)
  })

  it('editar sem mudança real não grava (a proposta não fica desatualizada à toa)', async () => {
    mocks.quoteFindOne.mockReturnValue(openQuote())
    await updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { itens: [{ id: 'i1', quantidade: 4 }] })
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
  })

  it('cotação aceita ou cancelada não é alterada (CA-010)', async () => {
    mocks.quoteFindOne.mockReturnValue(openQuote({ status: 'aceita' }))
    await expect(updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { itens: [{ id: 'i1', quantidade: 1 }] })).rejects.toMatchObject({
      status: 409,
      message: 'Esta cotação está aceita e não pode mais ser alterada.',
    })
  })

  it('cancelar: a cotação e as propostas ligadas passam a canceladas, com auditoria (CA-016)', async () => {
    mocks.quoteFindOne.mockReturnValue(openQuote())
    mocks.quoteFind.mockReturnValue([{ _id: QUOTE, total: 340 }])
    mocks.proposalUpdateMany.mockResolvedValue({ modifiedCount: 2 })
    const ctx = companyCtx(['vendedor'])
    const result = await cancelQuote(ctx, LEAD, QUOTE)
    expect(result).toEqual({ propostas: 2 })
    expect(mocks.quoteUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ status: 'aberta' }), expect.objectContaining({ $set: expect.objectContaining({ status: 'cancelada', cancelamentoOrigem: 'manual', canceladaEtapa: null }) }))
    // Histórico do cliente (issue #123): "Cancelada por {nome}".
    const [, update] = mocks.quoteUpdateMany.mock.calls[0] as [unknown, { $set: { canceladaPor: { userId: unknown; nome: string | null } } }]
    expect(String(update.$set.canceladaPor.userId)).toBe(ctx.auth.userId)
    expect(update.$set.canceladaPor.nome).toBe(ctx.auth.user.nome || null)
    expect(mocks.proposalUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ quoteId: { $in: [QUOTE] }, canceladaEm: null }), { $set: { canceladaEm: expect.any(Date) } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cotacao', acao: 'CANCELAR' }))
  })

  it('lead fora do escopo: cotação inacessível (CA-044); rota de cancelar com slug inexistente → 404', async () => {
    mocks.leadFindOne.mockReturnValue(null)
    await expect(createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })).rejects.toMatchObject({ status: 404 })
    await expect(cancelQuote(companyCtx(['vendedor']), LEAD, QUOTE)).rejects.toMatchObject({ status: 404 })
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    const res = await cancelRoute(new NextRequest('http://x', { method: 'POST' }), { params: Promise.resolve({ slug: 'acme', id: LEAD, quoteId: QUOTE }) })
    expect(res.status).toBe(404)
  })

  it('lead fora de andamento não recebe cotação', async () => {
    mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c1', filialId: null, etapa: 'perdido' })
    await expect(createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })).rejects.toMatchObject({
      code: 'LEAD_NOT_QUOTABLE',
      message: 'Este lead está em Perdido. Cotações só podem ser criadas para leads em andamento.',
    })
  })
})

describe('filial da venda: preço da UF congelado no item', () => {
  beforeEach(() => {
    mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: '111111111111111111111111', etapa: 'lead' })
    mocks.quoteExists.mockResolvedValue(true)
    mocks.quoteSave.mockResolvedValue(undefined)
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([{ ...pneu, precos: [...precos(100), { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 90 } }] }])
  })

  it('preço cheio da UF da filial da venda; a cotação e o item guardam a filial e a UF', async () => {
    const quote = await createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 2 }] })
    expect(quote.filialVenda).toEqual({ id: '111111111111111111111111', nome: 'Maringá Centro', uf: 'PR' })
    expect(quote.itens[0]).toMatchObject({ uf: 'PR', precoTabela: 90, precoUnitario: 90, subtotal: 180 })
  })

  it('produto sem preço na UF da filial não é cotado (PRODUCT_WITHOUT_PRICE)', async () => {
    mocks.productFind.mockReturnValue([{ ...pneu, precos: [{ uf: 'SP', vigenteDesde: new Date(0), valores: { a_vista: 90 } }] }])
    await expect(createQuote(companyCtx(['vendedor']), LEAD, { itens: [{ productId: PNEU, quantidade: 1 }] })).rejects.toMatchObject({ status: 422, code: 'PRODUCT_WITHOUT_PRICE' })
  })

  it('trocar a filial da venda exige os itens e recalcula todos pela UF nova', async () => {
    mocks.quoteFindOne.mockReturnValue({ ...openQuote({ filialVenda: { filialId: '222222222222222222222222', nome: 'Londrina', uf: 'PR' }, itens: [{ _id: 'i1', productId: PNEU, offerId: null, offerItemId: null, descricao: 'PNEU-1 · Pneu 185/65 R15', unidade: 'un', quantidade: 1, precoTabela: 100, pisoPreco: 100, precoUnitario: 100, subtotal: 100 }] }) })
    await expect(updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { filialVendaId: '111111111111111111111111' })).rejects.toMatchObject({ status: 422, code: 'QUOTE_ITEMS_REQUIRED' })
    mocks.quoteFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: { itens: unknown; filialVenda: unknown } }) => ({ ...openQuote(), filialVenda: update.$set.filialVenda, itens: update.$set.itens }))
    const quote = await updateQuote(companyCtx(['vendedor']), LEAD, QUOTE, { filialVendaId: '111111111111111111111111', itens: [{ id: 'i1', productId: PNEU, quantidade: 1 }] })
    expect(quote.itens[0]).toMatchObject({ uf: 'PR', precoTabela: 90, precoUnitario: 90 })
    expect(quote.filialVenda).toMatchObject({ nome: 'Maringá Centro', uf: 'PR' })
  })
})
