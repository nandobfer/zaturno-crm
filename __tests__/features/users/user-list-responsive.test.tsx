/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AdminUserDto } from '@/features/users/services/user-admin-service'

const mocks = vi.hoisted(() => ({ wide: { current: true as boolean | null }, users: [] as unknown[], dialog: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => '/administracao/usuarios', useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => mocks.wide.current }))
vi.mock('@/features/cadastros/hooks/useUrlFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/cadastros/hooks/useUrlFilters')>()),
  useUrlFilters: (defaults: unknown) => [defaults, vi.fn(), vi.fn()],
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true, userId: 'me' }) }))
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({
  useAdminUsers: () => ({ data: mocks.users, isLoading: false, isError: false, refetch: vi.fn() }),
  useDeleteUser: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/features/companies/hooks/useCompanies', () => ({ useCompanies: () => ({ data: [{ id: 'c1', nome: 'Acme' }] }) }))
vi.mock('@/features/users/components/UserFormDialog', () => ({ UserFormDialog: ({ open, user }: { open: boolean; user: AdminUserDto | null }) => (open ? <div data-testid="form">{user?.nome}</div> : null) }))
vi.mock('@/features/users/components/UserDeleteDialog', () => ({ UserDeleteDialog: () => null }))
vi.mock('@/features/users/components/UserFilters', () => ({ UserFilters: () => null }))

import { UserList } from '@/features/users/components/UserList'

const user = (over: Partial<AdminUserDto>): AdminUserDto => ({
  id: 'u1', nome: 'Ana Souza', email: 'ana@acme.com', ativo: true, telefone: '', cargos: [{ id: 'r1', nome: 'Vendedor', cor: 'azul' }],
  empresas: [{ companyId: 'c1', filiais: [], regionais: [] }], cargosPorEmpresa: [], acessoTodasEmpresas: false, ultimoAcesso: null, fotoUrl: '', gerenciavel: true, ...over,
})

beforeEach(() => {
  mocks.wide.current = true
  mocks.users = [user({}), user({ id: 'me', nome: 'Eu Mesmo', email: 'eu@acme.com' }), user({ id: 'u3', nome: 'Chefe', gerenciavel: false, acessoTodasEmpresas: true })]
})
afterEach(cleanup)

describe('Usuários: tabela no computador, cards no celular (ZC-57)', () => {
  it('a partir de 768 px continua a tabela', () => {
    render(<UserList />)
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.queryAllByTestId('user-card')).toHaveLength(0)
  })

  it('abaixo de 768 px mostra cards com nome, e-mail, situação, perfis e empresas, sem tabela', () => {
    mocks.wide.current = false
    render(<UserList />)
    expect(screen.queryByRole('table')).toBeNull()
    const [ana, , chefe] = screen.getAllByTestId('user-card')
    expect(within(ana!).getByText('Ana Souza')).toBeTruthy()
    expect(within(ana!).getByText('ana@acme.com')).toBeTruthy()
    expect(within(ana!).getByText('Vendedor')).toBeTruthy()
    expect(ana!.textContent).toContain('Acme')
    expect(chefe!.textContent).toContain('Todas (pelo perfil)')
  })

  it('nos cards, Editar e Excluir têm os mesmos bloqueios da tabela', () => {
    mocks.wide.current = false
    render(<UserList />)
    const [ana, eu, chefe] = screen.getAllByTestId('user-card')
    const blocked = (el: HTMLElement) => el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'
    expect(blocked(within(eu!).getByRole('button', { name: 'Excluir' }))).toBe(true)
    expect(blocked(within(chefe!).getByRole('button', { name: 'Editar' }))).toBe(true)
    fireEvent.click(within(ana!).getByRole('button', { name: 'Editar' }))
    expect(screen.getByTestId('form').textContent).toBe('Ana Souza')
  })

  it('enquanto a largura não é conhecida (hidratação), fica no esqueleto', () => {
    mocks.wide.current = null
    render(<UserList />)
    expect(screen.queryByText('Ana Souza')).toBeNull()
    expect(screen.queryAllByTestId('user-card')).toHaveLength(0)
  })
})
