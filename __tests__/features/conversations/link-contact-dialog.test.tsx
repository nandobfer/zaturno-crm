/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

/** Mesmo nome do print da issue #80. */
const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'

const mocks = vi.hoisted(() => ({ clients: [] as Array<Record<string, unknown>>, link: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/clients/hooks/useClients', () => ({
  useClients: () => ({ data: { pages: [{ items: mocks.clients }] }, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/conversations/hooks/useLinkContact', () => ({
  useLinkContact: () => ({ mutate: mocks.link, isPending: false }),
}))
vi.mock('@/features/clients/components/QuickClientDialog', () => ({ QuickClientDialog: () => null }))

import { LinkContactDialog } from '@/features/conversations/components/LinkContactDialog'

const client = (id: string, razaoSocial: string) => ({ id, razaoSocial, nomeFantasia: null, documento: '11222333000181', cidade: 'Curitiba', uf: 'PR', optOut: null })

beforeEach(() => {
  mocks.clients = [client('c1', 'Bruno Schwartz'), client('c2', LONG_NAME)]
  vi.clearAllMocks()
})
afterEach(() => cleanup())

describe('Vincular contato a um cliente com razão social longa (#80)', () => {
  it('a lista contém a própria largura, corta o nome e mantém "Selecionar" visível', () => {
    render(<LinkContactDialog open onOpenChange={vi.fn()} contactId="ct1" onLinked={vi.fn()} />)

    const nome = screen.getByText(LONG_NAME)
    expect(nome.classList.contains('truncate')).toBe(true)
    expect(nome.getAttribute('title')).toBe(LONG_NAME)

    const root = nome.closest('.contain-inline-size')
    expect(root).not.toBeNull()
    expect(root!.classList.contains('min-w-0')).toBe(true)

    const rotulos = screen.getAllByText('Selecionar')
    expect(rotulos.every((rotulo) => rotulo.classList.contains('shrink-0'))).toBe(true)
  })

  it('escolhido o cliente, o nome inteiro quebra a linha e os dois botões de vincular ficam habilitados', () => {
    render(<LinkContactDialog open onOpenChange={vi.fn()} contactId="ct1" onLinked={vi.fn()} />)

    fireEvent.click(screen.getByText(LONG_NAME))

    const escolhido = screen.getByText(LONG_NAME, { selector: 'span.wrap-anywhere' })
    expect(escolhido.textContent).toBe(LONG_NAME)
    expect(escolhido.parentElement!.textContent).toBe(`Cliente escolhido: ${LONG_NAME}`)

    expect((screen.getByRole('button', { name: 'Vincular' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'Vincular e converter em lead' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
