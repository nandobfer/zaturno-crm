/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CompanyUserDto } from '@/features/company-users/types'

const mocks = vi.hoisted(() => ({ unlink: vi.fn(), resend: vi.fn(), users: [] as unknown[], canEdit: true }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), usePathname: () => '/acme/usuarios', useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/features/cadastros/hooks/useUrlFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/cadastros/hooks/useUrlFilters')>()),
  useUrlFilters: (defaults: unknown) => [defaults, vi.fn(), vi.fn()],
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.canEdit, userId: 'me', isAdministrator: false }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ slug: 'acme', nome: 'Acme' }] } }) }))
vi.mock('@/features/company-users/hooks/useCompanyUsers', () => ({
  useCompanyUsers: () => ({ data: mocks.users, isLoading: false, isError: false }),
  useCompanyUsersRealtime: vi.fn(),
  useUnlinkCompanyUser: () => ({ mutate: mocks.unlink }),
  useResendCompanyUserInvite: () => ({ mutate: mocks.resend, isPending: false, variables: undefined }),
  useCompanyUserOptions: () => ({ data: { roles: [], branches: [], regions: [] }, isLoading: false }),
  useUpdateCompanyLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useLookupCompanyUser: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useLinkCompanyUser: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateCompanyUser: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

import { CompanyUserList } from '@/features/company-users/components/CompanyUserList'

const user = (overrides: Partial<CompanyUserDto>): CompanyUserDto => ({
  id: 'u1', nome: 'Ana', email: 'ana@x.com', ativo: true, fotoUrl: '', ultimoAcesso: null,
  cargos: [{ id: 'r1', nome: 'Vendedor', cor: 'azul' }], cargosGlobais: [], filiais: [], regionais: [],
  acessoTodasEmpresas: false, gerenciavel: true, aguardandoSenha: false, ...overrides,
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.canEdit = true
})

describe('Cadastros › Usuários (ZC-17)', () => {
  it('mostra os perfis nesta empresa e, sem perfil próprio, os que valem nela — sem o texto "(perfis globais)" (ZC-26)', () => {
    mocks.users = [user({}), user({ id: 'u2', nome: 'Bia', cargos: [], cargosGlobais: [{ id: 'r2', nome: 'Gerente', cor: 'verde' }] })]
    render(<CompanyUserList />)
    expect(screen.getByText('Vendedor')).toBeTruthy()
    const row = within(screen.getByText('Bia').closest('tr')!)
    expect(row.getByText('Gerente')).toBeTruthy()
    expect(row.queryByText('(perfis globais)')).toBeNull()
    expect(screen.queryByText(/perfis globais/)).toBeNull()
  })

  it('remover pede confirmação, avisa o acesso pelo perfil global e só então tira o vínculo', async () => {
    mocks.users = [user({ acessoTodasEmpresas: true })]
    render(<CompanyUserList />)
    fireEvent.click(screen.getByRole('button', { name: 'Remover vínculo' }))
    expect(await screen.findByText(/continuará acessando esta empresa/)).toBeTruthy()
    expect(mocks.unlink).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover vínculo' }).at(-1)!)
    await waitFor(() => expect(mocks.unlink).toHaveBeenCalledWith('u1'))
  })

  it('o próprio usuário e quem está acima não podem ser editados nem removidos', () => {
    mocks.users = [user({ id: 'me', nome: 'Eu' }), user({ id: 'u3', nome: 'Chefe', gerenciavel: false })]
    render(<CompanyUserList />)
    expect(screen.getAllByLabelText('Você não pode alterar o próprio vínculo com a empresa.').length).toBe(2)
    expect(screen.getAllByLabelText('Este usuário está acima do seu perfil.').length).toBe(2)
  })

  it('ZC-82: quem aguarda a senha do convite tem o selo e "Reenviar convite"; o próprio não reenvia', () => {
    mocks.users = [user({ id: 'u1', nome: 'Ana', aguardandoSenha: true }), user({ id: 'u2', nome: 'Bia' }), user({ id: 'me', nome: 'Eu', aguardandoSenha: true })]
    render(<CompanyUserList />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByText('Aguardando definir senha')).toBeTruthy()
    fireEvent.click(within(rows[0]!).getByRole('button', { name: 'Reenviar convite' }))
    expect(mocks.resend).toHaveBeenCalledWith('u1')
    expect(within(rows[1]!).queryByRole('button', { name: 'Reenviar convite' })).toBeNull()
    expect((within(rows[2]!).getByRole('button', { name: 'Reenviar convite' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sem company.users.edit: sem "Adicionar usuário" nem ações', () => {
    mocks.canEdit = false
    mocks.users = [user({})]
    render(<CompanyUserList />)
    expect(screen.queryByRole('button', { name: /Adicionar usuário/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remover vínculo' })).toBeNull()
  })
})
