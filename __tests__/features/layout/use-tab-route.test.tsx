/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { tabRouter } from '../../helpers/tab-route'

vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())

import { useTabRoute } from '@/features/layout/tabs/useTabRoute'

/** Tela com abas no caminho (`/acme/configuracoes/<aba>`). */
function Screen({ onGo }: { onGo: (go: (tab: 'ficha' | 'fontes') => void) => void }) {
  const { go } = useTabRoute<'ficha' | 'fontes'>('/acme/configuracoes', ['ficha', 'fontes'])
  onGo(go)
  return null
}

/** Sub-abas da aba Ficha (`/acme/configuracoes/ficha/<secao>`). */
function FichaPanel() {
  useTabRoute<'fonte' | 'campos'>('/acme/configuracoes/ficha', ['fonte', 'campos'])
  return null
}

afterEach(cleanup)

describe('useTabRoute (ZC-27)', () => {
  it('painel de outra aba ainda montado (animação de saída) não puxa o caminho de volta para a aba dele', () => {
    tabRouter.reset('/acme/configuracoes/ficha/campos')
    let go: (tab: 'ficha' | 'fontes') => void = () => undefined
    // O painel da Ficha fica montado depois da troca, como no AnimatePresence real durante a saída.
    render(
      <>
        <Screen onGo={(fn) => (go = fn)} />
        <FichaPanel />
      </>,
    )
    expect(tabRouter.replace).not.toHaveBeenCalled()
    act(() => go('fontes'))
    expect(tabRouter.path).toBe('/acme/configuracoes/fontes')
    // A única reescrita é a própria troca: o painel da Ficha não redireciona para a aba dele.
    expect(tabRouter.replace.mock.calls).toEqual([['/acme/configuracoes/fontes']])
  })

  it('trocar de aba reescreve a entrada atual, sem entrada nova no histórico (ZC-59, como no Opex)', () => {
    tabRouter.reset('/acme/configuracoes/ficha')
    let go: (tab: 'ficha' | 'fontes') => void = () => undefined
    render(<Screen onGo={(fn) => (go = fn)} />)
    const length = window.history.length
    act(() => go('fontes'))
    expect(tabRouter.path).toBe('/acme/configuracoes/fontes')
    expect(tabRouter.push).not.toHaveBeenCalled()
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/configuracoes/fontes')
    expect(window.history.length).toBe(length)
    // Mesma aba: nada muda.
    act(() => go('fontes'))
    expect(tabRouter.replace).toHaveBeenCalledTimes(1)
  })

  it('na própria base, a sub-aba desconhecida ainda redireciona para a primeira', () => {
    tabRouter.reset('/acme/configuracoes/ficha/nao-existe')
    render(<FichaPanel />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/configuracoes/ficha/fonte')
  })
})
