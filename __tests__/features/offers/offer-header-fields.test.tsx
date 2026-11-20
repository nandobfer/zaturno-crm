/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({
    data: [{ id: 'b1', codigo: '01', nome: 'Curitiba', cidade: 'Curitiba', uf: 'PR', regionalId: null, regional: null, endereco: '', latitude: null, longitude: null }],
    isLoading: false,
  }),
}))

import { OfferHeaderFields } from '@/features/offers/components/shared/OfferHeaderFields'
import { DEFAULT_OFFER_HEADER, offerHeaderSchema, type OfferHeaderData } from '@/features/offers/schemas'

function Harness() {
  const form = useForm<OfferHeaderData>({ resolver: zodResolver(offerHeaderSchema), defaultValues: DEFAULT_OFFER_HEADER, mode: 'onChange' })
  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(() => undefined)}>
        <OfferHeaderFields />
        <button type="submit">Salvar</button>
      </form>
    </FormProvider>
  )
}

afterEach(() => cleanup())

describe('OfferHeaderFields', () => {
  it('vigência: seletor do modo e campo de data na mesma linha, com o seletor no tamanho das filiais', () => {
    render(<Harness />)
    const row = screen.getByTestId('offer-vigencia-row')
    const periodo = screen.getByRole('radio', { name: 'Período definido' })
    expect(row.contains(periodo)).toBe(true)
    expect(row.textContent).toContain('Selecionar período')
    expect(periodo.classList.contains('text-sm')).toBe(true)
    expect(screen.getByRole('radio', { name: 'Todas as filiais' }).classList.contains('text-sm')).toBe(true)

    fireEvent.click(screen.getByRole('radio', { name: 'Indeterminada' }))
    expect(row.textContent).toContain('A partir de')
    expect(screen.getByText(/sem data de término/)).toBeTruthy()
  })

  it('"Escolher filiais" sem nenhuma mostra o aviso uma vez só, mesmo depois de tentar salvar', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: 'Escolher filiais' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    })
    expect(screen.getAllByText(/Escolha ao menos uma filial/)).toHaveLength(1)
  })
})
