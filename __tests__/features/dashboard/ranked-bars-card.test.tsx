/** @vitest-environment happy-dom */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('framer-motion', async () => {
  const React = await import('react')
  const strip = (props: Record<string, unknown>) => {
    const rest = { ...props }
    for (const key of ['initial', 'animate', 'exit', 'transition', 'variants', 'layout', 'whileHover', 'whileTap']) delete rest[key]
    return rest
  }
  const motion = new Proxy({}, {
    get: (_, tag: string) => {
      const Component = React.forwardRef((props: Record<string, unknown>, ref) => React.createElement(tag, { ...strip(props), ref }))
      Component.displayName = `motion.${tag}`
      return Component
    },
  })
  return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => children, useReducedMotion: () => true }
})

import { RankedBarsCard, rankItems } from '@/features/dashboard/components/charts/RankedBarsCard'

afterEach(() => cleanup())

const branches = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `f${index}`, label: `Filial ${String(index).padStart(2, '0')}`, value: index * 100 }))
const rows = (root: HTMLElement) => [...root.querySelectorAll('[data-barra]')].map((row) => row.getAttribute('data-barra'))

describe('RankedBarsCard (listas longas de filiais)', () => {
  it('ordena pelo valor, do maior para o menor, com "sem dado" no fim', () => {
    const ranked = rankItems([
      { id: 'a', label: 'Assis', value: 10 },
      { id: 'b', label: 'Bauru', value: null },
      { id: 'c', label: 'Cambé', value: 30 },
    ])
    expect(ranked.map((item) => item.id)).toEqual(['c', 'a', 'b'])
  })

  it('mostra só as 8 maiores no card e "Ver todas" abre o gráfico completo na mesma ordem', () => {
    render(<RankedBarsCard title="Convertido por filial" seriesLabel="Convertido" format="brl" empty="Nada" items={branches(12)} />)
    const card = screen.getByRole('region', { name: 'Convertido por filial' })
    expect(rows(card)).toEqual(['Filial 11', 'Filial 10', 'Filial 09', 'Filial 08', 'Filial 07', 'Filial 06', 'Filial 05', 'Filial 04'])

    fireEvent.click(screen.getByRole('button', { name: /Ver todas \(12\)/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Convertido por filial')).toBeTruthy()
    const all = rows(dialog)
    expect(all).toHaveLength(12)
    expect(all[0]).toBe('Filial 11')
    expect(all[11]).toBe('Filial 00')
  })

  it('até 8 itens não mostra "Ver todas"', () => {
    render(<RankedBarsCard title="Clientes por filial" seriesLabel="Clientes" empty="Nada" items={branches(8)} />)
    expect(screen.queryByRole('button', { name: /Ver todas/ })).toBeNull()
  })
})
