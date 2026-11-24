import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  loadCompanyNumber: vi.fn(),
  snapshot: vi.fn(),
  stored: null as Record<string, unknown> | null,
  updateOne: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
// Número de envio (ZC-37): `requireCompanyNumber` lança o erro de cada motivo, como o real.
vi.mock('@/features/whatsapp/numbers/credentials', async () => {
  const { DomainError } = await import('@/lib/auth/company-route')
  return {
    requireCompanyNumber: async (companyId: string, numberId?: string | null) => {
      const number = await mocks.loadCompanyNumber(companyId, numberId)
      if (number === 'inactive') throw new DomainError(409, 'O número de WhatsApp escolhido está desativado.', 'WHATSAPP_NUMBER_INACTIVE')
      if (!number) throw new DomainError(409, 'O WhatsApp não está configurado para esta empresa.', 'WHATSAPP_NOT_CONFIGURED')
      return number
    },
  }
})
vi.mock('@/features/whatsapp/meta/account-validation', () => ({ readNumberSnapshot: mocks.snapshot }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    findById: () => ({ select: () => ({ lean: async () => mocks.stored }) }),
    updateOne: mocks.updateOne,
  },
}))

import { GET } from '@/app/api/[slug]/campaigns/channel-limit/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = (query = '') => GET(new NextRequest(`http://x/api/acme/campaigns/channel-limit${query}`), params)
const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'w1', phoneNumberId: 'p1', appId: 'a1', accessToken: 'tok', appSecret: 's', situacao: 'conectada', displayPhoneNumber: '+55 11 4000-0000' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
  mocks.loadCompanyNumber.mockResolvedValue(NUMBER)
  mocks.stored = { limiteTier: null, limiteFonte: null }
  mocks.snapshot.mockResolvedValue({ ok: true, snapshot: { limiteTier: 'TIER_1K', limiteFonte: 'numero', qualidade: 'GREEN', podeEnviar: true } })
})

describe('GET /api/{slug}/campaigns/channel-limit', () => {
  it('limite de 24 h lido na Meta e guardado no cadastro do número', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data).toMatchObject({ tier: 'TIER_1K', limite: 1000, fonte: 'numero', numero: '+55 11 4000-0000' })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'n1' }, { $set: expect.objectContaining({ limiteTier: 'TIER_1K', limiteFonte: 'numero' }) })
  })

  it('Meta fora do ar: vale a última leitura guardada', async () => {
    mocks.stored = { limiteTier: 'TIER_10K', limiteFonte: 'conta' }
    mocks.snapshot.mockResolvedValue({ ok: false, code: 'META_UNAVAILABLE', reason: 'fora', retryable: true })
    const { data } = await (await get()).json()
    expect(data).toMatchObject({ tier: 'TIER_10K', limite: 10000, fonte: 'conta' })
  })

  it('sem nenhuma leitura do limite → 502 sem valor de reserva', async () => {
    mocks.snapshot.mockResolvedValue({ ok: true, snapshot: { limiteTier: null, limiteFonte: null } })
    const res = await get()
    expect(res.status).toBe(502)
    expect((await res.json()).code).toBe('CHANNEL_LIMIT_UNAVAILABLE')
  })

  it('empresa sem número de WhatsApp → 409 "não configurado"', async () => {
    mocks.loadCompanyNumber.mockResolvedValue(null)
    const res = await get()
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.code).toBe('WHATSAPP_NOT_CONFIGURED')
    expect(body.error).toBe('O WhatsApp não está configurado para esta empresa.')
    expect(mocks.snapshot).not.toHaveBeenCalled()
  })

  it('ZC-37: ?numero= lê o limite daquele número; número desativado → 409', async () => {
    const res = await get('?numero=abababababababababababab')
    expect(res.status).toBe(200)
    expect(mocks.loadCompanyNumber).toHaveBeenCalledWith(expect.any(String), 'abababababababababababab')
    mocks.loadCompanyNumber.mockResolvedValue('inactive')
    const inactive = await get('?numero=abababababababababababab')
    expect(inactive.status).toBe(409)
    expect((await inactive.json()).code).toBe('WHATSAPP_NUMBER_INACTIVE')
  })

  it('sem campaigns.view → 403; sem acesso à empresa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx([]))
    expect((await get()).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
  })
})
