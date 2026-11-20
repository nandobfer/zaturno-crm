/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { ExpandableList, expandableView } from '@/components/crm/expandable-list'

afterEach(() => cleanup())

const items = (n: number) => Array.from({ length: n }, (_, index) => `item ${index + 1}`)
const renderList = (n: number, collapsed: number, max: number) =>
  render(<ExpandableList items={items(n)} getKey={(item) => item} renderItem={(item) => <li>{item}</li>} collapsed={collapsed} max={max} label="Lista" />)

describe('ExpandableList (faixas mínima e máxima)', () => {
  it('Cotações/Propostas (1 e 3): até 1 mostra tudo; 2–3 com "Ver mais"; acima de 3 rola por dentro', () => {
    expect(expandableView(0, 1, 3, false)).toEqual({ canExpand: false, visible: 0, hidden: 0, scroll: false })
    expect(expandableView(1, 1, 3, false)).toEqual({ canExpand: false, visible: 1, hidden: 0, scroll: false })
    expect(expandableView(3, 1, 3, false)).toMatchObject({ canExpand: true, visible: 1, hidden: 2 })
    expect(expandableView(3, 1, 3, true)).toMatchObject({ visible: 3, scroll: false })
    expect(expandableView(5, 1, 3, true)).toMatchObject({ visible: 5, scroll: true })
  })

  it('Histórico (5 e 10): até 5 sem botão; 6–10 sem rolagem; acima de 10 com rolagem', () => {
    expect(expandableView(5, 5, 10, false).canExpand).toBe(false)
    expect(expandableView(8, 5, 10, true)).toMatchObject({ visible: 8, scroll: false })
    expect(expandableView(12, 5, 10, true)).toMatchObject({ visible: 12, scroll: true })
  })

  it('"Ver mais (+N)" expande, "Ver menos" recolhe; acima do máximo a área rola', () => {
    const { container } = renderList(5, 1, 3)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    const toggle = screen.getByRole('button', { name: 'Ver mais (+4)' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(container.querySelector('[data-scroll="true"]')?.className).toContain('overflow-y-auto')
    fireEvent.click(screen.getByRole('button', { name: 'Ver menos' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('até o mínimo não mostra botão', () => {
    renderList(1, 1, 3)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
