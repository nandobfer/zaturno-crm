import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  computeAudience: vi.fn(),
  productIds: vi.fn(),
  totals: vi.fn(),
  requireCompany: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/campaigns/services/audience-service', () => ({ computeAudience: mocks.computeAudience, campaignProductIds: mocks.productIds }))
vi.mock('@/features/purchase-history/services/purchase-history-service', async (importOriginal) => ({ ...(await importOriginal<object>()), purchaseTotals: mocks.totals }))

import { campaignStockDemand } from '@/features/campaigns/services/stock-demand-service'
import { POST } from '@/app/api/[slug]/campaigns/stock-demand/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const ctx = companyCtx(['admin'])
const CONTEXT = { source: { id: 'f1', nome: 'API de entrada', conector: 'api' } }
const input = { filiais: ['64b00000000000000000b001'], filtros: {}, campanha: { modo: 'produtos' as const, offerId: null, productIds: ['p1', 'p2'] } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.productIds.mockResolvedValue(['p1', 'p2'])
  mocks.computeAudience.mockResolvedValue({
    noSegmento: [{ id: 'a' }, { id: 'b' }],
    segmento: { filiais: ['64b00000000000000000b001'], filtros: {} },
    historico: { disponivel: true, context: CONTEXT },
  })
  mocks.totals.mockResolvedValue({
    porCliente: new Map([
      ['a', new Map([['p1', 10]])],
      ['b', new Map([['p1', 2.5]])],
      // Fora do segmento: não conta.
      ['z', new Map([['p1', 100], ['p2', 100]])],
    ]),
  })
})

describe('demanda prevista da cobertura do estoque', () => {
  it('soma 12 meses de todo o segmento (inclusive fora do envio) nas filiais do segmento; sem histórico do produto = null', async () => {
    const result = await campaignStockDemand(ctx, input)
    expect(mocks.totals).toHaveBeenCalledWith(expect.objectContaining({ productIds: ['p1', 'p2'], filialIds: ['64b00000000000000000b001'], meses: 12 }))
    expect(result).toEqual({
      disponivel: true,
      configurada: true,
      motivo: null,
      produtos: [
        { productId: 'p1', total12m: 12.5 },
        { productId: 'p2', total12m: null },
      ],
    })
  })

  it('sem histórico de compras configurado: indisponível com o motivo, sem consultar', async () => {
    mocks.computeAudience.mockResolvedValue({ noSegmento: [], segmento: input, historico: { disponivel: false, configurada: false, motivo: 'Configure o histórico de compras em Fontes de dados.' } })
    expect(await campaignStockDemand(ctx, input)).toMatchObject({ disponivel: false, configurada: false, motivo: 'Configure o histórico de compras em Fontes de dados.', produtos: [{ productId: 'p1', total12m: null }, { productId: 'p2', total12m: null }] })
    expect(mocks.totals).not.toHaveBeenCalled()
  })

  it('"todas" as filiais (sem escopo) não filtra filial; segmento vazio não consulta', async () => {
    mocks.computeAudience.mockResolvedValueOnce({ noSegmento: [{ id: 'a' }], segmento: { filiais: 'todas', filtros: {} }, historico: { disponivel: true, context: CONTEXT } })
    await campaignStockDemand(ctx, { ...input, filiais: 'todas' })
    expect(mocks.totals).toHaveBeenCalledWith(expect.objectContaining({ filialIds: null }))
    mocks.totals.mockClear()
    mocks.computeAudience.mockResolvedValueOnce({ noSegmento: [], segmento: { filiais: [], filtros: {} }, historico: { disponivel: true, context: CONTEXT } })
    expect((await campaignStockDemand(ctx, input)).produtos.every((item) => item.total12m === null)).toBe(true)
    expect(mocks.totals).not.toHaveBeenCalled()
  })

  it('rota: slug inexistente ou sem acesso → 404; sem ver campanhas → 403; regressão #153: sem ver estoque → 403 sem ler o histórico', async () => {
    const body = { ...input, campanha: { modo: 'produtos', offerId: null, productIds: ['64b00000000000000000e001'] } }
    const req = () => new NextRequest('http://x/api/acme/campaigns/stock-demand', { method: 'POST', body: JSON.stringify(body) })
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await POST(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: () => false })
    expect((await POST(req(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key === 'campaigns.view' })
    expect((await POST(req(), params)).status).toBe(403)
    expect(mocks.computeAudience).not.toHaveBeenCalled()
    expect(mocks.totals).not.toHaveBeenCalled()
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key === 'campaigns.view' || key === 'stock.view' })
    expect((await POST(req(), params)).status).toBe(200)
  })
})
