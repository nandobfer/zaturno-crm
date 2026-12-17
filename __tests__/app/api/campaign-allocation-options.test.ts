import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  settings: vi.fn(),
  ia: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/sales-agent/services/settings-service', () => ({ loadSalesAgentSettings: mocks.settings, salesAgentAiAvailability: mocks.ia }))

import { GET } from '@/app/api/[slug]/campaigns/allocation-options/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

/** ZC-90: formas de alocação da etapa Agenda — "Agente Atendente" só com o agente ligado e a IA disponível. */

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = () => GET(new NextRequest('http://x/api/acme/campaigns/allocation-options'), params)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.settings.mockResolvedValue({ ativo: true })
  mocks.ia.mockResolvedValue({ available: true })
})

describe('GET /api/{slug}/campaigns/allocation-options', () => {
  it('agente ligado e IA disponível → disponível, lido da empresa da rota', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ agente: { disponivel: true, motivo: null } })
    expect(mocks.settings).toHaveBeenCalledWith(IDS.companyA)
  })

  it('agente desligado ou IA fora → indisponível com o motivo', async () => {
    mocks.settings.mockResolvedValue({ ativo: false })
    expect((await (await get()).json()).data).toEqual({ agente: { disponivel: false, motivo: 'O Agente Atendente está desligado nesta empresa.' } })
    mocks.settings.mockResolvedValue({ ativo: true })
    mocks.ia.mockResolvedValue({ available: false, reason: 'fora' })
    expect((await (await get()).json()).data).toEqual({ agente: { disponivel: false, motivo: 'O serviço de IA do Agente Atendente está indisponível.' } })
  })

  it('sem campaigns.view → 403; slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx([]))
    expect((await get()).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    expect(mocks.settings).not.toHaveBeenCalled()
  })
})
