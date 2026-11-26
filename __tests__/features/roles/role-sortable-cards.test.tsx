/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { makeRoleRow } from '../../helpers/auth'
import type { IRole } from '@/features/roles/types'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())

import { RoleSortableCards } from '@/features/roles/components/RoleSortableCards'

afterEach(cleanup)

const roles = [
  { ...makeRoleRow('admin', { _id: 'a1' }), usuariosCount: 2 },
  { ...makeRoleRow('vendedor', { _id: 'a2' }), usuariosCount: 0 },
] as unknown as IRole[]

describe('RoleSortableCards — perfis no celular (ZC-57)', () => {
  it('perfil protegido mostra o cadeado no lugar da alça; os demais têm a alça de reordenar', () => {
    render(<RoleSortableCards roles={roles} mostrarOrdem podeReordenar={(role) => role._id !== 'a1'} onReorder={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const [admin, vendedor] = screen.getAllByTestId('role-card')
    expect(within(admin!).getByLabelText('Posição protegida de Administrador')).toBeTruthy()
    expect(within(admin!).queryByRole('button', { name: 'Reordenar Administrador' })).toBeNull()
    expect(within(vendedor!).getByRole('button', { name: 'Reordenar Vendedor' })).toBeTruthy()
  })

  it('mantém os bloqueios de excluir e chama editar do perfil certo', () => {
    const onEdit = vi.fn()
    render(<RoleSortableCards roles={roles} mostrarOrdem={false} podeReordenar={() => true} onReorder={vi.fn()} onEdit={onEdit} onDelete={vi.fn()} />)
    const [admin, vendedor] = screen.getAllByTestId('role-card')
    expect(within(admin!).queryByRole('button', { name: /Reordenar/ })).toBeNull()
    const excluirAdmin = within(admin!).getByRole('button', { name: /Excluir/ })
    expect(excluirAdmin.hasAttribute('disabled') || excluirAdmin.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(within(admin!).getByText('2')).toBeTruthy()
    fireEvent.click(within(vendedor!).getByRole('button', { name: /Editar/ }))
    expect(onEdit).toHaveBeenCalledWith(roles[1])
  })

  it('perfil só de leitura mostra apenas Visualizar', () => {
    render(<RoleSortableCards roles={roles} mostrarOrdem={false} podeReordenar={() => true} onReorder={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} isReadOnly={(role) => role._id === 'a1'} />)
    const [admin] = screen.getAllByTestId('role-card')
    expect(within(admin!).getByRole('button', { name: /Visualizar/ })).toBeTruthy()
    expect(within(admin!).queryByRole('button', { name: /Editar/ })).toBeNull()
  })
})
