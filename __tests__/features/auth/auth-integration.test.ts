import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ config: vi.fn(), auth: vi.fn() }))

vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/auth', () => ({ auth: mocks.auth }))

import { DEFAULT_SESSION_DURATIONS, getAuthIntegrationSettings, isGoogleSignInEnabled } from '@/features/auth/services/auth-integration'
import { getSessionAuthId } from '@/lib/auth/session'

const DAY = 86400

beforeEach(() => vi.clearAllMocks())

describe('integração Autenticação lida pelo Auth.js', () => {
  it('Google só com Client ID e secret; duração da sessão em dias vira segundos', async () => {
    mocks.config.mockResolvedValue({ clientId: ' cid ', clientSecret: ' sec ', sessionMaxAgeDays: 7, sessionUpdateAgeDays: 1 })
    await expect(getAuthIntegrationSettings()).resolves.toEqual({ google: { clientId: 'cid', clientSecret: 'sec' }, session: { maxAge: 7 * DAY, updateAge: DAY } })
    mocks.config.mockResolvedValue({ clientId: 'cid', sessionMaxAgeDays: 7300, sessionUpdateAgeDays: 30 })
    await expect(isGoogleSignInEnabled()).resolves.toBe(false)
  })

  it('renovação nunca passa da duração; valores inválidos voltam ao padrão', async () => {
    mocks.config.mockResolvedValue({ sessionMaxAgeDays: 2, sessionUpdateAgeDays: 30 })
    expect((await getAuthIntegrationSettings()).session).toEqual({ maxAge: 2 * DAY, updateAge: 2 * DAY })
    mocks.config.mockResolvedValue({ sessionMaxAgeDays: 0, sessionUpdateAgeDays: Number.NaN })
    expect((await getAuthIntegrationSettings()).session).toEqual(DEFAULT_SESSION_DURATIONS)
  })

  it('integração ilegível não derruba o login por senha: sem Google e sessão padrão', async () => {
    mocks.config.mockRejectedValue(new Error('mongo fora'))
    await expect(getAuthIntegrationSettings()).resolves.toEqual({ google: null, session: DEFAULT_SESSION_DURATIONS })
  })
})

describe('getSessionAuthId', () => {
  it('devolve o id da sessão do Auth.js (users.authId) ou null', async () => {
    mocks.auth.mockResolvedValueOnce({ user: { id: 'a1a1a1a1a1a1a1a1a1a1a1a1' } })
    await expect(getSessionAuthId()).resolves.toBe('a1a1a1a1a1a1a1a1a1a1a1a1')
    mocks.auth.mockResolvedValueOnce(null)
    await expect(getSessionAuthId()).resolves.toBeNull()
    mocks.auth.mockResolvedValueOnce({ user: {} })
    await expect(getSessionAuthId()).resolves.toBeNull()
  })
})
