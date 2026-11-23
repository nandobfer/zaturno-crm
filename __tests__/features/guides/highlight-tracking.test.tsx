/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ search: '' }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => '/acme/dashboard', useSearchParams: () => new URLSearchParams(mocks.search) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import { HighlightLayer } from '@/features/guides/highlight/HighlightLayer'
import { useHighlightTargets } from '@/features/guides/highlight/useHighlightTargets'
import { GuideSelectionMode } from '@/features/guides/components/selection/GuideSelectionMode'
import { storeSelectionRequest } from '@/features/guides/utils/selection-bridge'

/**
 * Regressão (ZC-24, reaberta): a tela tem animações infinitas do Framer Motion (halo do botão do assistente, pulso do
 * realce) que mudam `style` a cada quadro. O realce não pode depender de um quadro "sem mudanças" para medir.
 * Os quadros são controlados por uma fila manual; cada quadro começa com a "animação" mudando o `style` de um
 * elemento fora do realce (como o Framer faz no próprio requestAnimationFrame) e só depois roda os demais callbacks.
 */
let queue: { id: number; cb: FrameRequestCallback; cancelled: boolean }[] = []
let pending = new Map<number, { cancelled: boolean }>()
let nextId = 1
const rects = new Map<string, { top: number; left: number; width: number; height: number }>()

function installFrames() {
  queue = []
  pending = new Map()
  const request = (cb: FrameRequestCallback) => {
    const entry = { id: nextId++, cb, cancelled: false }
    queue.push(entry)
    pending.set(entry.id, entry)
    return entry.id
  }
  // Cancela também um callback do quadro em curso que ainda não rodou (como o navegador faz).
  const cancel = (id: number) => {
    const entry = pending.get(id)
    if (entry) entry.cancelled = true
  }
  vi.stubGlobal('requestAnimationFrame', request)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  window.requestAnimationFrame = request
  window.cancelAnimationFrame = cancel
}

/**
 * Um quadro: roda os callbacks pedidos ANTES dele; o primeiro é a "animação" (muda o `style` do halo, e o
 * MutationObserver entrega a mudança antes dos callbacks seguintes). Pedido feito durante o quadro fica para o próximo.
 */
async function frame(halo: HTMLElement, count = 1) {
  for (let index = 0; index < count; index++) {
    await act(async () => {
      const current = queue.splice(0)
      halo.setAttribute('style', `transform: scale(${1 + Math.random()})`)
      await new Promise((resolve) => setTimeout(resolve, 0))
      for (const entry of current) {
        pending.delete(entry.id)
        if (!entry.cancelled) entry.cb(performance.now())
      }
    })
  }
}

function addHalo() {
  const halo = document.createElement('span')
  halo.setAttribute('data-testid', 'fab-halo')
  document.body.append(halo)
  return halo
}

function Harness({ ids }: { ids: string[] }) {
  return <HighlightLayer items={useHighlightTargets(ids)} />
}

const ringOf = (id: string) => document.querySelector<HTMLElement>(`[data-testid="highlight-ring"][data-target="${id}"]`)

beforeEach(() => {
  installFrames()
  rects.clear()
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    // Classe `hidden` (como a do Tailwind): elemento sem área, sem atributo observado mudando.
    if (this.classList.contains('hidden')) return { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    const rect = rects.get(this.getAttribute('data-rect') ?? this.getAttribute('data-guide') ?? '') ?? { top: 10, left: 20, width: 120, height: 32 }
    return { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) } as DOMRect
  })
  Element.prototype.scrollIntoView = vi.fn()
  window.localStorage.clear()
  mocks.search = ''
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('realce acompanha o alvo com a tela animando (ZC-24)', () => {
  it('regressão: com o style mudando a cada quadro, o contorno aparece e acompanha a posição nova', async () => {
    const halo = addHalo()
    rects.set('dashboard.filtros', { top: 300, left: 40, width: 900, height: 44 })
    render(
      <>
        <div data-guide="dashboard.filtros">Filtros</div>
        <Harness ids={['dashboard.filtros']} />
      </>,
    )
    await frame(halo, 3)
    expect(ringOf('dashboard.filtros')?.style.top).toBe('294px')
    rects.set('dashboard.filtros', { top: 120, left: 40, width: 900, height: 44 })
    await frame(halo, 3)
    expect(ringOf('dashboard.filtros')?.style.top).toBe('114px')
  })

  it('desenha na hora: antes de qualquer quadro já existe o contorno, na posição do alvo', () => {
    rects.set('dashboard.abas', { top: 200, left: 40, width: 900, height: 36 })
    render(
      <>
        <div data-guide="dashboard.abas">Abas</div>
        <Harness ids={['dashboard.abas']} />
      </>,
    )
    expect(queue.length).toBeGreaterThan(0)
    expect(ringOf('dashboard.abas')?.style.top).toBe('194px')
  })

  it('o alvo muda de lugar sem mudar o DOM (rolagem, fonte, transição): o contorno acompanha no quadro seguinte', async () => {
    const halo = addHalo()
    rects.set('dashboard.painel', { top: 500, left: 40, width: 900, height: 400 })
    render(
      <>
        <div data-guide="dashboard.painel">Gráficos</div>
        <Harness ids={['dashboard.painel']} />
      </>,
    )
    rects.set('dashboard.painel', { top: 80, left: 40, width: 900, height: 400 })
    await frame(halo)
    expect(ringOf('dashboard.painel')?.style.top).toBe('74px')
  })

  it('o realce passa do abridor para o alvo quando ele aparece, mesmo com a tela animando', async () => {
    const halo = addHalo()
    const opener = document.createElement('button')
    opener.setAttribute('data-guide', 'menu.area.empresa')
    document.body.append(opener)
    render(<Harness ids={['menu.item.configuracoes']} />)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('opener')
    await frame(halo, 2)
    const item = document.createElement('a')
    item.setAttribute('data-guide', 'menu.item.configuracoes')
    document.body.append(item)
    await frame(halo, 3)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('found')
  })

  it('modo de seleção: barra de abas e depois filtros acendem nas posições certas com a tela animando', async () => {
    const halo = addHalo()
    rects.set('dashboard.abas', { top: 240, left: 40, width: 900, height: 36 })
    rects.set('dashboard.filtros', { top: 290, left: 40, width: 900, height: 44 })
    storeSelectionRequest('n1', { rota: '/{empresa}/dashboard', passo: 'Filtros', alvos: [] })
    mocks.search = 'guia-selecao=n1'
    render(
      <>
        <div data-guide="dashboard.abas">Abas</div>
        <div data-guide="dashboard.filtros">Filtros</div>
        <GuideSelectionMode />
      </>,
    )
    const layer = await screen.findByTestId('selection-layer')
    fireEvent.click(screen.getByText('Abas'))
    await frame(halo, 2)
    fireEvent.click(screen.getByText('Filtros'))
    await frame(halo, 2)
    const rings = within(layer).getAllByTestId('highlight-ring')
    expect(rings.map((ring) => [ring.getAttribute('data-target'), ring.style.top])).toEqual([
      ['dashboard.abas', '234px'],
      ['dashboard.filtros', '284px'],
    ])
  })

  it('alvo que só aparece por troca de classe (sem mutação estrutural): a busca é refeita a cada ~0,5 s', async () => {
    let now = 1_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const halo = addHalo()
    document.body.insertAdjacentHTML('beforeend', '<button data-guide="menu.area.empresa">Empresa</button><a class="hidden" data-guide="menu.item.configuracoes">Configurações</a>')
    render(<Harness ids={['menu.item.configuracoes']} />)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('opener')
    document.querySelector('a.hidden')!.classList.remove('hidden')
    now += 200
    await frame(halo, 2)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('opener')
    now += 400
    await frame(halo)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('found')
  })

  it('o elemento guardado some (sem área, sem mutação observada): a busca é refeita e o realce vai para o que está visível', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const halo = addHalo()
    rects.set('primeiro', { top: 100, left: 40, width: 900, height: 44 })
    rects.set('segundo', { top: 400, left: 40, width: 900, height: 44 })
    document.body.insertAdjacentHTML('beforeend', '<div data-guide="dashboard.filtros" data-rect="primeiro">A</div><div data-guide="dashboard.filtros" data-rect="segundo">B</div>')
    render(<Harness ids={['dashboard.filtros']} />)
    expect(ringOf('dashboard.filtros')?.style.top).toBe('94px')
    document.querySelector('[data-rect="primeiro"]')!.classList.add('hidden')
    await frame(halo, 2)
    expect(ringOf('dashboard.filtros')?.style.top).toBe('394px')
  })

  it('mutação dentro das camadas do guia (data-guide-overlay) não refaz a busca; fora delas, refaz', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const halo = addHalo()
    document.body.insertAdjacentHTML('beforeend', '<div data-guide-overlay="" id="painel"></div><button data-guide="menu.area.empresa">Empresa</button><a class="hidden" data-guide="menu.item.configuracoes">Configurações</a>')
    render(<Harness ids={['menu.item.configuracoes']} />)
    document.querySelector('a.hidden')!.classList.remove('hidden')
    // Ex.: o chat do painel do guia recebendo texto em streaming.
    document.getElementById('painel')!.append(document.createElement('p'))
    await frame(halo, 2)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('opener')
    document.body.append(document.createElement('section'))
    await frame(halo, 2)
    expect(ringOf('menu.item.configuracoes')?.getAttribute('data-state')).toBe('found')
  })

  it('ao desmontar, nenhum quadro fica marcado e mudanças da tela não fazem mais nada', async () => {
    const halo = addHalo()
    const view = render(
      <>
        <div data-guide="dashboard.filtros">Filtros</div>
        <Harness ids={['dashboard.filtros']} />
      </>,
    )
    await frame(halo)
    view.unmount()
    expect(queue.every((entry) => entry.cancelled)).toBe(true)
    await frame(halo)
    expect(queue).toEqual([])
  })
})
