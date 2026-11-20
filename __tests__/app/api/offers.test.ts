import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  offerFind: vi.fn(),
  offerFindOne: vi.fn(),
  offerUpdate: vi.fn(),
  offerUpdateOne: vi.fn(),
  offerDelete: vi.fn(),
  offerSave: vi.fn(),
  saved: [] as Array<Record<string, unknown>>,
  productFind: vi.fn(),
  productFindOne: vi.fn(),
  campaigns: vi.fn(),
  campaignFindOne: vi.fn(),
  branches: vi.fn(),
  branchFindOne: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }), logger: { warn: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/features/products/services/product-image', () => ({ productImageUrl: async () => null }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: (...a: unknown[]) => chain(mocks.branches(...a)), findOne: (...a: unknown[]) => chain(mocks.branchFindOne(...a)) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain({ _id: 'c0000000000000000000000c', filialId: '111111111111111111111111' }) } }))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: { find: (...a: unknown[]) => chain(mocks.campaigns(...a)), findOne: (...a: unknown[]) => chain(mocks.campaignFindOne(...a)) },
}))
vi.mock('@/lib/db/models/Product', () => ({
  Product: { find: (...a: unknown[]) => chain(mocks.productFind(...a)), findOne: (...a: unknown[]) => chain(mocks.productFindOne(...a)) },
}))
vi.mock('@/lib/db/models/Offer', () => {
  function Offer(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: NEW_OFFER })
    mocks.saved.push(this)
  }
  Offer.prototype.set = vi.fn()
  Offer.prototype.save = function () {
    return mocks.offerSave(this)
  }
  Object.assign(Offer, {
    find: (...a: unknown[]) => chain(mocks.offerFind(...a)),
    findOne: (...a: unknown[]) => chain(mocks.offerFindOne(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.offerUpdate(...a)),
    updateOne: mocks.offerUpdateOne,
    deleteOne: mocks.offerDelete,
  })
  return { Offer }
})

const NEW_OFFER = 'f1111111111111111111111f'

import { GET as listRoute, POST as createRoute } from '@/app/api/[slug]/offers/route'
import { DELETE as deleteRoute, PUT as updateRoute } from '@/app/api/[slug]/offers/[id]/route'
import { PATCH as activeRoute } from '@/app/api/[slug]/offers/[id]/active/route'
import { POST as createForProductRoute } from '@/app/api/[slug]/products/[id]/offers/route'
import { DELETE as removeItemRoute, PUT as discountRoute } from '@/app/api/[slug]/products/[id]/offers/[offerId]/route'
import { quotableFilter } from '@/features/offers/services/offer-service'
import { GET as quotableRoute } from '@/app/api/[slug]/offers/quotable/route'
import { discountError, finalPrice, offerSituation } from '@/features/offers/constants'
import { discountSchema } from '@/features/offers/schemas'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'
import { basePrices } from '../../helpers/product-prices'

const OFFER = 'f0000000000000000000000f'
const PRODUCT = 'd0000000000000000000000d'
const OTHER_PRODUCT = 'd1111111111111111111111d'
const ITEM = 'e0000000000000000000000e'
const product = (over: Record<string, unknown> = {}) => ({ _id: PRODUCT, companyId: IDS.companyA, sku: 'SKU-1', nome: 'Pneu', unidade: 'un', precos: basePrices(100), ativo: true, imagem: null, ...over })
const offer = (over: Record<string, unknown> = {}) => ({
  _id: OFFER,
  companyId: IDS.companyA,
  codigo: 'OF-0001',
  nome: 'Promo outubro',
  descricao: 'Linha premium',
  ativa: true,
  vigencia: { inicio: new Date('2026-10-01T03:00:00Z'), fim: new Date('2026-10-31T02:59:59Z') },
  filiais: 'todas',
  itens: [{ _id: ITEM, productId: PRODUCT, desconto: { tipo: 'percentual', valor: 10 } }],
  ...over,
})
const body = (over: Record<string, unknown> = {}) => ({
  nome: 'Promo outubro',
  descricao: '',
  ativa: true,
  vigencia: { inicio: '2026-10-01', fim: '2026-10-31', indeterminada: false },
  filiais: 'todas',
  itens: [{ productId: PRODUCT, linhas: L({ tipo: 'percentual', valor: 10 }) }],
  ...over,
})
/** Linha "Todas as UFs" só com o desconto do à vista (o caso simples, #267). */
const L = (desconto: { tipo: string; valor: number }) => [{ uf: '*', desconto, condicoes: {} }]
const params = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: 'acme', ...extra }) })
const json = (method: string, data: unknown) => new NextRequest('http://x', { method, body: JSON.stringify(data) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saved = []
  mocks.offerFind.mockReturnValue([offer()])
  mocks.offerFindOne.mockReturnValue(offer())
  mocks.productFind.mockReturnValue([product()])
  mocks.productFindOne.mockReturnValue(product())
  mocks.campaigns.mockReturnValue([])
  mocks.campaignFindOne.mockReturnValue(null)
  mocks.branches.mockReturnValue([{ _id: IDS.branch1, nome: 'Curitiba' }])
  mocks.offerSave.mockResolvedValue(undefined)
  mocks.offerUpdate.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => ({ ...offer(), ...update.$set }))
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('preço final e situação', () => {
  it('percentual, valor abatido e preço promocional fixo; nunca negativo', () => {
    expect(finalPrice(100, { tipo: 'percentual', valor: 15 })).toBe(85)
    expect(finalPrice(100, { tipo: 'valor', valor: 12.5 })).toBe(87.5)
    expect(finalPrice(100, { tipo: 'preco_fixo', valor: 79.9 })).toBe(79.9)
    expect(finalPrice(10, { tipo: 'valor', valor: 30 })).toBe(0)
  })

  it('desconto zero (0% ou R$ 0) é válido; negativo, acima de 100% ou maior que o preço não', () => {
    expect(discountError(100, { tipo: 'percentual', valor: 0 })).toBeNull()
    expect(discountError(100, { tipo: 'valor', valor: 0 })).toBeNull()
    expect(finalPrice(100, { tipo: 'percentual', valor: 0 })).toBe(100)
    expect(discountSchema.safeParse({ tipo: 'percentual', valor: 0 }).success).toBe(true)
    expect(discountSchema.safeParse({ tipo: 'valor', valor: 0 }).success).toBe(true)
    expect(discountError(100, { tipo: 'percentual', valor: -1 })).toBe('O desconto em % deve estar entre 0 e 100')
    expect(discountError(100, { tipo: 'percentual', valor: 101 })).toBe('O desconto em % deve estar entre 0 e 100')
    expect(discountError(100, { tipo: 'valor', valor: -1 })).toBe('O desconto em R$ não pode ser negativo')
    expect(discountError(100, { tipo: 'valor', valor: 150 })).toBe('O desconto é maior que o preço do produto')
    expect(discountSchema.safeParse({ tipo: 'percentual', valor: 101 }).success).toBe(false)
    expect(discountSchema.safeParse({ tipo: 'valor', valor: -1 }).success).toBe(false)
  })

  it('situação vem do interruptor e da vigência', () => {
    const vigencia = { inicio: '2026-10-01T00:00:00Z', fim: '2026-10-31T23:59:59Z' }
    expect(offerSituation({ ativa: true, vigencia }, new Date('2026-10-10'))).toBe('vigente')
    expect(offerSituation({ ativa: true, vigencia }, new Date('2026-09-10'))).toBe('agendada')
    expect(offerSituation({ ativa: true, vigencia }, new Date('2026-11-10'))).toBe('encerrada')
    expect(offerSituation({ ativa: false, vigencia }, new Date('2026-10-10'))).toBe('inativa')
    expect(offerSituation({ ativa: true, vigencia: { inicio: vigencia.inicio, fim: null } }, new Date('2030-01-01'))).toBe('vigente')
  })
})

describe('GET /api/{slug}/offers', () => {
  it('traduz situação, produto e vigência (interseção) e devolve produtos com preço final', async () => {
    const res = await listRoute(new NextRequest(`http://x/api/acme/offers?situacao=vigente,inativa&produto=${PRODUCT}&de=2026-10-10&ate=2026-10-20`), params())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    const and = mocks.offerFind.mock.calls[0]![0].$and
    expect(JSON.stringify(and)).toContain('"ativa":false')
    expect(and).toEqual(
      expect.arrayContaining([{ $or: [{ 'vigencia.fim': null }, { 'vigencia.fim': { $gte: new Date('2026-10-10') } }] }, { 'vigencia.inicio': { $lte: new Date('2026-10-20') } }]),
    )
    expect(String(and.find((item: Record<string, unknown>) => 'itens.productId' in item)['itens.productId'])).toBe(PRODUCT)
    expect(data.items[0].itens[0]).toMatchObject({ sku: 'SKU-1', precoCheio: 100, preco: 90, linhas: L({ tipo: 'percentual', valor: 10 }) })
  })

  it('busca local sem acento também pelo SKU e nome do produto', async () => {
    mocks.offerFind.mockReturnValue([offer(), offer({ _id: 'f2', nome: 'Outra', descricao: '', codigo: 'OF-0002', itens: [] })])
    const res = await listRoute(new NextRequest('http://x/api/acme/offers?busca=sku-1'), params())
    const { data } = await res.json()
    expect(data.items.map((o: { nome: string }) => o.nome)).toEqual(['Promo outubro'])
  })

  it('escopo filial: vê ofertas "todas" ou das suas filiais', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    await listRoute(new NextRequest('http://x/api/acme/offers'), params())
    const base = mocks.offerFind.mock.calls[0]![0].$and[0]
    expect(base.companyId).toBe(IDS.companyA)
    expect(base.$or[0]).toEqual({ filiais: 'todas' })
    expect(base.$or[1].filiais.$in.map(String)).toEqual([IDS.branch1])
  })

  it('slug inexistente → 404; sem offers.view → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await listRoute(new NextRequest('http://x/api/nada/offers'), params())).status).toBe(404)
    const semOfertas = companyCtx(['vendedor'])
    semOfertas.can = () => false
    mocks.requireCompany.mockResolvedValueOnce(semOfertas)
    expect((await listRoute(new NextRequest('http://x/api/acme/offers'), params())).status).toBe(403)
  })
})

describe('POST/PUT /api/{slug}/offers', () => {
  it('cria com código OF-0001, vigência em dias de Brasília, auditoria e tempo real', async () => {
    mocks.offerFindOne.mockReturnValueOnce(null).mockReturnValue(offer({ _id: NEW_OFFER }))
    mocks.offerFind.mockReturnValue([])
    const res = await createRoute(json('POST', body()), params())
    expect(res.status).toBe(201)
    expect(mocks.saved[0]).toMatchObject({ codigo: 'OF-0001', ativa: true })
    expect((mocks.saved[0]!.vigencia as { inicio: Date }).inicio.toISOString()).toBe('2026-10-01T03:00:00.000Z')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Oferta', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'offers-updated', { offerId: NEW_OFFER }, 'todas')
  })

  it('vigência indeterminada grava fim nulo; a sobreposição considera "sem término" dos dois lados', async () => {
    mocks.offerFindOne.mockReturnValueOnce(null).mockReturnValue(offer({ _id: NEW_OFFER, vigencia: { inicio: new Date('2026-10-01T03:00:00Z'), fim: null } }))
    mocks.offerFind.mockReturnValue([])
    const res = await createRoute(json('POST', body({ vigencia: { inicio: '2026-10-01', fim: '', indeterminada: true } })), params())
    expect(res.status).toBe(201)
    expect((mocks.saved[0]!.vigencia as { fim: Date | null }).fim).toBeNull()
    const overlap = mocks.offerFind.mock.calls.map((call) => call[0]).find((filter) => 'itens.productId' in filter)
    expect(overlap['vigencia.inicio']).toBeUndefined()
    expect(overlap.$and[0]).toEqual({ $or: [{ 'vigencia.fim': null }, { 'vigencia.fim': { $gte: new Date('2026-10-01T03:00:00.000Z') } }] })
    const { data } = await res.json()
    expect(data.vigencia.fim).toBeNull()
    expect(data.vigenciaDias).toMatchObject({ fim: '', indeterminada: true })
  })

  it('período definido exige o fim (400 com mensagem pt-BR)', async () => {
    const res = await createRoute(json('POST', body({ vigencia: { inicio: '2026-10-01', fim: '', indeterminada: false } })), params())
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('marque vigência indeterminada')
  })

  it('o mesmo produto em outra oferta ativa no mesmo período e filial → 409 OFFER_OVERLAP', async () => {
    mocks.offerFind.mockReturnValue([{ _id: 'f9', codigo: 'OF-0009', nome: 'Outra promo', itens: [{ productId: PRODUCT }] }])
    const res = await createRoute(json('POST', body()), params())
    expect(res.status).toBe(409)
    const payload = await res.json()
    expect(payload.code).toBe('OFFER_OVERLAP')
    expect(payload.error).toContain('SKU-1')
    expect(mocks.offerSave).not.toHaveBeenCalled()
  })

  it('desconto maior que o preço → 422; produto inativo não entra → 422', async () => {
    mocks.offerFind.mockReturnValue([])
    const caro = await createRoute(json('POST', body({ itens: [{ productId: PRODUCT, linhas: L({ tipo: 'valor', valor: 150 }) }] })), params())
    expect(caro.status).toBe(422)
    expect((await caro.json()).code).toBe('INVALID_DISCOUNT')
    mocks.productFind.mockReturnValue([product({ ativo: false })])
    const inativo = await createRoute(json('POST', body()), params())
    expect((await inativo.json()).code).toBe('PRODUCT_INACTIVE')
  })

  it('desconto em R$ e preço promocional valem contra o MENOR preço das UFs das filiais da oferta (ADR 0004)', async () => {
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([product({ precos: [...basePrices(100), { uf: 'SC', vigenteDesde: new Date(0), valores: { a_vista: 80 }, importacaoId: null }] })])
    mocks.branches.mockReturnValue([
      { _id: IDS.branch1, nome: 'Curitiba', uf: 'PR', ativa: true },
      { _id: IDS.branch2, nome: 'Joinville', uf: 'SC', ativa: true },
    ])
    // Todas as filiais: PR (100, de Todas as UFs) e SC (80) → o menor é o de SC.
    const todas = await createRoute(json('POST', body({ itens: [{ productId: PRODUCT, linhas: L({ tipo: 'valor', valor: 90 }) }] })), params())
    expect(todas.status).toBe(422)
    expect((await todas.json()).error.replace(/\u00a0/g, ' ')).toBe('SKU-1: O desconto é maior que o preço do produto em SC (R$ 80,00, o menor das UFs da oferta na vigência)')
    const promo = await createRoute(json('POST', body({ itens: [{ productId: PRODUCT, linhas: L({ tipo: 'preco_fixo', valor: 85 }) }] })), params())
    expect((await promo.json()).code).toBe('INVALID_DISCOUNT')
    // Só a filial do PR: vale o preço do PR (100).
    mocks.branches.mockReturnValue([{ _id: IDS.branch1, nome: 'Curitiba', uf: 'PR', ativa: true }])
    const pr = await createRoute(json('POST', body({ filiais: [IDS.branch1], itens: [{ productId: PRODUCT, linhas: L({ tipo: 'valor', valor: 90 }) }] })), params())
    expect(pr.status).toBe(201)
    expect((await pr.json()).data.ufs).toEqual(['PR'])
  })

  it('escopo de filial: não grava oferta para todas as filiais (403)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const ctx = await mocks.requireCompany()
    ctx.can = () => true
    mocks.requireCompany.mockResolvedValue(ctx)
    const res = await createRoute(json('POST', body()), params())
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('OFFER_OUT_OF_SCOPE')
  })

  it('oferta divulgada por campanha em andamento não muda (409 OFFER_LOCKED)', async () => {
    mocks.campaignFindOne.mockReturnValue({ codigo: 'CMP-0003' })
    const res = await updateRoute(json('PUT', body()), params({ id: OFFER }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('CMP-0003')
    expect(mocks.offerUpdate).not.toHaveBeenCalled()
  })

  it('editar mantém o id do item que continua (cotações referenciam o item)', async () => {
    mocks.offerFind.mockReturnValue([])
    mocks.productFind.mockReturnValue([product(), product({ _id: OTHER_PRODUCT, sku: 'SKU-2' })])
    const res = await updateRoute(json('PUT', body({ itens: [{ productId: PRODUCT, linhas: L({ tipo: 'percentual', valor: 5 }) }, { productId: OTHER_PRODUCT, linhas: L({ tipo: 'preco_fixo', valor: 80 }) }] })), params({ id: OFFER }))
    expect(res.status).toBe(200)
    const itens = mocks.offerUpdate.mock.calls[0]![1].$set.itens
    expect(String(itens[0]._id)).toBe(ITEM)
    expect(String(itens[1]._id)).not.toBe(ITEM)
  })
})

describe('ativar/desativar e excluir', () => {
  it('desativar é permitido mesmo com campanha em andamento', async () => {
    mocks.campaignFindOne.mockReturnValue({ codigo: 'CMP-0003' })
    const res = await activeRoute(json('PATCH', { ativa: false }), params({ id: OFFER }))
    expect(res.status).toBe(200)
    expect(mocks.offerUpdate.mock.calls[0]![1].$set).toEqual({ ativa: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { ativa: true }, depois: { ativa: false } }))
  })

  it('oferta com campanha vinculada não pode ser excluída (409)', async () => {
    mocks.campaigns.mockReturnValue([{ _id: 'cp1', codigo: 'CMP-0001', nome: 'Outubro', status: 'rascunho', offerId: OFFER }])
    const res = await deleteRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: OFFER }))
    expect(res.status).toBe(409)
    expect(mocks.offerDelete).not.toHaveBeenCalled()
  })

  it('sem campanha, exclui e audita; exige offers.edit', async () => {
    const res = await deleteRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: OFFER }))
    expect(res.status).toBe(200)
    expect(mocks.offerDelete).toHaveBeenCalledWith({ _id: OFFER, companyId: IDS.companyA })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', entidade: 'Oferta' }))
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await deleteRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: OFFER }))).status).toBe(403)
  })
})

describe('ofertas pela tela do produto', () => {
  it('muda só o desconto deste produto; os outros itens ficam como estão', async () => {
    const other = { _id: 'e1', productId: OTHER_PRODUCT, desconto: { tipo: 'valor', valor: 3 } }
    mocks.offerFindOne.mockReturnValue(offer({ itens: [offer().itens[0], other] }))
    const res = await discountRoute(json('PUT', { linhas: L({ tipo: 'preco_fixo', valor: 70 }) }), params({ id: PRODUCT, offerId: OFFER }))
    expect(res.status).toBe(200)
    const itens = mocks.offerUpdateOne.mock.calls[0]![1].$set.itens
    expect(itens[0]).toMatchObject({ _id: ITEM, desconto: { tipo: 'preco_fixo', valor: 70 } })
    expect(itens[1]).toEqual(other)
  })

  it('tira o produto da oferta (os demais continuam); travada → 409', async () => {
    const other = { _id: 'e1', productId: OTHER_PRODUCT, desconto: { tipo: 'valor', valor: 3 } }
    mocks.offerFindOne.mockReturnValue(offer({ itens: [offer().itens[0], other] }))
    expect((await removeItemRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: PRODUCT, offerId: OFFER }))).status).toBe(200)
    expect(mocks.offerUpdateOne.mock.calls[0]![1].$set.itens).toEqual([other])
    mocks.campaignFindOne.mockReturnValue({ codigo: 'CMP-0004' })
    expect((await removeItemRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: PRODUCT, offerId: OFFER }))).status).toBe(409)
  })

  it('"Nova oferta" no produto cria a oferta já com ele e o desconto', async () => {
    mocks.offerFindOne.mockReturnValueOnce(null).mockReturnValue(offer({ _id: NEW_OFFER }))
    mocks.offerFind.mockReturnValue([])
    const { itens: _itens, ...header } = body()
    const res = await createForProductRoute(json('POST', { ...header, linhas: L({ tipo: 'valor', valor: 20 }) }), params({ id: PRODUCT }))
    expect(res.status).toBe(201)
    expect((mocks.saved[0]!.itens as Array<{ productId: unknown; desconto: unknown }>).map((item) => [String(item.productId), item.desconto])).toEqual([[PRODUCT, { tipo: 'valor', valor: 20 }]])
  })

  it('produto de outra empresa (ou inexistente) → 404', async () => {
    mocks.productFindOne.mockReturnValue(null)
    expect((await discountRoute(json('PUT', { linhas: L({ tipo: 'percentual', valor: 5 }) }), params({ id: PRODUCT, offerId: OFFER }))).status).toBe(404)
  })
})

describe('ofertas cotáveis', () => {
  it('só ativas, vigentes agora e da filial do cliente (ou todas)', () => {
    const now = new Date('2026-10-15T12:00:00Z')
    const filter = quotableFilter(IDS.companyA, IDS.branch1, now) as Record<string, unknown>
    expect(filter).toMatchObject({ companyId: IDS.companyA, ativa: true, 'vigencia.inicio': { $lte: now } })
    expect(filter.$and).toEqual([{ $or: [{ 'vigencia.fim': null }, { 'vigencia.fim': { $gte: now } }] }])
    expect(JSON.stringify(filter.$or)).toContain(IDS.branch1)
    expect(JSON.stringify(filter.$or)).toContain('todas')
  })
})

describe('GET /api/{slug}/offers/quotable (filial da venda, ADR 0004 fase 7b)', () => {
  it('padrão = filial do cliente; cada item vem com o preço da UF dela; item sem preço na UF sai', async () => {
    mocks.branchFindOne.mockReturnValue({ nome: 'Cascavel', uf: 'PR', ativa: true })
    mocks.productFind.mockReturnValue([
      product({ precos: [...basePrices(100), { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 120 }, importacaoId: null }] }),
      product({ _id: OTHER_PRODUCT, sku: 'SKU-2', precos: [...basePrices(50), { uf: 'PR', vigenteDesde: new Date(0), valores: { '2x': 30 }, importacaoId: null }] }),
    ])
    mocks.offerFind.mockReturnValue([offer({ vigencia: { inicio: new Date('2020-01-01'), fim: null }, itens: [{ _id: ITEM, productId: PRODUCT, desconto: { tipo: 'percentual', valor: 10 } }, { _id: 'e1111111111111111111111e', productId: OTHER_PRODUCT, desconto: { tipo: 'percentual', valor: 10 } }] })])
    const res = await quotableRoute(new NextRequest('http://x/api/acme/offers/quotable?clientId=c0000000000000000000000c'), params())
    const { data } = await res.json()
    expect(data.filialVenda).toEqual({ id: '111111111111111111111111', nome: 'Cascavel', uf: 'PR' })
    expect(data.ofertas[0].itens).toHaveLength(1)
    expect(data.ofertas[0].itens[0]).toMatchObject({ sku: 'SKU-1', precoCheio: 120, preco: 108 })
  })
})
