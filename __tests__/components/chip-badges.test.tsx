/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ChipBadges } from '@/components/crm/removable-chip'

afterEach(cleanup)

describe('ChipBadges (chip só de leitura)', () => {
  it('lista vazia não renderiza nada', () => {
    const { container } = render(<ChipBadges items={[]} aria-label="Categoria" />)
    expect(container.innerHTML).toBe('')
  })

  it('renderiza todos os itens, inclusive repetidos, sem botão de remover e com o texto quebrando em vez de cortar', () => {
    render(<ChipBadges items={['Pneus', 'Pneus', 'Recapagem']} aria-label="Segmentos" />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((node) => node.textContent)).toEqual(['Pneus', 'Pneus', 'Recapagem'])
    for (const node of items) {
      expect(node.classList.contains('whitespace-normal')).toBe(true)
      expect(node.classList.contains('break-words')).toBe(true)
      expect(node.classList.contains('truncate')).toBe(false)
    }
    expect(screen.queryByRole('button')).toBeNull()
  })
})
