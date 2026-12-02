import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Troca do code do Cadastro incorporado (ZC-81) pela Graph real (`graphRequest` com `fetch` simulado): query com
 * client_id/client_secret/code e sem Bearer; erros em pt-BR; o code e o secret nunca vão para o debug nem o log.
 */

const mocks = vi.hoisted(() => ({ debug: vi.fn(), log: vi.fn() }))

vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ graphApiVersion: 'v23.0' }) }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ request: mocks.debug, response: mocks.debug, warn: mocks.debug, info: mocks.debug, error: mocks.debug }) }))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.log, info: mocks.log, error: mocks.log } }))

import { exchangeCodeForToken } from '@/features/whatsapp/embedded-signup/exchange-code'

const APP = { appId: '1452304480322386', appSecret: 'segredo-do-app' }
const CODE = 'AQD-codigo'
const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

const respond = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))

describe('exchangeCodeForToken', () => {
  it('GET oauth/access_token com client_id, client_secret e code, sem Authorization; devolve o token', async () => {
    respond(200, { access_token: 'EAAG-token', token_type: 'bearer' })
    expect(await exchangeCodeForToken(CODE, APP)).toEqual({ ok: true, accessToken: 'EAAG-token' })
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://graph.facebook.com/v23.0/oauth/access_token')
    expect(Object.fromEntries(parsed.searchParams)).toEqual({ client_id: APP.appId, client_secret: APP.appSecret, code: CODE })
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
    expect(JSON.stringify([mocks.debug.mock.calls, mocks.log.mock.calls])).not.toMatch(/AQD-codigo|segredo-do-app|EAAG-token/)
  })

  it('code expirado ou já usado → motivo pt-BR, não repetível', async () => {
    respond(400, { error: { message: 'This authorization code has expired.', type: 'OAuthException', code: 100 } })
    expect(await exchangeCodeForToken(CODE, APP)).toEqual({ ok: false, code: 'EMBEDDED_SIGNUP_CODE_INVALID', reason: 'O código da Meta expirou ou já foi usado. Conecte de novo.', retryable: false })
    expect(JSON.stringify([mocks.debug.mock.calls, mocks.log.mock.calls])).not.toMatch(/AQD-codigo|segredo-do-app/)
  })

  it('App do Zaturno recusado (101) → avisa o administrador', async () => {
    respond(400, { error: { message: 'Error validating application.', code: 101 } })
    expect(await exchangeCodeForToken(CODE, APP)).toMatchObject({ ok: false, code: 'APP_CREDENTIALS_INVALID', retryable: false })
  })

  it('Meta fora (5xx) ou resposta sem token → repetível', async () => {
    respond(503, {})
    expect(await exchangeCodeForToken(CODE, APP)).toMatchObject({ ok: false, code: 'META_UNAVAILABLE', retryable: true })
    respond(200, {})
    expect(await exchangeCodeForToken(CODE, APP)).toMatchObject({ ok: false, code: 'META_UNAVAILABLE', retryable: true })
  })
})
