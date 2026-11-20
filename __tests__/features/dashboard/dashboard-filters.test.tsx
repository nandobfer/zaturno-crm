/** @vitest-environment happy-dom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DashboardFilters } from '@/features/dashboard/components/DashboardFilters'

afterEach(() => cleanup())

describe('filtros do dashboard', () => {
  it('campanhas e filiais ficam lado a lado (largura fixa, sem quebra de linha)', () => {
    render(
      <DashboardFilters
        values={{ periodo: '30d', de: '', ate: '', campanha: [], filial: [] }}
        onChange={vi.fn()}
        campaigns={[{ id: 'c1', label: 'CMP-0001 · Pneus' }]}
        branches={[
          { id: 'f1', nome: 'Londrina', cidade: 'Londrina', uf: 'PR' },
          { id: 'f2', nome: 'Maringá', cidade: 'Maringá', uf: 'PR' },
        ] as never}
      />,
    )
    const group = document.querySelector('[data-filtros-selecao]')!
    expect(group.classList.contains('flex-wrap')).toBe(false)
    const campaigns = screen.getByRole('button', { name: /Todas as campanhas/ })
    const branches = screen.getByRole('button', { name: /Todas as filiais/ })
    for (const button of [campaigns, branches]) {
      expect(button.classList.contains('w-full')).toBe(false)
      expect(button.classList.contains('shrink-0')).toBe(true)
    }
  })
})
