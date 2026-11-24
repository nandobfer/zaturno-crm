/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { OfferDto } from '@/features/offers/types'

const mocks = vi.hoisted(() => ({ offers: [] as unknown[] }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [], isLoading: false }) }))
vi.mock('@/features/offers/hooks/useOffers', () => ({ useOffers: () => ({ data: { items: mocks.offers }, isLoading: false, isError: false, refetch: vi.fn() }) }))
vi.mock('@/features/stock/hooks/useBranchStock', () => ({ useBranchStock: () => ({}) }))
vi.mock('@/features/stock/components/StockWarnings', () => ({ StockWarnings: () => null }))

import { OfferPicker } from '@/features/campaigns/components/wizard/offer/OfferPicker'

const item = (id: string, nome: string, valor: number | null) => ({
  id,
  productId: `p-${id}`,
  sku: id.toUpperCase(),
  nome,
  unidade: 'un',
  imagemUrl: null,
  produtoAtivo: true,
  precosCondicoes: {}, linhas: [{ uf: '*', desconto: { tipo: 'percentual', valor: 0 }, condicoes: {} }],
  precosBase: [{ uf: '*', desde: '2026-01-01', valor }],
})
const offer = (id: string, nome: string, itens: unknown[]) =>
  ({
    id,
    codigo: `OF-${id}`,
    nome,
    ativa: true,
    situacao: 'vigente',
    vigencia: { inicio: '2026-01-01T03:00:00Z', fim: null },
    vigenciaDias: { inicio: '2026-01-01', fim: '', indeterminada: true },
    filiais: 'todas',
    ufs: [],
    itens,
  }) as unknown as OfferDto

function Picker({ value = null }: { value?: string | null }) {
  const form = useForm({ defaultValues: { segmento: { filiais: 'todas' } } })
  return (
    <FormProvider {...form}>
      <OfferPicker value={value} onChange={vi.fn()} readOnly={false} />
    </FormProvider>
  )
}

describe('OfferPicker: oferta sem produto com preço (#132); produto grátis entra como brinde (ZC-35)', () => {
  afterEach(() => cleanup())

  it('fica travada com o motivo e o contador diz quantos produtos ficam sem preço; grátis conta como produto', () => {
    mocks.offers = [offer('1', 'Sem preço', [item('a', 'Pneu sem preço', null)]), offer('2', 'Boa', [item('b', 'Pneu bom', 100), item('c', 'Pneu sem preço', null)]), offer('3', 'Brinde', [item('d', 'Brinde', 0)])]
    render(<Picker />)
    const [semPreco, boa, brinde] = screen.getAllByRole('radio') as HTMLButtonElement[]
    expect(semPreco!.disabled).toBe(true)
    expect(semPreco!.textContent).toContain('0 produtos · 1 sem preço')
    expect(semPreco!.textContent).toContain('Nenhum produto com preço nas UFs da campanha')
    expect(boa!.disabled).toBe(false)
    expect(boa!.textContent).toContain('1 produto · 1 sem preço')
    expect(brinde!.disabled).toBe(false)
    expect(brinde!.textContent).toContain('1 produto')
  })

  it('já escolhida (ex.: aberta por "Iniciar campanha"), avisa para escolher outra', () => {
    mocks.offers = [offer('1', 'Sem preço', [item('a', 'Pneu sem preço', null)])]
    render(<Picker value="1" />)
    expect(screen.getByRole('alert').textContent).toContain('A oferta escolhida não tem produto com preço.')
  })
})
