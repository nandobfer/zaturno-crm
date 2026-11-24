/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { TaskDto } from '@/features/tasks/types'
import type { TaskRowActions } from '@/features/tasks/components/TaskActionsMenu'

vi.mock('framer-motion', () => framerMotionMock())
// Menu "…" sempre aberto: o teste olha os itens, não a abertura do Radix.
vi.mock('@/components/ui/dropdown-menu', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>
  return {
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: Pass,
    DropdownMenuSub: Pass,
    DropdownMenuSubTrigger: Pass,
    DropdownMenuSubContent: Pass,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({ children, onSelect }: { children?: React.ReactNode; onSelect?: () => void }) => (
      <button type="button" role="menuitem" onClick={() => onSelect?.()}>
        {children}
      </button>
    ),
  }
})

import { TaskList } from '@/features/tasks/components/TaskList'

const task = (overrides: Partial<TaskDto>): TaskDto => ({
  id: 't1', titulo: 'Ligar', clientId: 'c1', clientNome: 'Fazenda', leadId: null, prazo: '2099-01-10', status: 'aberta', responsavelId: 'u1', responsavelNome: 'Ana',
  motivoCancelamento: null, concluidaEm: null, criadaEm: '2026-10-01T00:00:00.000Z', historico: [], ...overrides,
})

const actions = (): TaskRowActions => ({ onComplete: vi.fn(), onReopen: vi.fn(), onPostpone: vi.fn(), onCancel: vi.fn(), onHistory: vi.fn() })

function renderList(items: TaskDto[], { grouped = true, rowActions = actions() } = {}) {
  render(
    <TaskList items={items} actions={rowActions} showResponsible={false} grouped={grouped} grupos={{ atrasada: 0, aberta: 1, concluida: 5, cancelada: 1 }} hasMore={false} isFetchingMore={false} onLoadMore={() => {}} />,
  )
  return rowActions
}

afterEach(() => cleanup())

describe('Tarefas: lista (ZC-40)', () => {
  it('cabeçalho: cada título é uma célula própria da grade, sem o "sr-only" solto empurrando as colunas', () => {
    renderList([task({})])
    const cells = Array.from(screen.getByTestId('task-list-header').children)
    expect(cells.map((cell) => cell.textContent)).toEqual(['Concluir', 'Tarefa', 'Prazo', 'Status', 'Ações'])
    for (const cell of cells) expect(cell.classList.contains('sr-only')).toBe(false)
  })

  it('a bolinha da concluída continua clicável e reabre; a da aberta conclui; a da cancelada fica desabilitada', () => {
    const rowActions = renderList([task({ id: 'a', titulo: 'Aberta' }), task({ id: 'd', titulo: 'Feita', status: 'concluida' }), task({ id: 'x', titulo: 'Cancelada', status: 'cancelada' })])
    const reopen = screen.getByRole('button', { name: 'Marcar Feita como não concluída' })
    expect(reopen.hasAttribute('disabled')).toBe(false)
    expect(reopen.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(reopen)
    expect(rowActions.onReopen).toHaveBeenCalledWith(expect.objectContaining({ id: 'd' }))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir Aberta' }))
    expect(rowActions.onComplete).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
    expect(screen.getByRole('button', { name: 'Concluir Cancelada' }).hasAttribute('disabled')).toBe(true)
  })

  it('o menu "…" da concluída oferece Reabrir', () => {
    const rowActions = renderList([task({ id: 'd', status: 'concluida' })])
    fireEvent.click(screen.getByRole('menuitem', { name: /Reabrir/ }))
    expect(rowActions.onReopen).toHaveBeenCalledWith(expect.objectContaining({ id: 'd' }))
    expect(screen.queryByRole('menuitem', { name: /Concluir/ })).toBeNull()
  })

  it('divisores por situação com o total do filtro; sem agrupar, nenhum divisor', () => {
    renderList([task({ id: 'd', status: 'concluida' }), task({ id: 'a' })])
    const separators = screen.getAllByRole('separator')
    expect(separators.map((separator) => separator.getAttribute('aria-label'))).toEqual(['Pendentes: 1', 'Concluídas: 5'])
    expect(within(screen.getByTestId('task-group-concluida')).getByText('5')).toBeTruthy()
    cleanup()
    renderList([task({ id: 'd', status: 'concluida' })], { grouped: false })
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
  })
})
