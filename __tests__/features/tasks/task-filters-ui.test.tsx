/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { DEFAULT_TASK_FILTERS, useTaskFilters } from '@/features/tasks/hooks/useTaskFilters'
import { TASK_SITUATIONS } from '@/features/tasks/schemas'
import { TaskFilters } from '@/features/tasks/components/TaskFilters'

function Harness() {
  const { filters, setFilters, reset } = useTaskFilters(false)
  return <TaskFilters values={filters} onChange={setFilters} onClear={reset} total={3} canSeeTeam={false} members={[]} />
}

/** O `FilterGroup` (rótulo + controle) que envolve o elemento. */
const groupOf = (element: HTMLElement) => element.closest('[class*="max-md:basis-full"]') as HTMLElement

beforeEach(() => window.history.replaceState(null, '', '/acme/tarefas'))
afterEach(() => cleanup())

describe('Tarefas: filtro Situação (ZC-40)', () => {
  it('abre em Todas, com as opções na ordem Todas › Atrasadas › Pendentes › Concluídas › Canceladas', () => {
    expect(DEFAULT_TASK_FILTERS.situacao).toBe('todas')
    expect(TASK_SITUATIONS).toEqual(['todas', 'atrasadas', 'pendentes', 'concluidas', 'canceladas'])
    render(<Harness />)
    const options = screen.getAllByRole('radio')
    expect(options.map((option) => option.textContent)).toEqual(['Todas', 'Atrasadas', 'Pendentes', 'Concluídas', 'Canceladas'])
    expect(screen.getByRole('radio', { name: 'Todas' }).getAttribute('aria-checked')).toBe('true')
    expect(window.location.search).toBe('')
  })

  it('escolher uma situação filtra pela URL e Limpar volta para Todas', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: 'Atrasadas' }))
    expect(window.location.search).toContain('situacao=atrasadas')
    expect(screen.getByRole('radio', { name: 'Atrasadas' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(window.location.search).toBe('')
    expect(screen.getByRole('radio', { name: 'Todas' }).getAttribute('aria-checked')).toBe('true')
  })

  it('a busca é mais estreita que o padrão e a Situação nunca fica menor que as abas', () => {
    render(<Harness />)
    const search = groupOf(screen.getByLabelText('Busca'))
    expect(search.classList.contains('flex-1')).toBe(true)
    expect(search.classList.contains('flex-[2]')).toBe(false)
    const situation = groupOf(screen.getByRole('radiogroup', { name: 'Situação' }))
    expect(situation.classList.contains('sm:min-w-fit')).toBe(true)
    expect(situation.classList.contains('min-w-[320px]')).toBe(false)
    const tabs = screen.getByRole('radiogroup', { name: 'Situação' })
    expect(tabs.classList.contains('overflow-x-auto')).toBe(true)
    expect(tabs.classList.contains('whitespace-nowrap')).toBe(true)
  })
})
