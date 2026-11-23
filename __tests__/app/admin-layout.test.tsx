import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  listUserCompanies: vi.fn(async () => [{ id: 'a', slug: 'acme', nome: 'Acme' }]),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/layout/components/GlobalShell', () => ({ GlobalShell: () => null }))
vi.mock('@/features/users/services/me-service', () => ({ listUserCompanies: mocks.listUserCompanies }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))

import AdminLayout from '@/app/(admin)/administracao/layout'
import { GlobalShell } from '@/features/layout/components/GlobalShell'
import { AccessNotGranted } from '@/features/auth/components/AccessNotGranted'

const children = 'conteúdo da administração'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('layout da administração (/administracao)', () => {
  it('sem sessão, vai para o login', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(AdminLayout({ children })).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })

  it('regressão: sessão sem perfil ativo mostra "Acesso não liberado" sem o shell nem as páginas', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    const element = (await AdminLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(AccessNotGranted)
    expect(element.props.children).toBeUndefined()
    expect(mocks.listUserCompanies).not.toHaveBeenCalled()
  })

  it('com perfil ativo, mostra o shell com as páginas', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { user: { nome: 'Ana' } } })
    const element = (await AdminLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(element.type).toBe(GlobalShell)
    expect(element.props.children).toBe(children)
    // Menu único (#12): a administração também mostra a seção Empresas.
    expect((element.props as { area?: string }).area).toBe('admin')
    expect((element.props as { companies?: unknown[] }).companies).toEqual([{ id: 'a', slug: 'acme', nome: 'Acme' }])
  })
})
