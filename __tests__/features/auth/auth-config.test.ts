import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), google: vi.fn() }))

vi.mock('@/features/auth/services/credentials', () => ({ authorizeCredentials: mocks.authorize }))
vi.mock('@/features/auth/services/account-signup', () => ({ findOrCreateGoogleAccount: mocks.google, errorMetadata: () => ({}) }))
vi.mock('@/features/auth/services/signup-settings', () => ({ SIGNUP_UNAVAILABLE_CODE: 'SIGNUP_UNAVAILABLE' }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { CredentialsSignin } from 'next-auth'
import { buildAuthConfig, InactiveUserSignin } from '@/features/auth/server/auth-config'
import { DEFAULT_SESSION_DURATIONS } from '@/features/auth/services/auth-integration'
import { DomainError } from '@/lib/auth/company-route'

type ProviderLike = { id?: string; options?: { id?: string; authorize?: (c: unknown) => Promise<unknown> } }
const providerIds = (config: ReturnType<typeof buildAuthConfig>) => (config.providers as ProviderLike[]).map((p) => p.options?.id ?? p.id)
const authorize = (config: ReturnType<typeof buildAuthConfig>) => (config.providers[0] as ProviderLike).options!.authorize!
const google = { clientId: 'cid.apps.googleusercontent.com', clientSecret: 'segredo' }
const USER_ID = 'a1a1a1a1a1a1a1a1a1a1a1a1'

type SignInArgs = Parameters<NonNullable<NonNullable<ReturnType<typeof buildAuthConfig>['callbacks']>['signIn']>>[0]
const googleSignIn = (config: ReturnType<typeof buildAuthConfig>, user: Record<string, unknown> = { id: 'google-sub', email: 'bia@x.com', name: 'Bia' }) =>
  config.callbacks!.signIn!({ account: { provider: 'google' }, profile: { email: 'bia@x.com', name: 'Bia', email_verified: true }, user } as unknown as SignInArgs)

beforeEach(() => vi.clearAllMocks())

describe('configuração do Auth.js', () => {
  it('sem a integração do Google: só e-mail e senha; com Client ID + secret: também o Google', () => {
    expect(providerIds(buildAuthConfig({ google: null, session: DEFAULT_SESSION_DURATIONS }))).toEqual(['credentials'])
    expect(providerIds(buildAuthConfig({ google, session: DEFAULT_SESSION_DURATIONS }))).toEqual(['credentials', 'google'])
  })

  it('sessão JWT com a duração da integração e a tela de entrada própria', () => {
    const config = buildAuthConfig({ google: null, session: { maxAge: 86400, updateAge: 3600 } })
    expect(config.session).toEqual({ strategy: 'jwt', maxAge: 86400, updateAge: 3600 })
    expect(config.pages).toEqual({ signIn: '/sign-in', error: '/sign-in' })
    expect(DEFAULT_SESSION_DURATIONS).toEqual({ maxAge: 7300 * 86400, updateAge: 30 * 86400 })
  })

  it('login por senha: entra; inválido devolve null; desativado lança o código "inactive"', async () => {
    const run = authorize(buildAuthConfig({ google: null, session: DEFAULT_SESSION_DURATIONS }))
    mocks.authorize.mockResolvedValueOnce({ status: 'ok', user: { id: USER_ID, email: 'a@x.com', name: 'Ana' } })
    await expect(run({ email: 'a@x.com', senha: 'x' })).resolves.toEqual({ id: USER_ID, email: 'a@x.com', name: 'Ana' })
    mocks.authorize.mockResolvedValueOnce({ status: 'invalid' })
    await expect(run({})).resolves.toBeNull()
    mocks.authorize.mockResolvedValueOnce({ status: 'inactive' })
    const error = await run({}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InactiveUserSignin)
    expect(error).toBeInstanceOf(CredentialsSignin)
    expect((error as CredentialsSignin).code).toBe('inactive')
  })

  it('Google: a sessão aponta para o perfil do CRM (authId), não para o id do Google', async () => {
    const config = buildAuthConfig({ google, session: DEFAULT_SESSION_DURATIONS })
    mocks.google.mockResolvedValue({ status: 'ok', user: { id: USER_ID, email: 'bia@x.com', name: 'Bia' }, created: false })
    const user: Record<string, unknown> = { id: 'google-sub', email: 'bia@x.com', name: 'Bia G' }
    await expect(googleSignIn(config, user)).resolves.toBe(true)
    expect(user).toMatchObject({ id: USER_ID, name: 'Bia' })
  })

  it('Google: desativado, sem perfil padrão ou falha voltam à entrada com o código do erro', async () => {
    const config = buildAuthConfig({ google, session: DEFAULT_SESSION_DURATIONS })
    mocks.google.mockResolvedValueOnce({ status: 'inactive' })
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=UserInactive')
    mocks.google.mockRejectedValueOnce(new DomainError(503, 'x', 'SIGNUP_UNAVAILABLE'))
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=SignupUnavailable')
    mocks.google.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=GoogleSignInFailed')
  })

  it('Google com e-mail não verificado: recusado antes de procurar ou criar a conta', async () => {
    const config = buildAuthConfig({ google, session: DEFAULT_SESSION_DURATIONS })
    for (const profile of [{ email: 'bia@x.com', email_verified: false }, { email: 'bia@x.com' }]) {
      const result = await config.callbacks!.signIn!({ account: { provider: 'google' }, profile, user: { id: 'g', email: 'bia@x.com' } } as unknown as SignInArgs)
      expect(result).toBe('/sign-in?error=GoogleSignInFailed')
    }
    expect(mocks.google).not.toHaveBeenCalled()
  })

  it('o login por senha não passa pelo callback do Google; jwt/session levam só o authId', async () => {
    const config = buildAuthConfig({ google: null, session: DEFAULT_SESSION_DURATIONS })
    await expect(config.callbacks!.signIn!({ account: { provider: 'credentials' }, user: {} } as unknown as SignInArgs)).resolves.toBe(true)
    expect(mocks.google).not.toHaveBeenCalled()
    const jwt = config.callbacks!.jwt! as unknown as (a: unknown) => Promise<Record<string, unknown>>
    await expect(jwt({ token: {}, user: { id: USER_ID } })).resolves.toEqual({ id: USER_ID })
    // Id que não é de perfil do CRM (ex.: o "sub" do Google) nunca entra no token.
    await expect(jwt({ token: {}, user: { id: 'google-sub' } })).resolves.toEqual({})
    const session = config.callbacks!.session! as unknown as (a: unknown) => Promise<{ user: { id?: string } }>
    await expect(session({ session: { user: {} }, token: { id: USER_ID } })).resolves.toMatchObject({ user: { id: USER_ID } })
  })
})
