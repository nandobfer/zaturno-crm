/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { PriceTag } from '@/features/offers/components/shared/PriceTag'

afterEach(() => cleanup())

describe('PriceTag: produto grátis (ZC-35)', () => {
  it('R$ 0,00 aparece "Grátis", com o preço cheio riscado quando é brinde de oferta', () => {
    render(<PriceTag preco={0} precoCheio={100} unidade="un" />)
    expect(screen.getByText('Grátis')).toBeTruthy()
    expect(screen.getByText(/R\$\s100,00/)).toBeTruthy()
  })

  it('preço maior que zero continua em reais', () => {
    render(<PriceTag preco={10} />)
    expect(screen.queryByText('Grátis')).toBeNull()
  })
})
