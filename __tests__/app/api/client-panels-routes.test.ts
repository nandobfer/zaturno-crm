import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), purchases: vi.fn(), summary: vi.fn(), credit: vi.fn(), fleet: vi.fn(), status: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/data-sources/panels/service', () => ({
  getClientPurchases: mocks.purchases,
  getClientPurchaseSummary: mocks.summary,
  getClientCredit: mocks.credit,
  getClientFleet: mocks.fleet,
  getSourceStatus: mocks.status,
}))

import { GET as comprasRoute } from '@/app/api/[slug]/clients/[id]/paineis/compras/route'
import { GET as resumoRoute } from '@/app/api/[slug]/clients/[id]/paineis/resumo/route'
import { GET as creditoRoute } from '@/app/api/[slug]/clients/[id]/paineis/credito/route'
import { GET as frotaRoute } from '@/app/api/[slug]/clients/[id]/paineis/frota/route'
import { GET as statusRoute } from '@/app/api/[slug]/clients/source-status/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const params = (slug = 'acme') => ({ params: Promise.resolve({ slug, id: 'c0000000000000000000000c' }) })
const req = (path: string) => new NextRequest(`http://x/api/acme/clients/c0000000000000000000000c/paineis/${path}`)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.purchases.mockResolvedValue({ vinculado: true, itens: [], nextOffset: null })
  mocks.summary.mockResolvedValue({ vinculado: true })
  mocks.credit.mockResolvedValue({ vinculado: true })
  mocks.fleet.mockResolvedValue({ vinculado: true, total: 0, modelos: [] })
})

describe('rotas dos painéis da fonte na ficha do cliente', () => {
  it('slug inexistente ou sem acesso → 404 genérica, sem consultar a fonte', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await comprasRoute(req('compras'), params('nao-existe'))).status).toBe(404)
    expect((await creditoRoute(req('credito'), params('nao-existe'))).status).toBe(404)
    expect(mocks.purchases).not.toHaveBeenCalled()
    expect((await frotaRoute(req('frota'), params('nao-existe'))).status).toBe(404)
    expect(mocks.credit).not.toHaveBeenCalled()
    expect(mocks.fleet).not.toHaveBeenCalled()
    expect((await statusRoute(new NextRequest('http://x/api/nao-existe/clients/source-status'), { params: Promise.resolve({ slug: 'nao-existe' }) })).status).toBe(404)
    expect(mocks.status).not.toHaveBeenCalled()
  })

  it('situação da fonte: qualquer usuário com acesso à empresa, pela empresa da rota', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.status.mockResolvedValue({ ativo: false })
    const res = await statusRoute(new NextRequest('http://x/api/acme/clients/source-status'), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(200)
    expect(mocks.status).toHaveBeenCalledWith(companyCtx(['vendedor']).companyId)
  })

  it('frota: quem vê clientes vê a frota; sem clients.view → 403', async () => {
    const ctx = companyCtx(['gerente'])
    const can = ctx.can.bind(ctx)
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key === 'clients.view' || (key !== 'clients.purchases.view' && key !== 'clients.credit.view' && can(key as never)) })
    expect((await frotaRoute(req('frota'), params())).status).toBe(200)
    expect(mocks.fleet).toHaveBeenCalledWith(expect.anything(), 'c0000000000000000000000c')

    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key !== 'clients.view' && can(key as never) })
    expect((await frotaRoute(req('frota'), params())).status).toBe(403)
  })

  it('cada cartão exige a própria permissão (403): compras e crédito são independentes', async () => {
    const ctx = companyCtx(['gerente'])
    const can = ctx.can.bind(ctx)
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key === 'clients.purchases.view' || (key !== 'clients.credit.view' && can(key as never)) })

    expect((await comprasRoute(req('compras?offset=20'), params())).status).toBe(200)
    expect(mocks.purchases).toHaveBeenCalledWith(expect.anything(), 'c0000000000000000000000c', 20)
    expect((await resumoRoute(req('resumo'), params())).status).toBe(200)
    expect((await creditoRoute(req('credito'), params())).status).toBe(403)
    expect(mocks.credit).not.toHaveBeenCalled()
  })
})
