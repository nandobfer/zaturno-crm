import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), currentQuotePdf: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/funnel/services/quote-send-service', () => ({ currentQuotePdf: mocks.currentQuotePdf }))

import { GET } from '@/app/api/[slug]/leads/[id]/quotes/[quoteId]/pdf/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme', id: 'l1', quoteId: 'q1' }) }
const req = (query = '') => new NextRequest(`http://localhost/api/acme/leads/l1/quotes/q1/pdf${query}`)
const ctxWithout = (...keys: string[]) =>
  buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [makeRoleRow('gerente', { permissoes: makeRoleRow('gerente').permissoes.filter((key: string) => !keys.includes(key)) })] })), makeCompany())!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.currentQuotePdf.mockResolvedValue({ buffer: Buffer.from('%PDF'), fileName: 'Cotacao-COT-000001.pdf' })
})

describe('GET /api/{slug}/leads/{id}/quotes/{quoteId}/pdf', () => {
  it('"Baixar PDF": anexo, com quotes.send', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const response = await GET(req(), params)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; /)
  })

  it('sem quotes.send: baixar responde 403, mas visualizar (?inline=1) basta quotes.view', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWithout('quotes.send'))
    expect((await GET(req(), params)).status).toBe(403)
    const response = await GET(req('?inline=1'), params)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(response.headers.get('content-disposition')).toMatch(/^inline; filename="Cotacao-COT-000001.pdf"/)
    expect(mocks.currentQuotePdf).toHaveBeenCalledTimes(1)
  })

  it('sem quotes.view: 403 até para visualizar; slug inexistente ou sem acesso: 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(ctxWithout('quotes.view'))
    expect((await GET(req('?inline=1'), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(req('?inline=1'), params)).status).toBe(404)
    expect(mocks.currentQuotePdf).not.toHaveBeenCalled()
  })
})
