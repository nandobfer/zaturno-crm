import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * "Esqueci minha senha" (ZC-78): as páginas repassam a disponibilidade e os textos lidos do módulo Autenticação — a
 * entrada esconde o link quando a recuperação está indisponível, e as duas páginas do fluxo recebem os settings (e o
 * token do link).
 */

const mocks = vi.hoisted(() => ({ settings: vi.fn(), invite: vi.fn() }))

vi.mock('@/features/auth/services/password-reset-service', () => ({ getPasswordResetSettings: mocks.settings, getInviteSettings: mocks.invite }))
vi.mock('@/features/auth/services/auth-integration', () => ({ getSignInMethods: async () => ({ emailPassword: true, google: false }) }))
vi.mock('@/features/auth/services/signup-settings', () => ({ isPasswordSignupAvailable: async () => false }))
vi.mock('@/features/auth/components/AuthLayout', () => ({ AuthLayout: ({ children }: { children: unknown }) => children }))
vi.mock('@/features/auth/components/SignInForm', () => ({ SignInForm: () => null }))
vi.mock('@/features/auth/components/PasswordResetScreens', () => ({ ForgotPasswordScreen: () => null, ResetPasswordScreen: () => null, AcceptInviteScreen: () => null }))

import SignInPage from '@/app/(auth)/sign-in/[[...sign-in]]/page'
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page'
import ResetPasswordPage, { metadata as resetMetadata } from '@/app/(auth)/reset-password/page'
import AcceptInvitePage, { metadata as inviteMetadata } from '@/app/(auth)/accept-invite/page'

type Props = Record<string, unknown>
const child = (element: ReactElement) => (element.props as { children: ReactElement }).children.props as Props
const settings = (available: boolean) => ({ available, reason: available ? null : 'smtp-missing', passwordMinLength: 8, texts: { requestTitle: 'Recuperar acesso' } })

beforeEach(() => {
  mocks.settings.mockReset()
  mocks.invite.mockReset()
})

describe('páginas do "Esqueci minha senha"', () => {
  it('/sign-in: o link "Esqueci minha senha" acompanha a disponibilidade do módulo', async () => {
    mocks.settings.mockResolvedValue(settings(false))
    expect(child(await SignInPage({ searchParams: Promise.resolve({}) })).passwordResetEnabled).toBe(false)
    mocks.settings.mockResolvedValue(settings(true))
    expect(child(await SignInPage({ searchParams: Promise.resolve({}) })).passwordResetEnabled).toBe(true)
  })

  it('/forgot-password: recebe os settings do módulo', async () => {
    const value = settings(true)
    mocks.settings.mockResolvedValue(value)
    expect(child(await ForgotPasswordPage()).settings).toBe(value)
  })

  it('/reset-password: recebe os settings e o token do link (sem token, null); sem Referer nem indexação', async () => {
    const value = settings(true)
    mocks.settings.mockResolvedValue(value)
    expect(child(await ResetPasswordPage({ searchParams: Promise.resolve({ token: ' abc ' }) }))).toMatchObject({ settings: value, token: 'abc' })
    expect(child(await ResetPasswordPage({ searchParams: Promise.resolve({}) })).token).toBeNull()
    expect(resetMetadata).toMatchObject({ referrer: 'no-referrer', robots: { index: false, follow: false } })
  })
})

describe('página do convite por e-mail (ZC-82)', () => {
  it('/accept-invite: recebe os settings do convite e o token do link (sem token, null); sem Referer nem indexação', async () => {
    const value = { acceptable: true, passwordMinLength: 8, texts: { formTitle: 'Defina sua senha' } }
    mocks.invite.mockResolvedValue(value)
    expect(child(await AcceptInvitePage({ searchParams: Promise.resolve({ token: [' tok ', 'outro'] }) }))).toMatchObject({ settings: value, token: 'tok' })
    expect(child(await AcceptInvitePage({ searchParams: Promise.resolve({}) })).token).toBeNull()
    expect(inviteMetadata).toMatchObject({ referrer: 'no-referrer', robots: { index: false, follow: false } })
  })
})
