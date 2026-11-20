/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/offers/hooks/useOfferUfs', () => ({ useOfferUfs: () => [] }))
vi.mock('@/features/offers/hooks/useOfferConditions', () => ({ useOfferConditions: () => ({ conditions: [], rotulos: {} }) }))
vi.mock('@/features/stock/hooks/useBranchStock', () => ({ useBranchStock: () => ({ warning: () => null }) }))
vi.mock('@/features/stock/components/StockWarnings', () => ({ StockWarnings: () => null }))
vi.mock('@/features/offers/components/form/ProductPicker', () => ({ ProductPicker: () => null }))
vi.mock('@/features/offers/components/form/OfferItemRow', () => ({
  OfferItemRow: ({ product }: { product?: { sku: string } }) => <li>{product?.sku}</li>,
}))

import { OfferItemsEditor, type ItemProductInfo } from '@/features/offers/components/form/OfferItemsEditor'
import type { OfferData } from '@/features/offers/schemas'

afterEach(cleanup)

const product = (id: string) => ({ id, sku: id, precosBase: [], precosCondicoes: {} }) as unknown as ItemProductInfo
const itens = [
  { productId: 'p1', linhas: [{ uf: '*', desconto: { tipo: 'percentual' as const, valor: 10 }, condicoes: {} }] },
  { productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'percentual' as const, valor: 5 }, condicoes: {} }] },
]

describe('OfferItemsEditor', () => {
  it('salvar (form.reset com os mesmos produtos) mantém os mesmos cards, sem sair e entrar de novo', () => {
    let form: UseFormReturn<OfferData> | null = null
    function Harness() {
      const methods = useForm<OfferData>({ defaultValues: { filiais: 'todas', vigencia: { inicio: '2026-11-09', fim: '2026-11-30' }, itens } as unknown as OfferData })
      form = methods
      return (
        <FormProvider {...methods}>
          <OfferItemsEditor products={{ p1: product('p1'), p2: product('p2') }} onProductAdded={vi.fn()} />
        </FormProvider>
      )
    }
    render(<Harness />)
    const before = screen.getAllByRole('listitem')
    act(() => form!.reset({ filiais: 'todas', vigencia: { inicio: '2026-11-09', fim: '2026-11-30' }, itens } as unknown as OfferData))
    const after = screen.getAllByRole('listitem')
    expect(after.map((item) => item.textContent)).toEqual(['p1', 'p2'])
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBe(before[1])
  })
})
