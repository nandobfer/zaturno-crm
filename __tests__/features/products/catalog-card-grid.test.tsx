/** @vitest-environment jsdom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { CatalogCardGrid } from '@/features/products/components/list/CatalogCardGrid'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('CatalogCardGrid (#78)', () => {
  it('os cards já nascem nas colunas medidas, sem passar por uma coluna só', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 900 } as DOMRect)
    render(<CatalogCardGrid items={['a', 'b', 'c']} getKey={(item) => item} renderItem={(item) => <span>{item}</span>} estimateHeight={200} minColumnWidth={420} maxColumns={2} aria-label="Ofertas" />)
    const grid = screen.getAllByRole('listitem')[0]!.parentElement!
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('área estreita: uma coluna', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 380 } as DOMRect)
    render(<CatalogCardGrid items={['a']} getKey={(item) => item} renderItem={(item) => <span>{item}</span>} estimateHeight={200} minColumnWidth={420} maxColumns={2} aria-label="Ofertas" />)
    expect(screen.getByRole('listitem').parentElement!.style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))')
  })
})
