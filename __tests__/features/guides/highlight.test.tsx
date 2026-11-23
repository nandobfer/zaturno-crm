/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { HighlightLayer } from '@/features/guides/highlight/HighlightLayer'
import { resolveTarget, visibleGuideIds, waitForTargets } from '@/features/guides/highlight/resolve-target'
import { useHighlightTargets } from '@/features/guides/highlight/useHighlightTargets'
import { panelPlacement } from '@/features/guides/highlight/placement'

/** O happy-dom não calcula layout: elemento com `data-empty` tem área zero; os demais, 120×32 no topo. */
function stubLayout() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const empty = this.hasAttribute('data-empty')
    return { top: 10, left: 20, width: empty ? 0 : 120, height: empty ? 0 : 32, right: 140, bottom: 42, x: 20, y: 10, toJSON: () => ({}) } as DOMRect
  })
}

function Harness({ ids }: { ids: string[] }) {
  return <HighlightLayer items={useHighlightTargets(ids)} />
}

beforeEach(() => {
  stubLayout()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('resolução dos elementos destacáveis (ZC-24)', () => {
  it('encontra o elemento visível; escondido (hidden/aria-hidden/inert/sem área) não conta', () => {
    document.body.innerHTML = `
      <button data-guide="dashboard.filtros">Filtros</button>
      <div hidden><button data-guide="dashboard.painel">x</button></div>
      <div aria-hidden="true"><button data-guide="dashboard.abas">x</button></div>
      <div inert><button data-guide="assistente.fab">x</button></div>
      <button data-guide="menu.abrir" data-empty>x</button>`
    expect(resolveTarget('dashboard.filtros').state).toBe('found')
    for (const id of ['dashboard.painel', 'dashboard.abas', 'assistente.fab', 'menu.abrir']) expect(resolveTarget(id).state, id).toBe('missing')
    expect(visibleGuideIds()).toEqual(['dashboard.filtros'])
  })

  it('alvo escondido: realça o primeiro abridor visível da cadeia (item → seção → área → menu)', () => {
    document.body.innerHTML = '<button data-guide="menu.area.empresa">Empresa</button>'
    expect(resolveTarget('menu.item.configuracoes')).toMatchObject({ state: 'opener', openerId: 'menu.area.empresa' })
    document.body.innerHTML = '<button data-guide="menu.abrir">Menu</button>'
    expect(resolveTarget('menu.item.configuracoes')).toMatchObject({ state: 'opener', openerId: 'menu.abrir' })
  })

  it('espera curta: o alvo que aparece depois resolve; o que não aparece vira ausente ao fim do tempo', async () => {
    vi.useFakeTimers()
    try {
      const pending = waitForTargets(['dashboard.filtros'], 2500)
      const late = document.createElement('button')
      late.setAttribute('data-guide', 'dashboard.filtros')
      document.body.append(late)
      await vi.advanceTimersByTimeAsync(10)
      expect((await pending)[0]?.state).toBe('found')
      const never = waitForTargets(['dashboard.painel'], 2500)
      await vi.advanceTimersByTimeAsync(2600)
      expect((await never)[0]?.state).toBe('missing')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('camada do realce: nunca bloqueia a tela (ZC-24)', () => {
  it('sem máscara, sem travar o body e sem inert; o clique segue para o elemento da tela', () => {
    const onClick = vi.fn()
    const other = vi.fn()
    render(
      <>
        <button data-guide="dashboard.filtros" onClick={onClick}>Filtros</button>
        <button onClick={other}>Outro botão</button>
        <Harness ids={['dashboard.filtros']} />
      </>,
    )
    const layer = screen.getByTestId('highlight-layer')
    expect(layer.style.pointerEvents).toBe('none')
    expect(layer.getAttribute('aria-hidden')).toBe('true')
    expect(document.body.style.overflow).toBe('')
    expect(document.querySelector('[inert]')).toBeNull()
    expect(document.querySelector('[data-testid="sidebar-drawer-backdrop"], .bg-black\\/40')).toBeNull()
    fireEvent.click(screen.getByText('Outro botão'))
    fireEvent.click(screen.getByText('Filtros'))
    expect(other).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('vários alvos levam a ordem "1" e "2"; ao trocar os alvos ou desmontar, nada sobra', async () => {
    const view = render(
      <>
        <button data-guide="dashboard.filtros">Filtros</button>
        <div data-guide="dashboard.abas">Abas</div>
        <Harness ids={['dashboard.abas', 'dashboard.filtros']} />
      </>,
    )
    const rings = await screen.findAllByTestId('highlight-ring')
    expect(rings.map((ring) => [ring.getAttribute('data-target'), ring.textContent])).toEqual([
      ['dashboard.abas', '1'],
      ['dashboard.filtros', '2'],
    ])
    view.rerender(
      <>
        <button data-guide="dashboard.filtros">Filtros</button>
        <div data-guide="dashboard.abas">Abas</div>
        <Harness ids={['dashboard.filtros']} />
      </>,
    )
    await waitFor(() => expect(screen.getAllByTestId('highlight-ring').map((ring) => ring.getAttribute('data-target'))).toEqual(['dashboard.filtros']))
    view.unmount()
    expect(document.querySelector('[data-testid="highlight-ring"]')).toBeNull()
  })

  it('o realce passa do abridor para o alvo quando ele aparece', async () => {
    document.body.innerHTML = '<button data-guide="menu.area.empresa">Empresa</button>'
    render(<Harness ids={['menu.item.configuracoes']} />)
    expect((await screen.findByTestId('highlight-ring')).getAttribute('data-state')).toBe('opener')
    await act(async () => {
      const item = document.createElement('a')
      item.setAttribute('data-guide', 'menu.item.configuracoes')
      document.body.append(item)
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    await waitFor(() => expect(screen.getByTestId('highlight-ring').getAttribute('data-state')).toBe('found'))
  })
})

describe('posição do painel: nunca em cima do alvo (ZC-24)', () => {
  const viewport = { width: 1280, height: 800 }
  const panel = { width: 360, height: 220 }
  it('ao lado do alvo quando cabe; alvo pequeno ou tela estreita: fixo, do lado que não cobre', () => {
    expect(panelPlacement({ top: 100, left: 100, width: 200, height: 40 }, panel, viewport, false)).toMatchObject({ mode: 'anchored', top: 154 })
    expect(panelPlacement({ top: 100, left: 100, width: 4, height: 4 }, panel, viewport, false)).toEqual({ mode: 'fixed', corner: 'bottom-right' })
    expect(panelPlacement({ top: 600, left: 1000, width: 4, height: 4 }, panel, viewport, false)).toEqual({ mode: 'fixed', corner: 'bottom-left' })
    expect(panelPlacement({ top: 700, left: 10, width: 100, height: 40 }, panel, { width: 390, height: 800 }, true)).toEqual({ mode: 'fixed', corner: 'top' })
    expect(panelPlacement({ top: 80, left: 10, width: 100, height: 40 }, panel, { width: 390, height: 800 }, true)).toEqual({ mode: 'fixed', corner: 'bottom' })
  })
})
