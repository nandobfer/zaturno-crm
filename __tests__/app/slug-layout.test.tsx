import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getCompanyContext: vi.fn(), notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))

vi.mock('next/navigation', () => ({ notFound: mocks.notFound }))
vi.mock('@/lib/auth/server', () => ({ getCompanyContext: mocks.getCompanyContext }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: vi.fn(async () => null) }))
vi.mock('@/features/users/services/me-service', () => ({ touchLastCompany: vi.fn() }))
vi.mock('@/features/layout/components/CompanyShell', () => ({ CompanyShell: () => null }))

import CompanyLayout from '@/app/[slug]/layout'
import { companyCtx } from '../helpers/auth'

const render = (slug: string) => CompanyLayout({ children: null, params: Promise.resolve({ slug }) })

beforeEach(() => vi.clearAllMocks())

describe('layout de /[slug]', () => {
  it('slug inexistente, empresa inativa ou sem vínculo → mesma 404 genérica', async () => {
    mocks.getCompanyContext.mockResolvedValue(null)
    await expect(render('nao-existe')).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(render('inativa')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('slug reservado nunca é tratado como empresa', async () => {
    await expect(render('cadastros')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.getCompanyContext).not.toHaveBeenCalled()
  })

  it('com acesso, aplica o tema da empresa (cores do cadastro)', async () => {
    mocks.getCompanyContext.mockResolvedValue(companyCtx(['vendedor']))
    const element = (await render('acme')) as { props: { 'data-brand': string; style: Record<string, string>; children: unknown[] } }
    expect(element.props['data-brand']).toBe('empresa')
    expect(element.props.style['--sp-brand-bold-light']).toMatch(/^#[0-9A-F]{6}$/)
  })

  it('regressão: o tema também vai para o :root (diálogos/popovers/toasts no <body>)', async () => {
    const ctx = companyCtx(['vendedor'])
    mocks.getCompanyContext.mockResolvedValue({ ...ctx, company: { ...ctx.company, cores: { primaria: '#16A34A' } } })
    const element = (await render('acme')) as { props: { children: Array<{ type?: unknown; props?: { children?: string } }> } }
    const style = element.props.children.find((child) => child?.type === 'style')
    expect(style?.props?.children).toContain(':root[data-brand] {')
    expect(style?.props?.children).toContain('--sp-brand-bold-light:')
  })
})
