import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  findScoped: vi.fn(),
  getProduct: vi.fn(),
  updateOne: vi.fn(),
  conditions: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { updateOne: mocks.updateOne } }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/features/products/services/payment-condition-service', () => ({ listPaymentConditions: async () => mocks.conditions() }))
vi.mock('@/features/products/services/product-service', () => ({ findScopedProduct: mocks.findScoped, getProduct: mocks.getProduct }))

import { DELETE as deleteRoute, PUT as putRoute } from '@/app/api/[slug]/products/[id]/prices/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const PRODUCT = 'd0000000000000000000000d'
const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
const row = (uf: string, desde: string, valores: Record<string, number>) => ({ uf, vigenteDesde: day(desde), valores, importacaoId: null })
const condition = (chave: string, over: Record<string, unknown> = {}) => ({ id: chave, chave, rotulo: chave, parcelas: 1, valorInformado: 'total', base: chave === 'a_vista', arquivado: false, ...over })
const params = { params: Promise.resolve({ slug: 'acme', id: PRODUCT }) }
const put = (body: unknown) => new NextRequest('http://x', { method: 'PUT', body: JSON.stringify(body) })
const del = (query: string) => new NextRequest(`http://x/api/acme/products/${PRODUCT}/prices?${query}`, { method: 'DELETE' })
const savedPrecos = () => (mocks.updateOne.mock.calls[0]![1] as { $set: { precos: Array<{ uf: string; vigenteDesde: Date; valores: Record<string, number> }> } }).$set.precos

const HOJE = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const FUTURO = '2099-11-01'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.findScoped.mockResolvedValue({ _id: PRODUCT, companyId: IDS.companyA, precos: [row('*', '2026-01-01', { a_vista: 100 }), row('PR', '2026-01-01', { a_vista: 1595, '6x': 279 })] })
  mocks.getProduct.mockResolvedValue({ id: PRODUCT })
  mocks.conditions.mockReturnValue([condition('a_vista'), condition('6x', { parcelas: 6, valorInformado: 'parcela' }), condition('velha', { arquivado: true })])
})

describe('PUT /api/{slug}/products/{id}/prices', () => {
  it('agenda o preço de uma UF; o vigente fica no histórico; vazio numa parcelada = sem preço', async () => {
    const res = await putRoute(put({ uf: 'pr', vigenteDesde: FUTURO, valores: { a_vista: 1700, '6x': null } }), params)
    expect(res.status).toBe(200)
    const precos = savedPrecos()
    expect(precos.filter((item) => item.uf === 'PR')).toHaveLength(2)
    expect(precos.at(-1)).toMatchObject({ uf: 'PR', vigenteDesde: day(FUTURO), valores: { a_vista: 1700 } })
    expect(mocks.updateOne.mock.calls[0]![0]).toEqual({ _id: PRODUCT, companyId: IDS.companyA })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Produto', acao: 'ATUALIZAR', antes: { precos: null }, depois: { precos: { uf: 'PR', desde: FUTURO, valores: { a_vista: 1700 } } } }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'products-updated', { productId: PRODUCT })
  })

  it('produto ativo: R$ 0,00 numa parcela → 422 com a condição; nada é gravado (#54)', async () => {
    const res = await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { a_vista: 1700, '6x': 0 } }), params)
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.code).toBe('PRICE_NOT_POSITIVE')
    expect(body.error ?? body.message).toBe('Informe um preço maior que R$ 0,00 ou deixe vazio')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('produto ativo: à vista R$ 0,00 = grátis e é gravado (ZC-35)', async () => {
    const res = await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { a_vista: 0 } }), params)
    expect(res.status).toBe(200)
    expect(savedPrecos().at(-1)).toMatchObject({ uf: 'PR', valores: { a_vista: 0 } })
  })

  it('produto inativo: à vista 0 é aceito e 0 nas demais vira sem preço', async () => {
    mocks.findScoped.mockResolvedValue({ _id: PRODUCT, ativo: false, precos: [row('*', '2026-01-01', { a_vista: 100 })] })
    const res = await putRoute(put({ uf: 'SC', vigenteDesde: FUTURO, valores: { a_vista: 0, '6x': 0 } }), params)
    expect(res.status).toBe(200)
    expect(savedPrecos().at(-1)).toMatchObject({ uf: 'SC', valores: { a_vista: 0 } })
    expect(savedPrecos().at(-1)!.valores).not.toHaveProperty('6x')
  })

  it('mesma UF e mesmo dia substitui a linha (não duplica)', async () => {
    mocks.findScoped.mockResolvedValue({ _id: PRODUCT, precos: [row('*', '2026-01-01', { a_vista: 100 }), row('SC', FUTURO, { a_vista: 1400 })] })
    await putRoute(put({ uf: 'SC', vigenteDesde: FUTURO, valores: { a_vista: 1455 } }), params)
    expect(savedPrecos().filter((item) => item.uf === 'SC')).toEqual([expect.objectContaining({ valores: { a_vista: 1455 } })])
  })

  it('hoje vale na hora; data passada → 422 (cotações já usaram o preço antigo)', async () => {
    expect((await putRoute(put({ uf: '*', vigenteDesde: HOJE, valores: { a_vista: 120 } }), params)).status).toBe(200)
    const past = await putRoute(put({ uf: '*', vigenteDesde: '2020-01-01', valores: { a_vista: 120 } }), params)
    expect(past.status).toBe(422)
    expect((await past.json()).code).toBe('PRICE_DATE_IN_PAST')
  })

  it('condição arquivada ou inexistente → 422; sem o preço à vista ou UF inválida → 400', async () => {
    const unknown = await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { a_vista: 1, velha: 2 } }), params)
    expect(unknown.status).toBe(422)
    expect((await unknown.json()).code).toBe('UNKNOWN_PAYMENT_CONDITION')
    expect((await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { '6x': 2 } }), params)).status).toBe(400)
    expect((await putRoute(put({ uf: 'XX', vigenteDesde: FUTURO, valores: { a_vista: 1 } }), params)).status).toBe(400)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('sem products.edit → 403; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { a_vista: 1 } }), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await putRoute(put({ uf: 'PR', vigenteDesde: FUTURO, valores: { a_vista: 1 } }), params)).status).toBe(404)
  })
})

describe('DELETE /api/{slug}/products/{id}/prices', () => {
  it('cancela só preço agendado; o vigente não se apaga (422)', async () => {
    mocks.findScoped.mockResolvedValue({ _id: PRODUCT, precos: [row('*', '2026-01-01', { a_vista: 100 }), row('*', FUTURO, { a_vista: 130 })] })
    expect((await deleteRoute(del(`uf=*&vigenteDesde=${FUTURO}`), params)).status).toBe(200)
    expect(savedPrecos()).toEqual([expect.objectContaining({ valores: { a_vista: 100 } })])
    const effective = await deleteRoute(del('uf=*&vigenteDesde=2026-01-01'), params)
    expect(effective.status).toBe(422)
    expect((await effective.json()).code).toBe('PRICE_ALREADY_EFFECTIVE')
  })

  it('tira a UF inteira (passa a valer Todas as UFs); Todas as UFs não sai (422)', async () => {
    expect((await deleteRoute(del('uf=PR'), params)).status).toBe(200)
    expect(savedPrecos().map((item) => item.uf)).toEqual(['*'])
    expect((await deleteRoute(del('uf=*'), params)).status).toBe(422)
    expect((await deleteRoute(del('uf=SP'), params)).status).toBe(404)
  })
})
