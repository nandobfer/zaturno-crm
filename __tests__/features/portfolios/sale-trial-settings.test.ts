import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  stored: null as Record<string, unknown> | null,
  updateOne: vi.fn(),
  recordAudit: vi.fn(),
  publishPortfoliosChanged: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: mocks.publishPortfoliosChanged }))
vi.mock('@/lib/db/models/PortfolioSettings', () => ({
  PortfolioSettings: { findOne: () => ({ select: () => ({ lean: async () => (mocks.stored ? { testeBolsao: mocks.stored } : null) }) }), updateOne: mocks.updateOne },
}))

import { GET, PUT } from '@/app/api/[slug]/settings/portfolio-sale-trial/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/portfolio-sale-trial', { method: 'PUT', body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.stored = null
})

describe('Configurações › Carteira › Prazo para vender cliente do Bolsão (issue #245)', () => {
  it('GET sem configuração traz o padrão: ligado, 15 dias, aviso 3 dias antes', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    const res = await GET(new NextRequest('http://x/api/acme/settings/portfolio-sale-trial'), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ ativo: true, dias: 15, diasAviso: 3 })
  })

  it('PUT grava, audita (antes/depois) e avisa a carteira', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    const res = await PUT(put({ ativo: true, dias: 20, diasAviso: 5 }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith({ companyId: new Types.ObjectId(IDS.companyA) }, { $set: { testeBolsao: { ativo: true, dias: 20, diasAviso: 5 }, updatedAt: expect.any(Date) } }, { upsert: true })
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ entidade: 'ConfiguracaoCarteira', acao: 'ATUALIZAR', antes: { testeBolsao: { dias: 15 } }, depois: { testeBolsao: { dias: 20 } } })
    expect(mocks.publishPortfoliosChanged).toHaveBeenCalledWith(IDS.companyA, null, 'configuracao')
  })

  it('404 sem acesso à empresa, 403 sem "Alterar a Devolução ao Bolsão" e 400 com aviso maior que o prazo', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await PUT(put({ ativo: true, dias: 15, diasAviso: 3 }), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await PUT(put({ ativo: true, dias: 15, diasAviso: 3 }), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    expect((await PUT(put({ ativo: true, dias: 3, diasAviso: 5 }), params)).status).toBe(400)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})
