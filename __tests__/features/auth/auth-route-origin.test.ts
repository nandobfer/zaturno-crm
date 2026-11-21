import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Regressão da ZC-6: no container, `req.url` chega com o bind interno (`https://0.0.0.0:4012`). Com o
 * Auth.js real, o `redirect_uri` do Google e o destino do "Sair" têm de sair no host público.
 */

const mocks = vi.hoisted(() => ({ settings: vi.fn() }))

vi.mock('@/features/auth/services/auth-integration', () => ({ getAuthIntegrationSettings: mocks.settings }))
vi.mock('@/features/auth/services/credentials', () => ({ authorizeCredentials: vi.fn() }))
vi.mock('@/features/auth/services/account-signup', () => ({ findOrCreateGoogleAccount: vi.fn(), errorMetadata: () => ({}) }))
vi.mock('@/features/auth/services/signup-settings', () => ({ SIGNUP_UNAVAILABLE_CODE: 'SIGNUP_UNAVAILABLE' }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))

import { GET, POST } from '@/app/api/auth/[...nextauth]/route'

const INTERNAL = 'https://0.0.0.0:4012'
const PUBLIC = 'https://crm.zaturno.com'
const proxied = { host: 'crm.zaturno.com', 'x-forwarded-host': 'crm.zaturno.com', 'x-forwarded-proto': 'https' }

const GOOGLE_DISCOVERY = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
  userinfo_endpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
  jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
}

/** Cookie + token CSRF do Auth.js, pedidos pela própria rota. */
async function csrf() {
  const res = await GET(new NextRequest(`${INTERNAL}/api/auth/csrf`, { headers: proxied }))
  const { csrfToken } = (await res.json()) as { csrfToken: string }
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return { csrfToken, cookie }
}

const post = (path: string, body: Record<string, string>, cookie: string) =>
  POST(new NextRequest(`${INTERNAL}${path}`, {
    method: 'POST',
    headers: { ...proxied, cookie, 'content-type': 'application/x-www-form-urlencoded', 'x-auth-return-redirect': '1' },
    body: new URLSearchParams(body).toString(),
  }))

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.stubEnv('AUTH_SECRET', 'segredo-de-teste-com-tamanho-suficiente-123')
  vi.stubEnv('AUTH_URL', '')
  vi.stubEnv('AUTH_TRUST_HOST', 'true')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
  mocks.settings.mockResolvedValue({ google: { clientId: 'cid.apps.googleusercontent.com', clientSecret: 'segredo' }, session: { maxAge: 3600, updateAge: 600 } })
})

describe('rotas do Auth.js atrás do bind interno do container', () => {
  it('callback do Google publicado no host público', async () => {
    const res = await GET(new NextRequest(`${INTERNAL}/api/auth/providers`, { headers: proxied }))
    const providers = (await res.json()) as Record<string, { callbackUrl: string }>
    expect(providers.google.callbackUrl).toBe(`${PUBLIC}/api/auth/callback/google`)
  })

  it('entrar com Google envia redirect_uri no host público', async () => {
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.includes('/.well-known/openid-configuration')) return Response.json(GOOGLE_DISCOVERY)
      return realFetch(input, init)
    }))
    const { csrfToken, cookie } = await csrf()
    const res = await post('/api/auth/signin/google', { csrfToken, callbackUrl: '/' }, cookie)
    const { url } = (await res.json()) as { url: string }
    const location = new URL(url)
    expect(location.origin).toBe('https://accounts.google.com')
    expect(location.searchParams.get('redirect_uri')).toBe(`${PUBLIC}/api/auth/callback/google`)
  })

  it('Sair leva para /sign-in no host público e apaga o cookie de sessão', async () => {
    const { csrfToken, cookie } = await csrf()
    const res = await post('/api/auth/signout', { csrfToken, callbackUrl: '/sign-in' }, `${cookie}; __Secure-authjs.session-token=qualquer`)
    expect(((await res.json()) as { url: string }).url).toBe(`${PUBLIC}/sign-in`)
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith('__Secure-authjs.session-token='))
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i)
  })
})
