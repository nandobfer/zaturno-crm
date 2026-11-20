/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { useUrlFilters } from '@/features/cadastros/hooks/useUrlFilters'
import { SEARCH_DEBOUNCE_MS } from '@/features/cadastros/components/ListFilters'
import { DEFAULT_OFFER_FILTERS, OFFER_FILTER_SCHEMA, OfferFilters } from '@/features/offers/components/OfferFilters'
import { DEFAULT_PRODUCT_FILTERS, PRODUCT_FILTER_SCHEMA, ProductFilters } from '@/features/products/components/list/ProductFilters'
import { CAMPAIGN_FILTER_SCHEMA, CampaignFilters } from '@/features/campaigns/components/list/CampaignFilters'
import { DEFAULT_CAMPAIGN_FILTERS } from '@/features/campaigns/hooks/useCampaigns'

/** Produtos, Ofertas e Campanhas seguem o padrão de filtros das listas (card FILTROS + ListFilters). */

function OffersHarness() {
  const [values, setValues, reset] = useUrlFilters(DEFAULT_OFFER_FILTERS, OFFER_FILTER_SCHEMA)
  return <OfferFilters values={values} onChange={setValues} onClear={reset} total={12} />
}

function ProductsHarness() {
  const [values, setValues, reset] = useUrlFilters(DEFAULT_PRODUCT_FILTERS, PRODUCT_FILTER_SCHEMA)
  return <ProductFilters values={values} onChange={setValues} onClear={reset} total={7} categorias={['Pneus', 'Óleo']} ufsComPreco={[]} view="cards" onViewChange={() => undefined} />
}

function CampaignsHarness() {
  const [values, setValues, reset] = useUrlFilters(DEFAULT_CAMPAIGN_FILTERS, CAMPAIGN_FILTER_SCHEMA)
  return <CampaignFilters values={values} onChange={setValues} onClear={reset} total={4} />
}

beforeEach(() => window.history.replaceState(null, '', '/acme/lista'))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe.each([
  ['Produtos', ProductsHarness, '7 REGISTROS', ['Categoria', 'Situação', 'Preço da UF', 'Oferta', 'Ordenar', 'Exibir']],
  ['Ofertas', OffersHarness, '12 REGISTROS', ['Situação', 'Período de vigência']],
  ['Campanhas', CampaignsHarness, '4 REGISTROS', ['Status', 'Período de criação']],
] as const)('filtros de %s', (_name, Harness, registros, groups) => {
  it('renderiza o card FILTROS com contador, busca "Busca" e grupos rotulados (sem chips)', () => {
    render(<Harness />)
    expect(screen.getByText('Filtros')).toBeTruthy()
    expect(screen.getByText(registros)).toBeTruthy()
    for (const group of groups) expect(screen.getByText(group)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Status' })).toBeNull()
  })

  it('busca aplica na URL após o debounce e "Limpar filtros" zera tudo', () => {
    vi.useFakeTimers()
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('Busca'), { target: { value: 'pneu' } })
    expect(window.location.search).toBe('')
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS))
    expect(window.location.search).toContain('busca=pneu')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(window.location.search).toBe('')
  })
})
