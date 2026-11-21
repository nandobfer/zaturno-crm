import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  getCompanyContext: vi.fn(),
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
  redirect: vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`) }),
}))

vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry, getCompanyContext: mocks.getCompanyContext }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: vi.fn(async () => null) }))
vi.mock('@/features/users/services/me-service', () => ({ touchLastCompany: vi.fn(), listUserCompanies: vi.fn(async () => []) }))
vi.mock('@/features/layout/components/CompanyShell', () => ({ CompanyShell: () => null }))
vi.mock('@/features/layout/components/GlobalShell', () => ({ GlobalShell: () => null }))
vi.mock('@/features/learning/components/student/LearningShell', () => ({ LearningShell: () => null }))
vi.mock('@/features/companies/components/hub/CompanyHub', () => ({ CompanyHub: () => null }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))
vi.mock('@/features/auth/components/NoCompanyAccess', () => ({ NoCompanyAccess: () => null }))
vi.mock('@/features/legal/components/TermsAcceptanceScreen', () => ({ TermsAcceptanceScreen: () => null }))
vi.mock('@/features/companies/components/onboarding/CompanySetupScreen', () => ({ CompanySetupScreen: () => null }))

import Inicio from '@/app/inicio/page'
import CompanyLayout from '@/app/[slug]/layout'
import AdminLayout from '@/app/(admin)/administracao/layout'
import ProfileLayout from '@/app/(profile)/perfil/layout'
import LearningLayout from '@/app/(learning)/aprender/layout'
import { TermsAcceptanceScreen } from '@/features/legal/components/TermsAcceptanceScreen'
import { CompanySetupScreen } from '@/features/companies/components/onboarding/CompanySetupScreen'
import { NoCompanyAccess } from '@/features/auth/components/NoCompanyAccess'
import { isTermsAcceptancePending } from '@/lib/auth/terms'
import { companyCtx } from '../helpers/auth'

const authWith = (empresaPendente?: boolean, canAny = true) => ({ user: { nome: 'Ana', empresaPendente }, canAny: () => canAny, roles: [] })
const typeOf = async (element: unknown) => ((await element) as { type: unknown }).type

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: authWith(true) })
  vi.mocked(isTermsAcceptancePending).mockResolvedValue(false)
})

describe('"Crie sua empresa" no lugar do app (ZC-11)', () => {
  it('início do app, administração, "Meu perfil" e Aprender mostram só a criação da empresa enquanto ela estiver pendente', async () => {
    expect(await typeOf(Inicio())).toBe(CompanySetupScreen)
    for (const Layout of [AdminLayout, ProfileLayout, LearningLayout]) expect(await typeOf(Layout({ children: 'conteúdo' }))).toBe(CompanySetupScreen)
  })

  it('os termos vêm antes: com o aceite pendente, a tela é a dos termos', async () => {
    vi.mocked(isTermsAcceptancePending).mockResolvedValue(true)
    expect(await typeOf(Inicio())).toBe(TermsAcceptanceScreen)
  })

  it('área da empresa: a 404 genérica vem antes; com a empresa resolvida, a criação no lugar do CRM', async () => {
    mocks.getCompanyContext.mockResolvedValue(null)
    await expect(CompanyLayout({ children: null, params: Promise.resolve({ slug: 'nao-existe' }) })).rejects.toThrow('NEXT_NOT_FOUND')
    const ctx = companyCtx(['vendedor'])
    mocks.getCompanyContext.mockResolvedValue({ ...ctx, auth: { ...ctx.auth, user: { ...ctx.auth.user, empresaPendente: true } } })
    expect(await typeOf(CompanyLayout({ children: null, params: Promise.resolve({ slug: 'acme' }) }))).toBe(CompanySetupScreen)
  })

  it('conta criada pelo administrador sem empresa (sem a marca): continua em "Nenhum CRM liberado"', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: authWith(false, false) })
    expect(await typeOf(Inicio())).toBe(NoCompanyAccess)
    expect(await typeOf(AdminLayout({ children: 'conteúdo' }))).not.toBe(CompanySetupScreen)
  })
})
