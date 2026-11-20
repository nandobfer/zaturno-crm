/** @vitest-environment jsdom */

import React from 'react'
import Link from 'next/link'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ push: vi.fn(), me: vi.fn(), refetch: vi.fn(), tab: vi.fn(), discard: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: mocks.me }))

import { UnsavedChangesDialog } from '@/components/feedback/UnsavedChangesDialog'
import { CompanySwitcher } from '@/features/layout/components/CompanySwitcher'
import { NavigationGuardProvider } from '@/features/layout/components/NavigationGuardProvider'
import { useUnsavedChangesGuard } from '@/features/layout/hooks/useUnsavedChangesGuard'

function Screen({ dirty = true, onSave }: { dirty?: boolean; onSave?: () => Promise<boolean> }) {
  const leave = useUnsavedChangesGuard({ dirty, onDiscard: mocks.discard, onSave })
  return (
    <>
      <Link href="/acme/funil">Funil</Link>
      <button type="button" onClick={() => leave.guard(mocks.tab)}>Preços</button>
      <UnsavedChangesDialog {...leave.dialog} />
    </>
  )
}

const dialogOpen = () => screen.queryByText('Descartar as alterações?') !== null
const clickFunil = () => fireEvent.click(screen.getByRole('link', { name: 'Funil' }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.me.mockReturnValue({
    data: { empresas: [{ id: 'acme', slug: 'acme', nome: 'Acme', logoUrl: null, corPrimaria: '#111111', filiais: [], ultimoAcesso: null }, { id: 'agro', slug: 'agro', nome: 'CRM Agro', logoUrl: null, corPrimaria: '#111111', filiais: [], ultimoAcesso: null }] },
    isLoading: false,
    refetch: mocks.refetch,
  })
})
afterEach(() => cleanup())

describe('aviso de alterações não salvas ao sair da tela', () => {
  it('sem alterações, links e ações da tela seguem direto', () => {
    render(<Screen dirty={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preços' }))
    expect(mocks.tab).toHaveBeenCalled()
    clickFunil()
    expect(dialogOpen()).toBe(false)
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('com alterações, clicar num link abre o aviso; continuar editando fica na tela', () => {
    render(<Screen />)
    clickFunil()
    expect(dialogOpen()).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar e continuar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(dialogOpen()).toBe(false)
    expect(mocks.push).not.toHaveBeenCalled()
    expect(mocks.discard).not.toHaveBeenCalled()
  })

  it('descartar desfaz as alterações e segue para o destino pedido', async () => {
    render(<Screen />)
    clickFunil()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(mocks.discard).toHaveBeenCalled()
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/funil'))
  })

  it('salvar e continuar segue só quando o salvamento dá certo', async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(<Screen onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preços' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(dialogOpen()).toBe(false))
    expect(mocks.tab).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Preços' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(mocks.tab).toHaveBeenCalledTimes(1))
    expect(mocks.discard).not.toHaveBeenCalled()
  })

  it('voltar do navegador abre o aviso (sentinela no histórico)', async () => {
    const pushState = vi.spyOn(window.history, 'pushState')
    render(<Screen />)
    expect(pushState).toHaveBeenCalledWith(window.history.state, '', window.location.href)
    pushState.mockRestore()
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(dialogOpen()).toBe(true)
  })

  it('fechar ou recarregar a aba pede o aviso do navegador só com alterações', () => {
    const { rerender } = render(<Screen />)
    const dirtyEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirtyEvent)
    expect(dirtyEvent.defaultPrevented).toBe(true)

    rerender(<Screen dirty={false} />)
    const cleanEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(cleanEvent)
    expect(cleanEvent.defaultPrevented).toBe(false)
  })

  it('trocar de CRM com alterações abre o aviso antes de navegar', async () => {
    render(
      <NavigationGuardProvider>
        <CompanySwitcher currentSlug="acme" currentName="Acme" />
        <Screen />
      </NavigationGuardProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Trocar de CRM/ }))
    fireEvent.click(screen.getByRole('link', { name: /CRM Agro/ }))
    expect(dialogOpen()).toBe(true)
    expect(mocks.push).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/agro'))
  })
})
