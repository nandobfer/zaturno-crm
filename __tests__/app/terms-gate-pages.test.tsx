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

import Inicio from '@/app/inicio/page'
import CompanyLayout from '@/app/[slug]/layout'
import AdminLayout from '@/app/(admin)/administracao/layout'
import ProfileLayout from '@/app/(profile)/perfil/layout'
import LearningLayout from '@/app/(learning)/aprender/layout'
import { TermsAcceptanceScreen } from '@/features/legal/components/TermsAcceptanceScreen'
import { isTermsAcceptancePending } from '@/lib/auth/terms'
import { companyCtx } from '../helpers/auth'

const auth = { user: { nome: 'Ana' }, canAny: () => true, roles: [] }
const typeOf = async (element: unknown) => ((await element) as { type: unknown }).type

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: auth })
  vi.mocked(isTermsAcceptancePending).mockResolvedValue(true)
})

describe('aceite obrigatório nas telas do app (ZC-9)', () => {
  it('início do app, administração, "Meu perfil" e Aprender mostram só o aceite enquanto ele estiver pendente', async () => {
    expect(await typeOf(Inicio())).toBe(TermsAcceptanceScreen)
    for (const Layout of [AdminLayout, ProfileLayout, LearningLayout]) expect(await typeOf(Layout({ children: 'conteúdo' }))).toBe(TermsAcceptanceScreen)
    expect(isTermsAcceptancePending).toHaveBeenCalledWith(auth)
  })

  it('área da empresa: a 404 genérica vem antes do aceite; com acesso, o aceite no lugar do CRM', async () => {
    mocks.getCompanyContext.mockResolvedValue(null)
    await expect(CompanyLayout({ children: null, params: Promise.resolve({ slug: 'nao-existe' }) })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(isTermsAcceptancePending).not.toHaveBeenCalled()
    mocks.getCompanyContext.mockResolvedValue(companyCtx(['vendedor']))
    expect(await typeOf(CompanyLayout({ children: null, params: Promise.resolve({ slug: 'acme' }) }))).toBe(TermsAcceptanceScreen)
  })

  it('sem sessão continua indo ao login e sem perfil ativo continua no "Acesso não liberado" (o aceite não entra antes)', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(Inicio()).rejects.toThrow('NEXT_REDIRECT:/sign-in')
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    expect(await typeOf(Inicio())).not.toBe(TermsAcceptanceScreen)
    expect(isTermsAcceptancePending).not.toHaveBeenCalled()
  })

  it('aceite em dia: o conteúdo de sempre', async () => {
    vi.mocked(isTermsAcceptancePending).mockResolvedValue(false)
    expect(await typeOf(AdminLayout({ children: 'conteúdo' }))).not.toBe(TermsAcceptanceScreen)
  })
})
