/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { IconButton } from '@/components/zaturno/button'
import { Modal } from '@/components/zaturno/modal'

afterEach(cleanup)

describe('dica do DS só com mouse ou teclado (#191)', () => {
  it('foco movido pelo sistema não abre a dica do botão', async () => {
    render(<IconButton icon="eye" label="Visualizar" />)
    await act(async () => screen.getByRole('button', { name: 'Visualizar' }).focus())
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('foco vindo do teclado (Tab) continua mostrando a dica', async () => {
    render(<IconButton icon="eye" label="Visualizar" />)
    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => screen.getByRole('button', { name: 'Visualizar' }).focus())
    expect(screen.getByRole('tooltip').textContent).toBe('Visualizar')
    fireEvent.pointerDown(document)
  })

  it('modal sem campos abre com o foco no painel, não no X (a dica do Fechar não aparece sozinha)', async () => {
    render(
      <Modal open title="Detalhes do registro">
        <p>conteúdo</p>
      </Modal>,
    )
    await act(async () => {})
    expect(document.activeElement?.getAttribute('role')).toBe('dialog')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('modal com campo abre com o foco no primeiro campo', async () => {
    render(
      <Modal open title="Nova filial">
        <input aria-label="Nome" />
      </Modal>,
    )
    await act(async () => {})
    expect(document.activeElement).toBe(screen.getByLabelText('Nome'))
  })
})
