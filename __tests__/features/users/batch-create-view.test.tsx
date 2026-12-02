/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { BatchCreateRow } from '@/features/users/utils/batch-create-parser'

const mocks = vi.hoisted(() => ({ review: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/useBatchCreate', () => ({
  useReviewBatch: () => ({ mutateAsync: mocks.review, isPending: false }),
  useCreateBatch: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRetryBatch: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({
  useAssignableRoles: () => ({
    data: [{ id: 'cccccccccccccccccccccccc', nome: 'Vendedor', cor: 'azul', descricao: null, permissoes: [], escopos: [], bloqueado: false, motivo: null }],
    isLoading: false,
  }),
  // ZC-82: sem convite disponível, o lote segue com a senha temporária (como antes).
  useInviteAvailability: () => ({ data: { disponivel: false, motivo: 'Convite desligado' }, isError: false }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isAdministrator: true }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useCompanies: () => ({ data: [] }),
  useBranches: () => ({ data: [], isLoading: false }),
  useRegions: () => ({ data: [], isLoading: false }),
}))

import { BatchCreateView } from '@/features/users/components/batch-create/BatchCreateView'
import { removeReviewLine } from '@/features/users/utils/batch-create-parser'
import { withStableKeys } from '@/features/users/components/batch-create/BatchReviewTable'

afterEach(cleanup)

const row = (linha: number, email: string): BatchCreateRow => ({ linha, original: `P${linha}; ${email}`, nome: `P${linha}`, email, situacao: 'cadastrar', motivo: null })
const review = (linhas: BatchCreateRow[]) => ({ linhas, contagem: { cadastrar: linhas.length, cadastrado: 0, invalido: 0, repetido: 0 }, limite: 200 })

describe('tirar uma linha da revisão (regressão: o cartão sumia e voltava)', () => {
  it('a linha sai na hora e o cartão da revisão continua na tela enquanto revisa de novo', async () => {
    render(<BatchCreateView />)
    fireEvent.click(screen.getByRole('button', { name: 'Escolher perfis' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Vendedor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    fireEvent.change(screen.getByLabelText(/Pessoas/), { target: { value: 'P1; a@x.com\nP2; b@x.com' } })

    mocks.review.mockResolvedValueOnce(review([row(1, 'a@x.com'), row(2, 'b@x.com')]))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
    expect(await screen.findByText('3. Revisão')).toBeTruthy()

    mocks.review.mockReturnValueOnce(new Promise(() => undefined)) // a nova revisão fica pendente
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a linha 1 da lista' }))

    expect(screen.getByText('3. Revisão')).toBeTruthy()
    expect(screen.queryByText('a@x.com')).toBeNull()
    expect(screen.getByRole('button', { name: 'Tirar a linha 1 da lista' })).toBeTruthy() // b@x.com subiu para a linha 1
    expect((screen.getByLabelText(/Pessoas/) as HTMLTextAreaElement).value).toBe('P2; b@x.com')
    await waitFor(() => expect(mocks.review).toHaveBeenCalledTimes(2))
  })

  it('mudar a lista à mão continua descartando a revisão', async () => {
    render(<BatchCreateView />)
    fireEvent.click(screen.getByRole('button', { name: 'Escolher perfis' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Vendedor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    fireEvent.change(screen.getByLabelText(/Pessoas/), { target: { value: 'P1; a@x.com' } })
    mocks.review.mockResolvedValueOnce(review([row(1, 'a@x.com')]))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
    expect(await screen.findByText('3. Revisão')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/Pessoas/), { target: { value: 'P1; a@x.com\nP3; c@x.com' } })
    await waitFor(() => expect(screen.queryByText('3. Revisão')).toBeNull())
  })

  it('renumera as linhas de baixo e mantém a chave de cada pessoa', () => {
    const rows = [row(1, 'a@x.com'), row(2, 'b@x.com'), row(4, 'c@x.com')]
    expect(removeReviewLine(rows, 2).map((item) => [item.linha, item.email])).toEqual([
      [1, 'a@x.com'],
      [3, 'c@x.com'],
    ])
    expect(withStableKeys(removeReviewLine(rows, 1)).map((item) => item.key)).toEqual(['b@x.com#0', 'c@x.com#0'])
  })
})
