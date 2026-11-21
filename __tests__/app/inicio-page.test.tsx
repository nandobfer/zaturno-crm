import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  listUserCompanies: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/users/services/me-service', () => ({ listUserCompanies: mocks.listUserCompanies }))
vi.mock('@/features/layout/components/GlobalShell', () => ({ GlobalShell: () => null }))
vi.mock('@/features/companies/components/hub/CompanyHub', () => ({ CompanyHub: () => null }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))
vi.mock('@/features/auth/components/NoCompanyAccess', () => ({ NoCompanyAccess: () => null }))

import Home from '@/app/inicio/page'
import { GlobalShell } from '@/features/layout/components/GlobalShell'
import { AccessNotGranted } from '@/features/auth/components/AccessNotGranted'
import { NoCompanyAccess } from '@/features/auth/components/NoCompanyAccess'

const company = (slug: string) => ({ id: slug, slug, nome: slug, logoUrl: null, corPrimaria: '#111111', filiais: [], ultimoAcesso: null })
const auth = { user: { nome: 'Ana Souza' }, canAny: () => false, roles: [] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: auth })
})

describe('início do app (/inicio)', () => {
  it('sem sessão, vai para o login', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(Home()).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })

  it('regressão: sessão sem perfil ativo mostra "Acesso não liberado" em vez de voltar ao login (loop)', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    const element = (await Home()) as { type: unknown }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(mocks.listUserCompanies).not.toHaveBeenCalled()
    expect(element.type).toBe(AccessNotGranted)
  })

  it('com uma empresa só, vai direto ao dashboard dela', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { ...auth, canAny: (keys: readonly string[]) => keys.includes('dashboard.view') } })
    mocks.listUserCompanies.mockResolvedValue([company('acme')])
    await expect(Home()).rejects.toThrow('NEXT_REDIRECT:/acme/dashboard')
  })

  it('regressão #225: com uma empresa só e sem nenhuma tela liberada, mostra o bloqueio em vez de ir e voltar', async () => {
    mocks.listUserCompanies.mockResolvedValue([company('acme')])
    const element = (await Home()) as { type: unknown }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(NoCompanyAccess)
  })

  it('regressão: com duas ou mais empresas, mostra a tela de seleção em vez de entrar na primeira', async () => {
    mocks.listUserCompanies.mockResolvedValue([company('acme'), company('beta')])
    const element = (await Home()) as { type: unknown; props: { companies: unknown[] } }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(GlobalShell)
    expect(element.props.companies).toHaveLength(2)
  })

  it('#12: administrador com uma empresa só fica no hub, sem redirecionar', async () => {
    const admin = { ...auth, canAny: (keys: readonly string[]) => keys.includes('companies.view') || keys.includes('dashboard.view') }
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: admin })
    mocks.listUserCompanies.mockResolvedValue([company('acme')])
    const element = (await Home()) as { type: unknown; props: { area: string; companies: unknown[] } }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(GlobalShell)
    expect(element.props.area).toBe('hub')
    expect(element.props.companies).toHaveLength(1)
  })

  it('#12: administrador sem nenhuma empresa vê o hub (vazio com "Criar a primeira empresa"), não o bloqueio', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { ...auth, canAny: (keys: readonly string[]) => keys.includes('users.view') } })
    mocks.listUserCompanies.mockResolvedValue([])
    const element = (await Home()) as { type: unknown }
    expect(element.type).toBe(GlobalShell)
  })

  it('sem empresas, mostra a tela de bloqueio (a administração fica no menu do usuário do cabeçalho)', async () => {
    mocks.listUserCompanies.mockResolvedValue([])
    const element = (await Home()) as { type: unknown; props: Record<string, unknown> }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(NoCompanyAccess)
    expect(element.props).toEqual({})
  })
})
