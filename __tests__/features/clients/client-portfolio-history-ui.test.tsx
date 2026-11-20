/** @vitest-environment happy-dom */

import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ClientPortfolioPeriodDto } from '@/features/clients/types'

vi.mock('framer-motion', () => framerMotionMock())

import { ClientPortfolioHistory } from '@/features/clients/components/portfolio-history/ClientPortfolioHistory'

const periods: ClientPortfolioPeriodDto[] = [
  { id: 'p-0', dono: null, desde: '2026-10-15T12:00:00.000Z', ate: null, entrada: 'Devolvido por João', saida: null },
  { id: 'antes', dono: { id: 'j1', nome: 'João' }, desde: null, ate: '2026-10-15T12:00:00.000Z', entrada: null, saida: 'Devolvido por João' },
]

describe('Histórico da carteira na ficha (issue #86)', () => {
  it('um período por dono: Bolsão atual e João até a devolução', () => {
    render(<ClientPortfolioHistory periods={periods} />)
    const rows = screen.getAllByTestId('portfolio-period')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toContain('Bolsão')
    expect(rows[0]!.textContent).toContain('Atual')
    expect(rows[0]!.textContent).toContain('Desde 15/10/2026')
    expect(rows[1]!.textContent).toContain('João')
    expect(rows[1]!.textContent).toContain('Antes do histórico · até 15/10/2026')
    expect(rows[1]!.textContent).toContain('Devolvido por João')
  })

  it('sem trocas: "Sem histórico de carteira."', () => {
    render(<ClientPortfolioHistory periods={[]} />)
    expect(screen.getByText('Sem histórico de carteira.')).toBeTruthy()
    expect(screen.queryAllByTestId('portfolio-period')).toHaveLength(0)
  })
})
