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
import { NavigationGuardProvider, useNavigationGuardRegistry } from '@/features/layout/components/NavigationGuardProvider'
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

/** Reescrita da entrada atual pelo registro (como a troca de aba do `useTabRoute`). */
function SettleButton({ onRun }: { onRun: () => void }) {
  const { settle } = useNavigationGuardRegistry()
  return <button type="button" onClick={() => settle(onRun)}>Trocar aba</button>
}

/** `history.back()` falso: registra a chamada e entrega o `popstate` na hora. */
function spyBack(log: string[] = []) {
  return vi.spyOn(window.history, 'back').mockImplementation(() => {
    log.push('back')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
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

  it('a tela que fica limpa sem sair tira a sentinela: o próximo voltar sai de verdade (ZC-59)', () => {
    const back = spyBack()
    const { rerender } = render(<Screen />)
    expect(back).not.toHaveBeenCalled()
    // Salvou e ficou (ou desfez a edição): a sentinela sai do histórico uma vez, sem aviso.
    rerender(<Screen dirty={false} />)
    expect(back).toHaveBeenCalledTimes(1)
    expect(dialogOpen()).toBe(false)
    // O voltar seguinte da pessoa não é engolido nem repetido pela proteção.
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(back).toHaveBeenCalledTimes(1)
    expect(dialogOpen()).toBe(false)
    back.mockRestore()
  })

  it('reescrever a entrada (trocar de aba) tira a sentinela antes, sem aviso (ZC-59)', async () => {
    const log: string[] = []
    const back = spyBack(log)
    render(
      <NavigationGuardProvider>
        <Screen />
        <SettleButton onRun={() => log.push('replace')} />
      </NavigationGuardProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Trocar aba' }))
    await waitFor(() => expect(log).toEqual(['back', 'replace']))
    expect(dialogOpen()).toBe(false)
    back.mockRestore()
  })

  it('sem proteção registrada, reescrever a entrada roda direto, sem mexer no histórico', () => {
    const back = spyBack()
    const run = vi.fn()
    render(
      <NavigationGuardProvider>
        <SettleButton onRun={run} />
      </NavigationGuardProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Trocar aba' }))
    expect(run).toHaveBeenCalledTimes(1)
    expect(back).not.toHaveBeenCalled()
    back.mockRestore()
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
