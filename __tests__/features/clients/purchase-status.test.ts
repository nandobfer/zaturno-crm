import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  company: { findById: vi.fn(), updateOne: vi.fn() },
  branch: { find: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() },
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
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: (...a: unknown[]) => chain(mocks.company.findById(...a)), updateOne: mocks.company.updateOne } }))
vi.mock('@/lib/db/models/Branch', () => ({
  Branch: { find: (...a: unknown[]) => chain(mocks.branch.find(...a)), findOne: (...a: unknown[]) => chain(mocks.branch.findOne(...a)), updateOne: mocks.branch.updateOne },
}))

import { purchaseStatus, purchaseStatusCondition, DEFAULT_PURCHASE_WINDOW } from '@/features/clients/constants'
import { clientPurchaseStatus, getPurchaseRules, purchaseStatusFilter } from '@/features/clients/services/purchase-status-service'
import { GET as getRoute, PUT as putRoute } from '@/app/api/[slug]/settings/purchase-status/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = new Date('2026-10-09T12:00:00.000Z')
const ago = (months: number, days = 0) => {
  const date = new Date(NOW)
  date.setMonth(date.getMonth() - months)
  date.setDate(date.getDate() - days)
  return date
}
const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })
const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/purchase-status', { method: 'PUT', body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.findById.mockReturnValue({ _id: IDS.companyA, situacaoCompra: null })
  mocks.branch.find.mockReturnValue([])
  mocks.branch.findOne.mockReturnValue(null)
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('situação de compra: as quatro faixas', () => {
  it('padrão 6/12: ativo até 6 meses (inclusive), em risco até 12 (inclusive), inativo depois, sem compra sem data', () => {
    const at = (date: Date | null) => purchaseStatus(date, DEFAULT_PURCHASE_WINDOW, NOW)
    expect(at(ago(1))).toBe('ativo')
    expect(at(ago(6))).toBe('ativo')
    expect(at(ago(6, 1))).toBe('em_risco')
    expect(at(ago(12))).toBe('em_risco')
    expect(at(ago(12, 1))).toBe('inativo')
    expect(at(null)).toBe('sem_compra')
  })

  it('sem a faixa Em risco (prazos iguais): um corte só, ninguém fica em risco', () => {
    const corte = { ativoMeses: 6, inativoMeses: 6 }
    expect(purchaseStatus(ago(6), corte, NOW)).toBe('ativo')
    expect(purchaseStatus(ago(6, 1), corte, NOW)).toBe('inativo')
    const emRisco = purchaseStatusCondition('em_risco', corte, NOW) as { $gte: Date; $lt: Date }
    expect(emRisco.$gte.getTime()).toBe(emRisco.$lt.getTime())
  })
})

describe('regra da filial por cima da regra da empresa', () => {
  const rules = { empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map([[IDS.branch1 as string, { nome: 'Cascavel', regra: { ativoMeses: 3, inativoMeses: 6 } }]]) }

  it('cliente da filial com regra própria segue a dela; das outras filiais e sem filial, a da empresa', () => {
    expect(clientPurchaseStatus(rules, IDS.branch1, ago(4), NOW)).toEqual({ status: 'em_risco', ativoMeses: 3, inativoMeses: 6, filial: 'Cascavel' })
    expect(clientPurchaseStatus(rules, IDS.branch2, ago(4), NOW)).toEqual({ status: 'ativo', ativoMeses: 6, inativoMeses: 12, filial: null })
    expect(clientPurchaseStatus(rules, null, ago(4), NOW).status).toBe('ativo')
  })

  it('filtro: sem filial com regra própria, só a da empresa; com, uma condição por regra', () => {
    const plain = purchaseStatusFilter({ ...rules, filiais: new Map() }, ['ativo'], NOW)
    expect(plain).toEqual({ $or: [{ ultimaCompraEm: { $gte: ago(6) } }] })

    const mixed = purchaseStatusFilter(rules, ['inativo', 'sem_compra'], NOW) as { $or: Array<Record<string, unknown>> }
    expect(mixed.$or).toHaveLength(2)
    expect((mixed.$or[0]!.filialId as { $nin: unknown[] }).$nin.map(String)).toEqual([IDS.branch1])
    expect(mixed.$or[0]!.$or).toEqual([{ ultimaCompraEm: { $lt: ago(12) } }, { ultimaCompraEm: null }])
    expect(String(mixed.$or[1]!.filialId)).toBe(IDS.branch1)
    expect(mixed.$or[1]!.$or).toEqual([{ ultimaCompraEm: { $lt: ago(6) } }, { ultimaCompraEm: null }])
  })

  it('empresa sem regra gravada usa o padrão; filiais com regra vêm do banco', async () => {
    mocks.branch.find.mockReturnValue([{ _id: IDS.branch1, nome: 'Cascavel', situacaoCompra: { ativoMeses: 3, inativoMeses: 6 } }])
    const loaded = await getPurchaseRules(IDS.companyA)
    expect(loaded.empresa).toEqual(DEFAULT_PURCHASE_WINDOW)
    expect(loaded.filiais.get(IDS.branch1)).toEqual({ nome: 'Cascavel', regra: { ativoMeses: 3, inativoMeses: 6 } })
  })
})

describe('rotas /api/{slug}/settings/purchase-status', () => {
  it('slug inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await getRoute(new NextRequest('http://x/api/nao-existe/settings/purchase-status'), params('nao-existe'))).status).toBe(404)
    expect((await putRoute(put({ filialId: null, regra: null }), params('nao-existe'))).status).toBe(404)
    expect(mocks.company.updateOne).not.toHaveBeenCalled()
  })

  it('alterar exige settings.clientprofile.manage (403)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await putRoute(put({ filialId: null, regra: { ativoMeses: 3, inativoMeses: 9 } }), params())).status).toBe(403)
    expect(mocks.company.updateOne).not.toHaveBeenCalled()
  })

  it('inativo não pode ser menor que ativo, entre 1 e 48 meses (400); iguais = sem Em risco (200)', async () => {
    expect((await putRoute(put({ filialId: null, regra: { ativoMeses: 12, inativoMeses: 6 } }), params())).status).toBe(400)
    expect((await putRoute(put({ filialId: null, regra: { ativoMeses: 6, inativoMeses: 49 } }), params())).status).toBe(400)
    expect(mocks.company.updateOne).not.toHaveBeenCalled()
    expect((await putRoute(put({ filialId: null, regra: { ativoMeses: 6, inativoMeses: 6 } }), params())).status).toBe(200)
  })

  it('regra da filial: grava, audita e avisa em tempo real; filial de outra empresa → 404', async () => {
    mocks.branch.findOne.mockReturnValue({ _id: IDS.branch1, situacaoCompra: null })
    const res = await putRoute(put({ filialId: IDS.branch1, regra: { ativoMeses: 3, inativoMeses: 6 } }), params())
    expect(res.status).toBe(200)
    expect(mocks.branch.findOne.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA })
    expect(mocks.branch.updateOne).toHaveBeenCalledWith({ _id: IDS.branch1, companyId: IDS.companyA }, { $set: { situacaoCompra: { ativoMeses: 3, inativoMeses: 6 } } })
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA, entidade: 'Filial', acao: 'ATUALIZAR', antes: { situacaoCompra: null }, depois: { situacaoCompra: { ativoMeses: 3, inativoMeses: 6 } } })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, event: 'purchase-status-updated' }))

    mocks.branch.findOne.mockReturnValue(null)
    expect((await putRoute(put({ filialId: IDS.branch2, regra: null }), params())).status).toBe(404)
  })

  it('empresa: regra nula volta ao padrão; a tela recebe a regra em vigor e as filiais ativas', async () => {
    mocks.company.findById.mockReturnValue({ _id: IDS.companyA, situacaoCompra: { ativoMeses: 2, inativoMeses: 4 } })
    mocks.branch.find.mockReturnValue([{ _id: IDS.branch1, codigo: 'CVEL', nome: 'Cascavel', situacaoCompra: null }])
    const res = await putRoute(put({ filialId: null, regra: null }), params())
    expect(mocks.company.updateOne).toHaveBeenCalledWith({ _id: IDS.companyA }, { $set: { situacaoCompra: null } })
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ entidade: 'Empresa', antes: { situacaoCompra: { ativoMeses: 2, inativoMeses: 4 } }, depois: { situacaoCompra: null } })
    const body = await res.json()
    expect(body.data.filiais).toEqual([{ id: IDS.branch1, codigo: 'CVEL', nome: 'Cascavel', regra: null }])
    expect(mocks.branch.find.mock.calls.at(-1)![0]).toEqual({ companyId: IDS.companyA, ativa: true })
  })
})
