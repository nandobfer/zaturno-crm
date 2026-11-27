/** @vitest-environment happy-dom */

import React from 'react'
import { renderToString } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import { PageHeader } from '@/features/layout/components/PageHeader'

afterEach(cleanup)

const BACK = { href: '/administracao/integracoes/ai', label: 'Voltar aos provedores' }

describe('PageHeader: botão de voltar à esquerda do título (ZC-67)', () => {
  it('com `back`, o link de voltar vem logo antes do título, no mesmo grupo', () => {
    render(<PageHeader title="OpenAI" back={BACK} />)
    const link = screen.getByRole('link', { name: 'Voltar aos provedores' })
    const heading = screen.getByRole('heading', { level: 1, name: 'OpenAI' })
    expect(link.getAttribute('href')).toBe('/administracao/integracoes/ai')
    expect(link.parentElement).toBe(heading.parentElement)
    expect(link.nextElementSibling).toBe(heading)
    expect(link.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // O grupo botão + título não quebra linha: o título quebra por dentro, sem descer sem o botão.
    expect(heading.parentElement?.classList.contains('flex-wrap')).toBe(false)
    expect(heading.classList.contains('min-w-0')).toBe(true)
  })

  it('sem `back`, o cabeçalho não tem link de voltar e o título fica onde sempre esteve', () => {
    render(<PageHeader title="ERP" titleAdornment={<span>status</span>} />)
    expect(screen.queryByRole('link')).toBeNull()
    const heading = screen.getByRole('heading', { level: 1, name: 'ERP' })
    expect(heading.parentElement?.classList.contains('flex-wrap')).toBe(true)
  })

  it('pelo teclado, o link recebe foco com anel visível e mostra a dica', async () => {
    render(<PageHeader title="OpenAI" back={BACK} />)
    const link = screen.getByRole('link', { name: 'Voltar aos provedores' })
    expect(link.className).toContain('focus-visible:ring-focused')
    fireEvent.keyDown(document, { key: 'Tab' })
    await act(async () => link.focus())
    expect(document.activeElement).toBe(link)
    expect(screen.getByRole('tooltip').textContent).toBe('Voltar aos provedores')
    fireEvent.pointerDown(document)
  })

  it('no servidor, o nome acessível está no próprio link e a dica não é renderizada', () => {
    const html = renderToString(<PageHeader title="OpenAI" back={BACK} />)
    expect(html).toContain('aria-label="Voltar aos provedores"')
    expect(html).not.toContain('aria-describedby')
    expect(html).not.toContain('role="tooltip"')
  })
})
