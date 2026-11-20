/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('framer-motion', async () => (await import('../helpers/framer-motion')).framerMotionMock())

import { IconGridPicker } from '@/components/crm/icon-grid-picker'
import { SortableList } from '@/components/crm/sortable-list'

afterEach(cleanup)

const OPTIONS = [
  { name: 'house' as const, label: 'Início' },
  { name: 'users' as const, label: 'Equipe' },
  { name: 'tag' as const, label: 'Ofertas' },
]

describe('IconGridPicker', () => {
  it('cada ícone tem o nome em português (leitor de tela e dica) e a escolha atual fica marcada', () => {
    render(<IconGridPicker label="Ícone" options={OPTIONS} value="users" onChange={() => {}} />)
    const equipe = screen.getByRole('radio', { name: 'Equipe' })
    expect(equipe.getAttribute('aria-checked')).toBe('true')
    expect(equipe.getAttribute('title')).toBe('Equipe')
    expect(screen.getByRole('radio', { name: 'Início' }).getAttribute('aria-checked')).toBe('false')
  })

  it('clicar escolhe; setas movem a escolha; o erro aparece abaixo', () => {
    const onChange = vi.fn()
    render(<IconGridPicker label="Ícone" options={OPTIONS} value="house" onChange={onChange} error="Escolha o ícone." isRequired />)
    fireEvent.click(screen.getByRole('radio', { name: 'Ofertas' }))
    expect(onChange).toHaveBeenLastCalledWith('tag')
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Início' }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('users')
    expect(screen.getByText('Escolha o ícone.')).toBeTruthy()
  })
})

describe('SortableList', () => {
  const items = [{ id: 'a', nome: 'Primeiro' }, { id: 'b', nome: 'Segundo' }]
  const renderList = (disabled = false, handleTooltip?: string) =>
    render(
      <SortableList
        items={items}
        getId={(item) => item.id}
        onReorder={() => {}}
        label="Itens"
        disabled={disabled}
        handleLabel={(item) => `Arrastar ${item.nome}`}
        handleTooltip={handleTooltip}
        renderItem={(item, drag) => (
          <div>
            {drag.handle}
            {item.nome}
          </div>
        )}
      />,
    )

  it('renderiza os itens em ordem, cada um com a alça nomeada', () => {
    renderList()
    expect(screen.getByRole('list', { name: 'Itens' }).textContent).toBe('PrimeiroSegundo')
    expect((screen.getByRole('button', { name: 'Arrastar Primeiro' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('desligada, as alças ficam inertes', () => {
    renderList(true)
    expect((screen.getByRole('button', { name: 'Arrastar Segundo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sem `handleTooltip` a alça não tem dica (uso anterior preservado)', async () => {
    renderList()
    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => screen.getByRole('button', { name: 'Arrastar Primeiro' }).focus())
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerDown(document)
  })

  it('com `handleTooltip` a alça habilitada mostra a dica; desligada não mostra', async () => {
    renderList(false, 'Arraste pela alça para mudar a ordem.')
    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => screen.getByRole('button', { name: 'Arrastar Primeiro' }).focus())
    expect(screen.getByRole('tooltip').textContent).toBe('Arraste pela alça para mudar a ordem.')
    fireEvent.pointerDown(document)
    cleanup()

    renderList(true, 'Arraste pela alça para mudar a ordem.')
    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => screen.getByRole('button', { name: 'Arrastar Primeiro' }).focus())
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerDown(document)
  })
})
