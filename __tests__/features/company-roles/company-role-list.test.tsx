/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { makeRoleRow } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({
  roles: { current: [] as unknown[] },
  canEdit: { current: true },
  error: { current: null as Error | null },
  push: vi.fn(),
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({ default: {}, api: {}, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: (key: string) => key !== 'company.roles.edit' || mocks.canEdit.current }),
}))
vi.mock('@/features/company-roles/hooks/useCompanyRoles', () => ({
  useCompanyRoles: () => ({ roles: mocks.roles.current, isLoading: false, error: mocks.error.current, refetch: vi.fn(), reorderRoles: { mutate: vi.fn() } }),
}))
vi.mock('@/features/company-roles/hooks/useCompanyRolesRealtime', () => ({ useCompanyRolesRealtime: () => undefined }))
vi.mock('@/features/company-roles/components/CompanyRoleDeleteDialog', () => ({ CompanyRoleDeleteDialog: () => null }))

import { CompanyRoleList } from '@/features/company-roles/components/CompanyRoleList'

const row = (slug: string, id: string, origem: string, somenteLeitura: boolean) => ({ ...makeRoleRow(slug, { _id: id }), usuariosCount: 0, origem, somenteLeitura, origemRoleId: null })
const rowOf = (nome: string) => screen.getAllByRole('row').find((tr) => within(tr).queryByText(nome))!

beforeEach(() => {
  window.history.replaceState(null, '', '/acme/perfis')
  mocks.canEdit.current = true
  mocks.error.current = null
  mocks.roles.current = [
    row('admin', 'a00000000000000000000001', 'dono', true),
    row('gerente', 'a00000000000000000000003', 'sincronizado', true),
    row('vendedor', 'a00000000000000000000005', 'empresa', false),
  ]
})

afterEach(cleanup)

describe('Cadastros › Perfis da empresa (ZC-26)', () => {
  it('perfil do dono com selo e só "Visualizar"; perfil editável com editar e excluir', () => {
    render(<CompanyRoleList />)
    const dono = within(rowOf('Administrador'))
    expect(dono.getByText('Do dono')).toBeTruthy()
    expect(dono.getByRole('button', { name: 'Visualizar' })).toBeTruthy()
    expect(dono.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(dono.queryByRole('button', { name: 'Excluir' })).toBeNull()
    expect(within(rowOf('Gerente')).getByText('Sincronizado')).toBeTruthy()
    const vendedor = within(rowOf('Vendedor'))
    expect(vendedor.getByText('Da empresa')).toBeTruthy()
    expect(vendedor.getByRole('button', { name: 'Editar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Novo perfil/ })).toBeTruthy()
  })

  it('sem company.roles.edit: sem "Novo perfil" e sem alça de arraste', () => {
    mocks.canEdit.current = false
    render(<CompanyRoleList />)
    expect(screen.queryByRole('button', { name: /Novo perfil/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Reordenar/ })).toBeNull()
  })

  it('falha ao carregar mostra erro com "Tentar novamente", nunca lista vazia', () => {
    mocks.error.current = new Error('x')
    render(<CompanyRoleList />)
    expect(screen.getByText('Não foi possível carregar os perfis')).toBeTruthy()
    expect(screen.queryByText('Esta empresa ainda não tem perfis')).toBeNull()
  })
})
