/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { SearchPicker } from '@/components/crm/search-picker'

interface Fruit {
  id: string
  nome: string
}
const FRUITS: Fruit[] = [
  { id: 'a', nome: 'Abacaxi' },
  { id: 'b', nome: 'Banana' },
  { id: 'c', nome: 'Caju' },
]

afterEach(() => cleanup())

function renderPicker(onPick = vi.fn(), disabledIds: string[] = []) {
  render(
    <SearchPicker<Fruit>
      trigger={<button type="button">Escolher fruta</button>}
      items={FRUITS}
      getKey={(fruit) => fruit.id}
      renderItem={(fruit) => <span>{fruit.nome}</span>}
      onPick={onPick}
      searchKeys={['nome']}
      disabledReason={(fruit) => (disabledIds.includes(fruit.id) ? 'Já escolhida' : false)}
      searchLabel="Buscar fruta"
      listLabel="Frutas"
      emptyText="Nenhuma fruta"
      emptySearchText="Nenhuma fruta encontrada"
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Escolher fruta' }))
  return onPick
}

describe('SearchPicker', () => {
  it('busca local tolera erro de digitação e mostra estado vazio sem resultado', () => {
    renderPicker()
    fireEvent.change(screen.getByLabelText('Buscar fruta'), { target: { value: 'banaan' } })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Banana'])
    fireEvent.change(screen.getByLabelText('Buscar fruta'), { target: { value: 'zzzzzz' } })
    expect(screen.getByText('Nenhuma fruta encontrada')).toBeTruthy()
  })

  it('↑/↓ e Enter escolhem a opção ativa e fecham a busca', () => {
    const onPick = renderPicker()
    const input = screen.getByLabelText('Buscar fruta')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(FRUITS[1])
    expect(screen.queryByLabelText('Buscar fruta')).toBeNull()
  })

  it('opção bloqueada mostra o motivo e não pode ser escolhida', () => {
    const onPick = renderPicker(vi.fn(), ['a'])
    const blocked = screen.getAllByRole('option')[0]
    expect(blocked.getAttribute('title')).toBe('Já escolhida')
    expect(blocked.hasAttribute('disabled')).toBe(true)
    fireEvent.click(blocked)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('com groupOf, mostra o título de cada grupo antes dos itens e esconde o grupo sem resultado', () => {
    const group = (fruit: Fruit) => (fruit.id === 'b' ? 'Tropicais' : 'Nativas')
    render(
      <SearchPicker<Fruit>
        trigger={<button type="button">Escolher fruta</button>}
        items={FRUITS}
        getKey={(fruit) => fruit.id}
        renderItem={(fruit) => <span>{fruit.nome}</span>}
        onPick={vi.fn()}
        searchKeys={['nome']}
        groupOf={group}
        searchLabel="Buscar fruta"
        listLabel="Frutas"
        emptyText="Nenhuma fruta"
        emptySearchText="Nenhuma fruta encontrada"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Escolher fruta' }))
    const list = screen.getByRole('listbox')
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Nativas', 'Abacaxi', 'Caju', 'Tropicais', 'Banana'])
    // As setas só andam pelas opções (os títulos não são opções).
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Abacaxi', 'Caju', 'Banana'])
    fireEvent.change(screen.getByLabelText('Buscar fruta'), { target: { value: 'banana' } })
    expect(screen.queryByText('Nativas')).toBeNull()
    expect(screen.getByText('Tropicais')).toBeTruthy()
  })
})
