import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  company: { findById: vi.fn(), updateOne: vi.fn() },
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findById: (...a: unknown[]) => chain(mocks.company.findById(...a)), updateOne: mocks.company.updateOne } }))

import { DEFAULT_PURCHASE_PROFILE, PURCHASE_PROFILE_EVENT } from '@/features/clients/constants'
import { GET as getRoute, PUT as putRoute } from '@/app/api/[slug]/settings/purchase-profile/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })
const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/purchase-profile', { method: 'PUT', body: JSON.stringify(body) })
const PERFIL = { compraFrequente: { ativo: true, dias: 45 }, esfriando: { ativo: false }, novoCliente: { ativo: true, dias: 60 }, toleranciaPct: 80 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.findById.mockReturnValue({ _id: IDS.companyA, perfilCompra: null })
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('rotas /api/{slug}/settings/purchase-profile', () => {
  it('slug inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await getRoute(new NextRequest('http://x/api/nao-existe/settings/purchase-profile'), params('nao-existe'))).status).toBe(404)
    expect((await putRoute(put(PERFIL), params('nao-existe'))).status).toBe(404)
    expect(mocks.company.updateOne).not.toHaveBeenCalled()
  })

  it('empresa sem configuração recebe o padrão (30 dias, 50%, 90 dias, todas ligadas)', async () => {
    const res = await getRoute(new NextRequest('http://x/api/acme/settings/purchase-profile'), params())
    expect((await res.json()).data).toEqual({ padrao: DEFAULT_PURCHASE_PROFILE, empresa: DEFAULT_PURCHASE_PROFILE })
  })

  it('alterar exige settings.clientprofile.manage (403); limites fora da faixa → 400', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await putRoute(put(PERFIL), params())).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    expect((await putRoute(put({ ...PERFIL, toleranciaPct: 5 }), params())).status).toBe(400)
    expect((await putRoute(put({ ...PERFIL, novoCliente: { ativo: true, dias: 400 } }), params())).status).toBe(400)
    expect(mocks.company.updateOne).not.toHaveBeenCalled()
  })

  it('grava, audita (antes/depois) e avisa em tempo real para lista, ficha e funil recalcularem as tags', async () => {
    expect((await putRoute(put(PERFIL), params())).status).toBe(200)
    expect(mocks.company.updateOne).toHaveBeenCalledWith({ _id: IDS.companyA }, { $set: { perfilCompra: PERFIL } })
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA, entidade: 'Empresa', acao: 'ATUALIZAR', antes: { perfilCompra: DEFAULT_PURCHASE_PROFILE }, depois: { perfilCompra: PERFIL } })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, event: PURCHASE_PROFILE_EVENT }))
  })
})
