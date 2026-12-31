import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), google: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() }))

vi.mock('@/features/auth/services/credentials', () => ({ authorizeCredentials: mocks.authorize }))
vi.mock('@/features/auth/services/account-signup', () => ({ findOrCreateGoogleAccount: mocks.google, errorMetadata: () => ({}) }))
vi.mock('@/features/auth/services/signup-settings', () => ({ SIGNUP_UNAVAILABLE_CODE: 'SIGNUP_UNAVAILABLE' }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: mocks.findOne, updateOne: mocks.updateOne } }))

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
  config.callbacks!.signIn!({ account: { provider: 'google', providerAccountId: 'sub-1' }, profile: { email: 'bia@x.com', name: 'Bia', email_verified: true }, user } as unknown as SignInArgs)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findOne.mockReturnValue({ select: () => ({ lean: async () => ({ sessionVersion: 2 }) }) })
})

describe('configuração do Auth.js', () => {
  it('sem a integração do Google: só e-mail e senha; com Client ID + secret: também o Google', () => {
    expect(providerIds(buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS }))).toEqual(['credentials'])
    expect(providerIds(buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS }))).toEqual(['credentials', 'google'])
  })

  it('sessão JWT com a duração da integração e a tela de entrada própria', () => {
    const config = buildAuthConfig({ emailPassword: true, google: null, session: { maxAge: 86400, updateAge: 3600 } })
    expect(config.session).toEqual({ strategy: 'jwt', maxAge: 86400, updateAge: 3600 })
    expect(config.pages).toEqual({ signIn: '/sign-in', error: '/sign-in' })
    expect(DEFAULT_SESSION_DURATIONS).toEqual({ maxAge: 7300 * 86400, updateAge: 30 * 86400 })
  })

  it('login por senha: entra; inválido devolve null; desativado lança o código "inactive"', async () => {
    const run = authorize(buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS }))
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
    const config = buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS })
    mocks.google.mockResolvedValue({ status: 'ok', user: { id: USER_ID, email: 'bia@x.com', name: 'Bia' }, created: false })
    const user: Record<string, unknown> = { id: 'google-sub', email: 'bia@x.com', name: 'Bia G' }
    await expect(googleSignIn(config, user)).resolves.toBe(true)
    expect(user).toMatchObject({ id: USER_ID, name: 'Bia' })
  })

  it('Google: desativado, sem perfil padrão ou falha voltam à entrada com o código do erro', async () => {
    const config = buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS })
    mocks.google.mockResolvedValueOnce({ status: 'inactive' })
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=UserInactive')
    mocks.google.mockRejectedValueOnce(new DomainError(503, 'x', 'SIGNUP_UNAVAILABLE'))
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=SignupUnavailable')
    mocks.google.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=GoogleSignInFailed')
  })

  it('Google com e-mail não verificado: recusado antes de procurar ou criar a conta', async () => {
    const config = buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS })
    for (const profile of [{ email: 'bia@x.com', email_verified: false }, { email: 'bia@x.com' }]) {
      const result = await config.callbacks!.signIn!({ account: { provider: 'google' }, profile, user: { id: 'g', email: 'bia@x.com' } } as unknown as SignInArgs)
      expect(result).toBe('/sign-in?error=GoogleSignInFailed')
    }
    expect(mocks.google).not.toHaveBeenCalled()
  })

  it('o login por senha não passa pelo callback do Google; jwt/session levam só o authId', async () => {
    const config = buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS })
    await expect(config.callbacks!.signIn!({ account: { provider: 'credentials' }, user: {} } as unknown as SignInArgs)).resolves.toBe(true)
    expect(mocks.google).not.toHaveBeenCalled()
    const jwt = config.callbacks!.jwt! as unknown as (a: unknown) => Promise<Record<string, unknown>>
    await expect(jwt({ token: {}, user: { id: USER_ID } })).resolves.toEqual({ id: USER_ID, sv: 2, sid: expect.any(String) })
    // ZC-100: cada login tem a própria identidade, que se mantém nas leituras seguintes e chega à sessão.
    const [one, other] = [await jwt({ token: {}, user: { id: USER_ID } }), await jwt({ token: {}, user: { id: USER_ID } })]
    expect(one.sid).not.toBe(other.sid)
    await expect(jwt({ token: one })).resolves.toMatchObject({ sid: one.sid })
    // Id que não é de perfil do CRM (ex.: o "sub" do Google) nunca entra no token.
    await expect(jwt({ token: {}, user: { id: 'google-sub' } })).resolves.toEqual({})
    const session = config.callbacks!.session! as unknown as (a: unknown) => Promise<{ user: { id?: string } }>
    await expect(session({ session: { user: {} }, token: { id: USER_ID, sv: 2 } })).resolves.toMatchObject({ user: { id: USER_ID, sessionVersion: 2 } })
    await expect(session({ session: { user: {} }, token: { id: USER_ID, sv: 2, sid: 's1' } })).resolves.toMatchObject({ user: { loginId: 's1' } })
  })

  it('ZC-71: e-mail e senha desligado na integração — o servidor recusa sem conferir a senha', async () => {
    const run = authorize(buildAuthConfig({ emailPassword: false, google, session: DEFAULT_SESSION_DURATIONS }))
    await expect(run({ email: 'a@x.com', senha: 'x' })).resolves.toBeNull()
    expect(mocks.authorize).not.toHaveBeenCalled()
  })

  it('ZC-71: o Google sempre pede a conta (select_account)', () => {
    const config = buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS })
    type Auth = { params?: Record<string, string> }
    const provider = (config.providers as Array<{ id?: string; authorization?: Auth; options?: { id?: string; authorization?: Auth } }>).find((item) => (item.options?.id ?? item.id) === 'google')
    expect(provider?.options?.authorization?.params?.prompt ?? provider?.authorization?.params?.prompt).toBe('select_account')
  })

  it('ZC-71: sessão com a versão antiga (outro "Sair") deixa de valer; a atual continua', async () => {
    const jwt = buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS }).callbacks!.jwt! as unknown as (a: unknown) => Promise<unknown>
    await expect(jwt({ token: { id: USER_ID, sv: 1 } })).resolves.toBeNull()
    await expect(jwt({ token: { id: USER_ID, sv: 2 } })).resolves.toEqual({ id: USER_ID, sv: 2 })
  })

  it('ZC-71: sair encerra todas as sessões da conta (sessionVersion + 1, só se a versão do token ainda vale)', async () => {
    const config = buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS })
    await (config.events!.signOut as unknown as (m: unknown) => Promise<void>)({ token: { id: USER_ID, sv: 2 } })
    expect(mocks.updateOne).toHaveBeenCalledWith({ authId: USER_ID, sessionVersion: 2 }, { $inc: { sessionVersion: 1 } })
  })

  it('ZC-71: conta de antes da mudança (sem sessionVersion, token com sv 0) também encerra as outras sessões', async () => {
    const config = buildAuthConfig({ emailPassword: true, google: null, session: DEFAULT_SESSION_DURATIONS })
    const signOut = config.events!.signOut as unknown as (m: unknown) => Promise<void>
    await signOut({ token: { id: USER_ID, sv: 0 } })
    await signOut({ token: { id: USER_ID } })
    for (const call of mocks.updateOne.mock.calls) expect(call).toEqual([{ authId: USER_ID, sessionVersion: { $in: [0, null] } }, { $inc: { sessionVersion: 1 } }])
    expect(mocks.updateOne).toHaveBeenCalledTimes(2)
  })

  it('ZC-71: e-mail já vinculado a outra conta Google volta à entrada com o motivo', async () => {
    const config = buildAuthConfig({ emailPassword: true, google, session: DEFAULT_SESSION_DURATIONS })
    mocks.google.mockResolvedValueOnce({ status: 'linked-elsewhere' })
    await expect(googleSignIn(config)).resolves.toBe('/sign-in?error=GoogleLinkedElsewhere')
  })
})
