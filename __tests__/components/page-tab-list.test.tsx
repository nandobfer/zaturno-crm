/** @vitest-environment happy-dom */

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { PageTabList } from '@/components/ui/page-tab-list'
import { SectionShell } from '@/features/sales-agent/components/settings/SectionShell'

const tabs = (active: string) =>
  ['whatsapp', 'fontes', 'classificador'].map((id) => (
    <button key={id} type="button" role="tab" aria-selected={active === id}>
      {id}
    </button>
  ))

describe('PageTabList (abas de página com rolagem)', () => {
  it('uma linha só, com rolagem horizontal, e a aba ativa rola até ficar visível', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const { rerender } = render(<PageTabList label="Configurações" active="whatsapp">{tabs('whatsapp')}</PageTabList>)
    const list = screen.getByRole('tablist', { name: 'Configurações' })
    expect(list.classList.contains('overflow-x-auto')).toBe(true)
    expect(list.classList.contains('flex-wrap')).toBe(false)
    scrollIntoView.mockClear()
    rerender(<PageTabList label="Configurações" active="classificador">{tabs('classificador')}</PageTabList>)
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ inline: 'nearest' }))
  })
})

describe('SectionShell', () => {
  it('a ação fica na linha do título; sem onSave, não há rodapé', () => {
    const { container } = render(
      <SectionShell title="Produtos afins" description="Pares" action={<button type="button">Sugerir produtos afins</button>}>
        <p>conteúdo</p>
      </SectionShell>,
    )
    expect(container.querySelector('[data-section-action]')?.textContent).toBe('Sugerir produtos afins')
    expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
  })

  it('com onSave, mantém Desfazer e Salvar', () => {
    render(
      <SectionShell title="Classes" description="x" dirty onSave={vi.fn()} onUndo={vi.fn()}>
        <p>conteúdo</p>
      </SectionShell>,
    )
    expect(screen.getByRole('button', { name: /Salvar/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Desfazer/ })).toBeTruthy()
  })
})
