/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { UnsavedChangesDialog } from '@/components/feedback/UnsavedChangesDialog'

afterEach(() => cleanup())

describe('UnsavedChangesDialog', () => {
  it('sem salvar: título, texto e os botões Descartar e Continuar editando', () => {
    const onContinue = vi.fn()
    const onDiscard = vi.fn()
    render(<UnsavedChangesDialog open onContinue={onContinue} onDiscard={onDiscard} />)
    expect(screen.getByText('Descartar as alterações?')).toBeTruthy()
    expect(screen.getByText('O que você preencheu será perdido.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onDiscard).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(onContinue).toHaveBeenCalled()
  })

  it('com salvar: terceiro botão com o rótulo da tela, conteúdo extra e bloqueio enquanto salva', () => {
    const onSave = vi.fn()
    const { rerender } = render(
      <UnsavedChangesDialog open onContinue={vi.fn()} onDiscard={vi.fn()} onSave={onSave} saveLabel="Salvar rascunho e sair">
        <p>Campo extra</p>
      </UnsavedChangesDialog>,
    )
    expect(screen.getByText('Campo extra')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho e sair' }))
    expect(onSave).toHaveBeenCalled()

    rerender(<UnsavedChangesDialog open onContinue={vi.fn()} onDiscard={vi.fn()} onSave={onSave} saving />)
    for (const name of ['Salvar e continuar', 'Descartar', 'Continuar editando']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true)
    }
  })
})
