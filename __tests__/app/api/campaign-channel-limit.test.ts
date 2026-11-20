import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))

import { GET } from '@/app/api/[slug]/campaigns/channel-limit/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = () => GET(new NextRequest('http://x/api/acme/campaigns/channel-limit'), params)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
})

describe('GET /api/{slug}/campaigns/channel-limit', () => {
  it('canal WhatsApp em desenvolvimento → 409 sem valor de reserva', async () => {
    const res = await get()
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.code).toBe('CHANNEL_LIMIT_UNAVAILABLE')
    expect(body.error).toBe('Limite de 24 h do número em desenvolvimento')
  })

  it('sem campaigns.view → 403; sem acesso à empresa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx([]))
    expect((await get()).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
  })
})
