import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// O setup troca o módulo por um mundo "termos aceitos"; aqui vale o módulo real (ZC-9).
vi.unmock('@/lib/auth/terms')

const mocks = vi.hoisted(() => ({ latest: vi.fn(), requireCompany: vi.fn(), getAuthContext: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/LegalVersion', () => ({
  LegalVersion: { findOne: () => ({ sort: () => ({ select: () => ({ lean: () => mocks.latest() }) }) }) },
}))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany, getAuthContext: mocks.getAuthContext, requireRealAdministrator: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))

import { currentLegalVersion, isTermsAcceptancePending, LEGAL_VERSION_TTL_MS, resetLegalVersionCache } from '@/lib/auth/terms'
import { withAuthRoute } from '@/lib/auth/route'
import { withCompanyRoute } from '@/lib/auth/company-route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext } from '@/lib/auth/context'
import { companyCtx, makeUser } from '../../helpers/auth'

const authWith = (aceiteTermosVersao: number | null) => buildAuthContext(makeUser(['admin'], [], { aceiteTermosVersao }))
const req = () => new NextRequest('http://crm.test/api/x')
const noParams = { params: Promise.resolve({}) }
const ok = () => vi.fn(async () => Response.json({ success: true }))

beforeEach(() => {
  vi.clearAllMocks()
  resetLegalVersionCache()
  mocks.latest.mockResolvedValue({ versao: 2 })
})
afterEach(() => vi.useRealTimers())

describe('aceite obrigatório dos termos (ZC-9)', () => {
  it('sem versão publicada ninguém é barrado; com versão, só quem aceitou a vigente passa', async () => {
    mocks.latest.mockResolvedValue(null)
    expect(await isTermsAcceptancePending(authWith(null))).toBe(false)
    resetLegalVersionCache()
    mocks.latest.mockResolvedValue({ versao: 2 })
    expect(await isTermsAcceptancePending(authWith(null))).toBe(true)
    expect(await isTermsAcceptancePending(authWith(1))).toBe(true)
    expect(await isTermsAcceptancePending(authWith(2))).toBe(false)
  })

  it('a versão vigente é lida no máximo uma vez por janela de 10 s; `fresh` ignora a janela', async () => {
    vi.useFakeTimers()
    await currentLegalVersion()
    await currentLegalVersion()
    expect(mocks.latest).toHaveBeenCalledTimes(1)
    mocks.latest.mockResolvedValue({ versao: 3 })
    expect(await currentLegalVersion({ fresh: true })).toBe(3)
    vi.advanceTimersByTime(LEGAL_VERSION_TTL_MS + 1)
    expect(await currentLegalVersion()).toBe(3)
    expect(mocks.latest).toHaveBeenCalledTimes(3)
  })

  it('withAuthRoute: aceite pendente → 403 TERMS_ACCEPTANCE_REQUIRED sem executar; `allowPendingTerms` atende', async () => {
    mocks.getAuthContext.mockResolvedValue(authWith(1))
    const handler = ok()
    const res = await withAuthRoute(handler)(req(), noParams)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ success: false, code: 'TERMS_ACCEPTANCE_REQUIRED', error: 'Aceite os termos de uso e a política de privacidade para continuar.' })
    expect(handler).not.toHaveBeenCalled()

    const own = ok()
    expect((await withAuthRoute(own, { allowPendingTerms: true })(req(), noParams)).status).toBe(200)
    expect(own).toHaveBeenCalledTimes(1)

    mocks.getAuthContext.mockResolvedValue(authWith(2))
    expect((await withAuthRoute(ok())(req(), noParams)).status).toBe(200)
  })

  it('withCompanyRoute: a 404 genérica vem antes do aceite; com a empresa resolvida, aceite pendente → 403', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await withCompanyRoute(ok())(req(), { params: Promise.resolve({ slug: 'nao-existe' }) })).status).toBe(404)
    expect(mocks.latest).not.toHaveBeenCalled()

    const ctx = companyCtx(['vendedor'])
    mocks.requireCompany.mockResolvedValue({ ...ctx, auth: { ...ctx.auth, user: { ...ctx.auth.user, aceiteTermosVersao: null } } })
    const handler = ok()
    const res = await withCompanyRoute(handler)(req(), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('TERMS_ACCEPTANCE_REQUIRED')
    expect(handler).not.toHaveBeenCalled()
  })
})
