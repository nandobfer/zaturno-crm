/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { toRoleLike } from '@nandobfer/perfix'
import { makeRoleRow } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({ roles: { current: [] as unknown[] }, wide: { current: true as boolean | null } }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/api', () => ({ default: {}, api: {}, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: () => true, cargos: [toRoleLike(makeRoleRow('admin'))] }),
}))
vi.mock('@/features/roles/hooks/useRoles', () => ({
  useRoles: () => ({ roles: mocks.roles.current, isLoading: false, error: null, refetch: vi.fn(), reorderRoles: { mutate: vi.fn() } }),
}))
vi.mock('@/features/roles/components/RoleDeleteDialog', () => ({ RoleDeleteDialog: () => null }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => mocks.wide.current }))

import { RoleList } from '@/features/roles/components/RoleList'
import { filterRolesByScope, NO_SCOPE_FILTER } from '@/features/roles/utils/role-filters'

const row = (slug: string, id: string) => ({ ...makeRoleRow(slug, { _id: id }), usuariosCount: 0 })

function rowOf(nome: string) {
  return screen.getAllByRole('row').find((tr) => within(tr).queryByText(nome))!
}

beforeEach(() => {
  window.history.replaceState(null, '', '/administracao/perfis')
  mocks.wide.current = true
  mocks.roles.current = [
    row('admin', 'a00000000000000000000001'),
    row('diretoria', 'a00000000000000000000002'),
    row('vendedor', 'a00000000000000000000004'),
  ]
})

afterEach(cleanup)

describe('RoleList — coluna Escopos', () => {
  it('cabeçalho tem Escopos; Vendedor lista Empresa, Filial e Carteira na ordem; Administrador "Sem restrição"', () => {
    render(<RoleList />)
    expect(screen.getByRole('columnheader', { name: 'Escopos' })).toBeTruthy()

    const vendedor = rowOf('Vendedor').textContent ?? ''
    expect(vendedor.indexOf('Empresa')).toBeLessThan(vendedor.indexOf('Filial'))
    expect(vendedor.indexOf('Filial')).toBeLessThan(vendedor.indexOf('Carteira'))
    expect(within(rowOf('Administrador')).getByText('Sem restrição')).toBeTruthy()
  })

  it('filtro Escopos na URL mostra só os perfis que restringem o escopo', () => {
    window.history.replaceState(null, '', '/administracao/perfis?escopos=filial')
    render(<RoleList />)
    expect(screen.queryByText('Vendedor')).toBeTruthy()
    expect(screen.queryByText('Diretoria')).toBeNull()
    expect(screen.queryByText('Administrador')).toBeNull()
  })
})

describe('RoleList — celular (ZC-57)', () => {
  it('abaixo de 768 px vira cards na ordem da hierarquia, com a alça de reordenar e as ações', () => {
    mocks.wide.current = false
    render(<RoleList />)
    expect(screen.queryByRole('table')).toBeNull()
    const cards = screen.getAllByTestId('role-card')
    expect(cards.map((card) => (card.textContent?.includes('Administrador') ? 'admin' : card.textContent?.includes('Diretoria') ? 'diretoria' : 'vendedor'))).toEqual(['admin', 'diretoria', 'vendedor'])
    const vendedor = cards[2]!
    expect(within(vendedor).getByRole('button', { name: 'Reordenar Vendedor' }).classList.contains('touch-none')).toBe(true)
    expect(within(vendedor).getByText('Carteira')).toBeTruthy()
    expect(within(vendedor).getByRole('button', { name: /Editar/ })).toBeTruthy()
  })

  it('enquanto a largura não é conhecida (hidratação), não desenha tabela nem cards', () => {
    mocks.wide.current = null
    render(<RoleList />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryAllByTestId('role-card')).toHaveLength(0)
  })
})

describe('filterRolesByScope', () => {
  const roles = [{ escopos: [] }, { escopos: ['empresa'] }, { escopos: ['empresa', 'filial', 'carteira'] }]

  it('sem seleção devolve todos; OR entre escopos marcados', () => {
    expect(filterRolesByScope(roles, [])).toHaveLength(3)
    expect(filterRolesByScope(roles, ['carteira'])).toEqual([roles[2]])
    expect(filterRolesByScope(roles, ['empresa'])).toEqual([roles[1], roles[2]])
  })

  it('"Sem restrição" pega só perfis sem escopo e combina com os demais', () => {
    expect(filterRolesByScope(roles, [NO_SCOPE_FILTER])).toEqual([roles[0]])
    expect(filterRolesByScope(roles, [NO_SCOPE_FILTER, 'carteira'])).toEqual([roles[0], roles[2]])
  })
})
