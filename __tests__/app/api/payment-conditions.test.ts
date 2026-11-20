import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  find: vi.fn(),
  findOne: vi.fn(),
  exists: vi.fn(),
  count: vi.fn(),
  updateOne: vi.fn(),
  bulkWrite: vi.fn(),
  save: vi.fn(),
  saved: null as Record<string, unknown> | null,
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/PaymentCondition', () => {
  function PaymentCondition(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'c0000000000000000000000c', arquivadoEm: null })
    mocks.saved = this
  }
  PaymentCondition.prototype.set = vi.fn()
  PaymentCondition.prototype.save = function () {
    return mocks.save(this)
  }
  PaymentCondition.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(PaymentCondition, {
    find: (...args: unknown[]) => chain(mocks.find(...args)),
    findOne: (...args: unknown[]) => chain(mocks.findOne(...args)),
    exists: mocks.exists,
    countDocuments: mocks.count,
    updateOne: mocks.updateOne,
    bulkWrite: mocks.bulkWrite,
  })
  return { PaymentCondition }
})

import { GET as listRoute, POST as createRoute } from '@/app/api/[slug]/settings/payment-conditions/route'
import { PATCH as patchRoute } from '@/app/api/[slug]/settings/payment-conditions/[id]/route'
import { PUT as reorderRoute } from '@/app/api/[slug]/settings/payment-conditions/reorder/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const BASE_ID = 'b0000000000000000000000b'
const SEIS_ID = 'd0000000000000000000000d'
const condition = (over: Record<string, unknown> = {}) => ({ _id: SEIS_ID, companyId: IDS.companyA, chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', ordem: 2, arquivadoEm: null, ...over })
const BASE = condition({ _id: BASE_ID, chave: 'a_vista', rotulo: 'À vista / 28dd', parcelas: 1, valorInformado: 'total', ordem: 0 })
const params = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: 'acme', ...extra }) })
const json = (method: string, body: unknown) => new NextRequest('http://x/api/acme/settings/payment-conditions', { method, body: JSON.stringify(body) })
/** Contexto com só as permissões informadas (os cargos iniciais não têm settings.products.*). */
const ctxWith = (...keys: string[]) => Object.assign(companyCtx(['vendedor']), { can: (key: string) => keys.includes(key) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saved = null
  mocks.find.mockReturnValue([BASE, condition()])
  mocks.findOne.mockReturnValue(condition())
  mocks.exists.mockResolvedValue(null)
  mocks.count.mockResolvedValue(2)
  mocks.updateOne.mockResolvedValue({})
  mocks.save.mockResolvedValue(undefined)
  mocks.requireCompany.mockResolvedValue(ctxWith('settings.products.view', 'settings.products.manage'))
})

describe('GET /api/{slug}/settings/payment-conditions', () => {
  it('garante a base (upsert idempotente) e devolve base primeiro, arquivadas por último', async () => {
    mocks.find.mockReturnValue([condition({ _id: 'a1', chave: 'velha', rotulo: 'Velha', arquivadoEm: new Date(), ordem: 1 }), BASE, condition()])
    const res = await listRoute(new NextRequest('http://x/api/acme/settings/payment-conditions'), params())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.map((item: { chave: string }) => item.chave)).toEqual(['a_vista', '6x', 'velha'])
    expect(data[0]).toMatchObject({ base: true, parcelas: 1 })
    expect(mocks.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ chave: 'a_vista' }),
      { $setOnInsert: expect.objectContaining({ rotulo: 'À vista', parcelas: 1, valorInformado: 'total' }) },
      { upsert: true },
    )
  })

  it('quem só vê produtos também lê (colunas de preço); sem nenhuma das duas → 403; slug inexistente → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(ctxWith('products.view'))
    expect((await listRoute(new NextRequest('http://x/api/acme/settings/payment-conditions'), params())).status).toBe(200)
    mocks.requireCompany.mockResolvedValueOnce(ctxWith('clients.view'))
    expect((await listRoute(new NextRequest('http://x/api/acme/settings/payment-conditions'), params())).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await listRoute(new NextRequest('http://x/api/nada/settings/payment-conditions'), params())).status).toBe(404)
  })
})

describe('POST /api/{slug}/settings/payment-conditions', () => {
  it('cria com chave do nome, no fim da ordem, audita e avisa em tempo real', async () => {
    mocks.find.mockReturnValue([BASE])
    mocks.findOne.mockReturnValue({ ordem: 3 })
    const res = await createRoute(json('POST', { rotulo: '3X', parcelas: 3, valorInformado: 'parcela' }), params())
    expect(res.status).toBe(201)
    expect(mocks.saved).toMatchObject({ chave: '3x', rotulo: '3X', parcelas: 3, valorInformado: 'parcela', ordem: 4 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CondicaoPagamento', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, event: 'payment-conditions-updated' }))
  })

  it('com 1 parcela o valor informado é sempre o total', async () => {
    mocks.find.mockReturnValue([BASE])
    await createRoute(json('POST', { rotulo: '28 dias', parcelas: 1, valorInformado: 'parcela' }), params())
    expect(mocks.saved).toMatchObject({ parcelas: 1, valorInformado: 'total' })
  })

  it('nome já usado por uma ativa (sem acento/caixa) → 409; limite → 409; parcelas inválidas → 400', async () => {
    mocks.find.mockReturnValue([BASE, condition()])
    const dup = await createRoute(json('POST', { rotulo: '6x', parcelas: 6 }), params())
    expect(dup.status).toBe(409)
    expect((await dup.json()).code).toBe('PAYMENT_CONDITION_LABEL_TAKEN')
    mocks.count.mockResolvedValue(20)
    expect((await (await createRoute(json('POST', { rotulo: '7X', parcelas: 7 }), params())).json()).code).toBe('PAYMENT_CONDITION_LIMIT')
    mocks.count.mockResolvedValue(2)
    expect((await createRoute(json('POST', { rotulo: '0X', parcelas: 0 }), params())).status).toBe(400)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('sem settings.products.manage → 403', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith('settings.products.view', 'products.edit'))
    expect((await createRoute(json('POST', { rotulo: '3X', parcelas: 3 }), params())).status).toBe(403)
    expect(mocks.save).not.toHaveBeenCalled()
  })
})

describe('PATCH e reordenação', () => {
  it('a base não pode ser arquivada (422), mas pode ser renomeada', async () => {
    mocks.findOne.mockReturnValue(BASE)
    const archive = await patchRoute(json('PATCH', { arquivado: true }), params({ id: BASE_ID }))
    expect(archive.status).toBe(422)
    expect((await archive.json()).code).toBe('BASE_CONDITION_LOCKED')
    mocks.find.mockReturnValue([condition()])
    const rename = await patchRoute(json('PATCH', { rotulo: 'À vista / 28dd' }), params({ id: BASE_ID }))
    expect(rename.status).toBe(200)
  })

  it('arquivar uma parcelada audita e avisa; restaurar com nome já em uso → 409', async () => {
    expect((await patchRoute(json('PATCH', { arquivado: true }), params({ id: SEIS_ID }))).status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: SEIS_ID, companyId: IDS.companyA }), expect.objectContaining({ $set: { arquivadoEm: expect.any(Date) } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: expect.objectContaining({ arquivado: false }) }))
    vi.clearAllMocks()
    mocks.requireCompany.mockResolvedValue(ctxWith('settings.products.manage'))
    mocks.count.mockResolvedValue(2)
    mocks.findOne.mockReturnValue(condition({ arquivadoEm: new Date() }))
    mocks.find.mockReturnValue([condition({ _id: 'outra', rotulo: '6X' })])
    expect((await patchRoute(json('PATCH', { arquivado: false }), params({ id: SEIS_ID }))).status).toBe(409)
  })

  it('condição de outra empresa → 404', async () => {
    mocks.findOne.mockReturnValue(null)
    expect((await patchRoute(json('PATCH', { rotulo: 'X' }), params({ id: SEIS_ID }))).status).toBe(404)
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: SEIS_ID, companyId: IDS.companyA })
  })

  it('reordena só as ativas que não são a base; lista diferente → 409', async () => {
    mocks.find.mockReturnValueOnce([{ _id: SEIS_ID }, { _id: 'e0000000000000000000000e' }])
    const ok = await reorderRoute(json('PUT', { ids: ['e0000000000000000000000e', SEIS_ID] }), params())
    expect(ok.status).toBe(200)
    expect(mocks.bulkWrite).toHaveBeenCalledWith([
      expect.objectContaining({ updateOne: expect.objectContaining({ update: { $set: { ordem: 1 } } }) }),
      expect.objectContaining({ updateOne: expect.objectContaining({ update: { $set: { ordem: 2 } } }) }),
    ])
    mocks.find.mockReturnValueOnce([{ _id: SEIS_ID }])
    expect((await reorderRoute(json('PUT', { ids: [BASE_ID, SEIS_ID] }), params())).status).toBe(409)
  })
})
