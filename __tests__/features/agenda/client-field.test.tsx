/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { ClientField, type PickedClient } from '@/features/agenda/components/ClientField'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/clients/components/picker/ClientSearchPicker', () => ({
  ClientSearchPicker: ({ onPick }: { onPick: (client: { id: string; razaoSocial: string }) => void }) => (
    <button type="button" data-testid="busca-cliente" onClick={() => onPick({ id: 'c1', razaoSocial: 'Cliente da busca' })}>
      Buscar cliente
    </button>
  ),
}))

afterEach(() => cleanup())

/** Mesmo nome do print da issue #80. */
const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'

const picked = (nome: string): PickedClient => ({ id: 'c1', nome })

function renderField(props: Partial<React.ComponentProps<typeof ClientField>> = {}) {
  const onChange = vi.fn()
  render(<ClientField value={picked(LONG_NAME)} onChange={onChange} {...props} />)
  return { onChange }
}

describe('ClientField (nome longo não alarga o modal — issue #80)', () => {
  it('o nome longo fica cortado no próprio campo, com o nome completo no title', () => {
    renderField()
    const nome = screen.getByText(LONG_NAME)
    expect(nome.classList.contains('truncate')).toBe(true)
    expect(nome.getAttribute('title')).toBe(LONG_NAME)

    // A cadeia que impede o vazamento: o campo não exporta a largura do conteúdo e o nome pode encolher.
    const field = nome.closest('.contain-inline-size')
    expect(field).not.toBeNull()
    expect(field!.classList.contains('min-w-0')).toBe(true)
    expect(nome.parentElement!.classList.contains('min-w-0')).toBe(true)
    expect(nome.parentElement!.classList.contains('flex-1')).toBe(true)
  })

  it('o botão "Trocar" fica visível, não encolhe e limpa o cliente', () => {
    const { onChange } = renderField()
    const trocar = screen.getByRole('button', { name: 'Trocar' })
    expect(trocar.classList.contains('shrink-0')).toBe(true)
    fireEvent.click(trocar)
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('com o cliente fixo (locked), não há "Trocar" e o nome continua cortado', () => {
    renderField({ locked: true })
    expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull()
    expect(screen.getByText(LONG_NAME).classList.contains('truncate')).toBe(true)
  })

  it('sem cliente, a busca também fica dentro do campo que contém a largura', () => {
    render(<ClientField value={null} onChange={vi.fn()} />)
    const busca = screen.getByTestId('busca-cliente')
    const field = busca.closest('.contain-inline-size')
    expect(field).not.toBeNull()
    expect(field!.classList.contains('min-w-0')).toBe(true)
  })
})
