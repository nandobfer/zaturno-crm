import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  products: vi.fn(),
  offers: vi.fn(),
  bulkWrite: vi.fn(),
  updateMany: vi.fn(),
  importCreate: vi.fn(),
  importFind: vi.fn(),
  importFindOne: vi.fn(),
  importUpdate: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (result: () => unknown) => ({ select: () => ({ lean: async () => result() }), sort: () => ({ limit: () => ({ lean: async () => result() }) }), lean: async () => result() })

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(mocks.products), bulkWrite: mocks.bulkWrite, updateMany: mocks.updateMany } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(mocks.offers) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => [{ _id: 'b-pr', uf: 'PR' }]) } }))
vi.mock('@/lib/db/models/ProductImport', () => ({ ProductImport: { create: mocks.importCreate, find: () => chain(mocks.importFind), findOne: () => chain(mocks.importFindOne), updateOne: mocks.importUpdate } }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/features/products/services/payment-condition-service', () => ({
  listPaymentConditions: async () => [
    { chave: 'a_vista', rotulo: 'À vista / 28dd', parcelas: 1, valorInformado: 'total', arquivado: false },
    { chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', arquivado: false },
  ],
}))

import { GET as historyRoute, POST as importRoute } from '@/app/api/[slug]/products/price-imports/route'
import { POST as validateRoute } from '@/app/api/[slug]/products/price-imports/validate/route'
import { DELETE as cancelRoute } from '@/app/api/[slug]/products/price-imports/[id]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const P1 = 'd0000000000000000000000d'
const IMPORT_ID = 'e0000000000000000000000e'
const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
const FUTURO = '2099-11-01'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const post = (body: unknown) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) })
const colunas = { cai: 'CAI', descricao: 'DESCRIÇÃO', preco_sell_in: 'PREÇO SELL IN', a_vista_28dd: 'À vista / 28dd', '6x': '6X' }
const aba = (nome: string, avista: number) => ({ nome, colunas, linhas: [{ linha: 5, celulas: { cai: 132621, descricao: 'AGILIS 3', preco_sell_in: 1280, a_vista_28dd: avista, '6x': 279 } }] })
const BODY = { arquivoNome: 'Tab oficial.xlsx', vigenteDesde: FUTURO, abas: [{ nome: 'BASE DIN.', colunas: {}, linhas: [] }, aba('PR - TAB', 1595), aba('SC - TAB', 1455)] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.products.mockReturnValue([{ _id: P1, sku: '132621', precos: [{ uf: '*', vigenteDesde: day('2026-01-01'), valores: { a_vista: 1500 }, importacaoId: null }] }])
  mocks.offers.mockReturnValue([{ codigo: 'OF-0001', nome: 'Promo', filiais: ['b-pr'], itens: [{ productId: P1, desconto: { tipo: 'valor', valor: 1600 } }] }])
  mocks.updateMany.mockResolvedValue({ modifiedCount: 3 })
})

describe('POST /api/{slug}/products/price-imports/validate', () => {
  it('prévia por aba: UF do nome, custo ignorado, alerta da oferta da filial da UF; agendada para data futura', async () => {
    const res = await validateRoute(post(BODY), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.agendada).toBe(true)
    expect(data.abas.map((item: { uf: string | null }) => item.uf)).toEqual([null, 'PR', 'SC'])
    expect(data.abas[1].colunasIgnoradas).toEqual(['PREÇO SELL IN'])
    expect(data.abas[1].linhas[0]).toMatchObject({ status: 'nova', valores: { a_vista: 1595, '6x': 279 }, avisos: [expect.stringContaining('OF-0001')] })
    // A oferta é de uma filial do PR: em SC não há alerta.
    expect(data.abas[2].linhas[0].avisos).toEqual([])
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
  })

  it('data passada → 422; sem products.prices.import → 403; slug sem acesso → 404', async () => {
    const past = await validateRoute(post({ ...BODY, vigenteDesde: '2020-01-01' }), params)
    expect(past.status).toBe(422)
    expect((await past.json()).code).toBe('PRICE_DATE_IN_PAST')
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    expect((await validateRoute(post(BODY), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await validateRoute(post(BODY), params)).status).toBe(404)
  })
})

describe('POST /api/{slug}/products/price-imports', () => {
  it('grava só as UFs marcadas, com o id da importação, histórico, auditoria e evento; não muda a origem do cadastro', async () => {
    const res = await importRoute(post({ ...BODY, ufs: ['PR'] }), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data).toMatchObject({ ufs: ['PR'], gravadas: 1, agendada: true })
    const op = mocks.bulkWrite.mock.calls[0]![0][0].updateOne
    expect(String(op.filter.companyId)).toBe(IDS.companyA)
    expect(op.update.$set.origem).toBeUndefined()
    expect(op.update.$set.precos).toEqual([
      expect.objectContaining({ uf: '*' }),
      expect.objectContaining({ uf: 'PR', vigenteDesde: day(FUTURO), valores: { a_vista: 1595, '6x': 279 }, importacaoId: expect.anything() }),
    ])
    expect(mocks.importCreate).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, tipo: 'precos', ufs: ['PR'], totais: { novas: 1, atualizadas: 0, semAlteracao: 0, erros: 0 } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ImportacaoPrecos', acao: 'IMPORTAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'products-updated', { origem: 'planilha' })
  })

  it('nada novo nas UFs marcadas → 422 sem gravar', async () => {
    const res = await importRoute(post({ ...BODY, ufs: ['MG'] }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('NOTHING_TO_IMPORT')
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
  })
})

describe('histórico e cancelamento', () => {
  const doc = (over: Record<string, unknown> = {}) => ({ _id: IMPORT_ID, companyId: IDS.companyA, tipo: 'precos', arquivoNome: 'Tab.xlsx', vigenteDesde: day(FUTURO), ufs: ['PR'], totais: { novas: 1, atualizadas: 0, semAlteracao: 0, erros: 0 }, usuario: { authId: 'u', nome: 'Ana' }, canceladaEm: null, createdAt: new Date('2026-10-15T12:00:00Z'), ...over })

  it('lista com a situação calculada (agendada, aplicada, cancelada)', async () => {
    mocks.importFind.mockReturnValue([doc(), doc({ vigenteDesde: day('2026-01-01') }), doc({ canceladaEm: new Date() })])
    const { data } = await (await historyRoute(new NextRequest('http://x'), params)).json()
    expect(data.map((item: { situacao: string }) => item.situacao)).toEqual(['agendada', 'aplicada', 'cancelada'])
    expect(data[0]).toMatchObject({ vigenteDesde: FUTURO, usuario: 'Ana' })
  })

  it('cancela a agendada tirando os preços dela; a que já vale ou já cancelada → 422; outra empresa → 404', async () => {
    const del = () => cancelRoute(new NextRequest('http://x', { method: 'DELETE' }), { params: Promise.resolve({ slug: 'acme', id: IMPORT_ID }) })
    mocks.importFindOne.mockReturnValueOnce(doc())
    const res = await del()
    expect(res.status).toBe(200)
    expect((await res.json()).data.situacao).toBe('cancelada')
    expect(mocks.updateMany.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA })
    expect(mocks.updateMany.mock.calls[0]![1].$pull.precos.importacaoId).toBe(IMPORT_ID)

    mocks.importFindOne.mockReturnValueOnce(doc({ vigenteDesde: day('2026-01-01') }))
    expect((await (await del()).json()).code).toBe('PRICE_ALREADY_EFFECTIVE')
    mocks.importFindOne.mockReturnValueOnce(doc({ canceladaEm: new Date() }))
    expect((await (await del()).json()).code).toBe('IMPORT_ALREADY_CANCELLED')
    mocks.importFindOne.mockReturnValueOnce(null)
    expect((await del()).status).toBe(404)
    expect(mocks.updateMany).toHaveBeenCalledTimes(1)
  })
})
