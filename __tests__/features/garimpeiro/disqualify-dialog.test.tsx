/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), options: { data: undefined as unknown, isLoading: false } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/garimpeiro/hooks/useDisqualify', () => ({
  useDisqualifyOptions: () => mocks.options,
  useDisqualifyLead: () => ({ mutate: mocks.mutate, isPending: false }),
}))

import { DisqualifyDialog } from '@/features/garimpeiro/components/DisqualifyDialog'

const lead = { id: 'l1', nome: 'Padaria Sol' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.options = {
    isLoading: false,
    data: {
      acao: 'perdido',
      coluna: null,
      aviso: null,
      motivos: [
        { id: 'r1', texto: 'Rede de franquias com compra centralizada', barradas: 3 },
        { id: 'r2', texto: 'Atende só o governo', barradas: 1 },
      ],
    },
  }
})
afterEach(() => cleanup())

describe('Desqualificar (Agente Garimpeiro)', () => {
  it('escolhe um motivo cadastrado (com busca tolerante a erro de digitação)', async () => {
    render(<DisqualifyDialog lead={lead} onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Buscar motivo'), { target: { value: 'franqias' } })
    expect(screen.queryByText('Atende só o governo')).toBeNull()
    fireEvent.click(screen.getByLabelText('Rede de franquias com compra centralizada'))
    fireEvent.click(screen.getByRole('button', { name: 'Desqualificar' }))
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledWith({ leadId: 'l1', input: { motivoId: 'r1' } }, expect.anything()))
  })

  it('sem motivo escolhido não envia', async () => {
    render(<DisqualifyDialog lead={lead} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Desqualificar' }))
    await screen.findByText('Escolha um motivo')
    expect(mocks.mutate).not.toHaveBeenCalled()
  })

  it('sem motivos cadastrados, pede o texto do motivo novo', async () => {
    mocks.options = { isLoading: false, data: { acao: 'manter', coluna: null, aviso: null, motivos: [] } }
    render(<DisqualifyDialog lead={lead} onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Por que esta empresa não serve?'), { target: { value: 'Só vende no atacado' } })
    fireEvent.click(screen.getByRole('button', { name: 'Desqualificar' }))
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledWith({ leadId: 'l1', input: { texto: 'Só vende no atacado' } }, expect.anything()))
  })
})
