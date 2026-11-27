/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * `motion.*` vira a tag HTML e guarda as props de animação recebidas (pelo efeito ou pelo `data-testid`), para o teste
 * afirmar o que o Framer Motion receberia; `AnimatePresence` e `useIsPresent` são os reais.
 */
const motion = vi.hoisted(() => ({ reduced: false, holdExit: false, props: new Map<string, Record<string, unknown>>(), pendingExits: [] as Array<() => void> }))
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>()
  const { createElement, useEffect } = await import('react')
  const MOTION_PROPS = new Set(['initial', 'animate', 'exit', 'transition', 'variants', 'onAnimationComplete', 'layout', 'layoutId'])
  const cache: Record<string, (props: Record<string, unknown>) => unknown> = {}
  const passthrough = (tag: string) =>
    function Motion({ children, ...props }: Record<string, unknown> & { children?: unknown }) {
      const key = (props['data-agents-highlight'] ?? props['data-testid']) as string | undefined
      if (key) motion.props.set(key, props)
      // Saída: com `holdExit`, a saída fica "animando" até o teste liberar (a janela de 200 ms da camada real).
      const [isPresent, safeToRemove] = actual.usePresence()
      useEffect(() => {
        if (isPresent || !safeToRemove) return
        if (motion.holdExit) motion.pendingExits.push(safeToRemove)
        else safeToRemove()
      }, [isPresent, safeToRemove])
      return createElement(tag, Object.fromEntries(Object.entries(props).filter(([name]) => !MOTION_PROPS.has(name))), children as never)
    }
  return { ...actual, useReducedMotion: () => motion.reduced, motion: new Proxy({}, { get: (_, tag: string) => (cache[tag] ??= passthrough(tag)) }) }
})

import { LandingHeader } from '@/features/landing/components/LandingHeader'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import { DEFAULT_AGENTS_HIGHLIGHT, type AgentsHighlightConfig } from '@/features/landing/agents-highlight-schema'
import { landingAgentsNav } from '@/features/landing/utils/agent-nav'
import { landingCtas } from '@/features/landing/utils/landing-cta'
import {
  AGENTS_HIGHLIGHT_SEEN_KEY,
  agentsHighlightParams,
  markAgentsHighlightSeen,
  readAgentsHighlightSeen,
  resumedParams,
  startedCycles,
} from '@/features/landing/utils/agents-highlight'

const ctas = landingCtas({ signedIn: false, signupOpen: true, labels: content.botoes })
const agents = landingAgentsNav(content.agentes, null)
const ON: AgentsHighlightConfig = { ...DEFAULT_AGENTS_HIGHLIGHT, repeticao: 'continua' }

const renderHeader = (highlight: AgentsHighlightConfig) => render(<LandingHeader ctas={ctas} nav={[]} agents={agents} highlight={highlight} />)
const header = () => within(screen.getByTestId('landing-header'))
const trigger = () => header().getByRole('button', { name: 'Agentes' })
const layer = () => document.querySelector('[data-agents-highlight]')
const propsOf = (key: string) => motion.props.get(key) as { initial?: unknown; animate: Record<string, unknown>; transition: Record<string, unknown>; onAnimationComplete?: () => void }
const hasKeyframes = (animate: Record<string, unknown>) => Object.values(animate).some(Array.isArray)

beforeEach(() => {
  motion.reduced = false
  motion.holdExit = false
  motion.pendingExits = []
  motion.props.clear()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(cleanup)

describe('parâmetros do destaque (ZC-61)', () => {
  it('intensidade, velocidade, cor e repetições viram parâmetros fixos (só tokens do DS)', () => {
    expect(agentsHighlightParams(DEFAULT_AGENTS_HIGHLIGHT)).toEqual({ color: 'var(--zaturno-destaque)', rest: 0.35, peak: 0.7, scale: 1.12, duration: 2.2, delay: 1, repeat: 2, repeatDelay: 1.1 })
    const strong = agentsHighlightParams({ ...DEFAULT_AGENTS_HIGHLIGHT, intensidade: 'forte', ritmo: 'rapido', cor: 'descoberta', repeticao: 'continua' })
    expect(strong).toMatchObject({ color: 'var(--sp-background-discovery-bold)', peak: 0.95, duration: 1.4, repeat: Infinity })
  })

  it('"já vi": sessão e sempre guardam; página e continua não guardam; armazenamento bloqueado não quebra', () => {
    const storages = { session: window.sessionStorage, local: window.localStorage }
    markAgentsHighlightSeen('pagina', storages)
    markAgentsHighlightSeen('continua', storages)
    expect(window.sessionStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBeNull()
    markAgentsHighlightSeen('sessao', storages)
    expect(readAgentsHighlightSeen('sessao', storages)).toBe(true)
    expect(readAgentsHighlightSeen('sempre', storages)).toBe(false)
    const blocked = { getItem: () => { throw new Error('negado') }, setItem: () => { throw new Error('negado') } }
    expect(readAgentsHighlightSeen('sempre', { local: blocked })).toBe(false)
    expect(() => markAgentsHighlightSeen('sempre', { local: blocked })).not.toThrow()
  })

  it('ciclos começados e retomada: o ciclo interrompido conta, a retomada traz só o que falta e sem o atraso', () => {
    const params = agentsHighlightParams(DEFAULT_AGENTS_HIGHLIGHT)
    expect(startedCycles(0.5, params)).toBe(0)
    expect(startedCycles(1, params)).toBe(1)
    expect(startedCycles(4.4, params)).toBe(2)
    expect(resumedParams(params, 0)).toBe(params)
    expect(resumedParams(params, 2)).toMatchObject({ repeat: 0, delay: 1.1 })
    expect(resumedParams(params, 3)).toBeNull()
    const endless = agentsHighlightParams({ ...DEFAULT_AGENTS_HIGHLIGHT, repeticao: 'continua' })
    expect(resumedParams(endless, 40)).toMatchObject({ repeat: Infinity, delay: 1.1 })
  })
})

describe('destaque do botão Agentes no topo (ZC-61)', () => {
  it('desligado: o botão fica como antes, sem envoltório, camada nem ponto no celular', () => {
    renderHeader({ ...ON, ativo: false })
    expect(trigger().parentElement?.getAttribute('data-testid')).toBeNull()
    expect(screen.queryByTestId('agents-highlight')).toBeNull()
    expect(layer()).toBeNull()
    expect(screen.queryByTestId('agents-highlight-dot')).toBeNull()
  })

  it('ligado: camada decorativa (aria-hidden, sem clique) com o efeito escolhido, nome do botão intacto', async () => {
    renderHeader({ ...ON, efeito: 'anel' })
    await waitFor(() => expect(layer()).not.toBeNull())
    expect(layer()!.getAttribute('data-agents-highlight')).toBe('anel')
    expect(layer()!.getAttribute('aria-hidden')).toBe('true')
    expect(layer()!.className).toContain('pointer-events-none')
    expect(layer()!.getAttribute('data-motion')).toBe('loop')
    expect(trigger().textContent).toBe('Agentes')
  })

  it('o menu continua funcionando: abre (some o destaque), Esc e clique fora fecham', async () => {
    renderHeader({ ...ON, aposAbrir: 'continua' })
    await waitFor(() => expect(layer()).not.toBeNull())
    fireEvent.click(trigger())
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    await waitFor(() => expect(layer()).toBeNull())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(trigger().getAttribute('aria-expanded')).toBe('false'))
    // O Esc devolve o foco ao botão: com foco o destaque fica quieto; "Continua destacando" volta ao sair dele.
    expect(document.activeElement).toBe(trigger())
    expect(layer()).toBeNull()
    fireEvent.blur(trigger())
    await waitFor(() => expect(layer()).not.toBeNull())
    fireEvent.click(trigger())
    fireEvent.pointerDown(document.body)
    await waitFor(() => expect(trigger().getAttribute('aria-expanded')).toBe('false'))
  })

  it('"Algumas vezes e para": depois das chamadas a camada sai e o botão volta ao normal (sem gravar o já vi)', async () => {
    renderHeader({ ...DEFAULT_AGENTS_HIGHLIGHT, pulsos: 1, atrasoSegundos: 0 })
    expect(screen.getByTestId('agents-highlight').contains(trigger())).toBe(true)
    await waitFor(() => expect(layer()).not.toBeNull())
    expect(propsOf('aura').transition).toMatchObject({ repeat: 0, delay: 0 })
    act(() => propsOf('aura').onAnimationComplete!())
    await waitFor(() => expect(layer()).toBeNull())
    expect(window.sessionStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBeNull()
  })

  it.each(['aura', 'anel', 'brilho', 'sublinhado'] as const)('movimento reduzido (%s): só o realce parado, sem quadros nem repetição; normal: quadros e repetição', async (efeito) => {
    motion.reduced = true
    renderHeader({ ...ON, efeito })
    await waitFor(() => expect(layer()).not.toBeNull())
    const still = propsOf(efeito)
    expect(still.initial).toBe(false)
    expect(hasKeyframes(still.animate)).toBe(false)
    expect(still.transition).toEqual({ duration: 0 })
    expect(still.onAnimationComplete).toBeUndefined()
    cleanup()
    motion.reduced = false
    motion.props.clear()
    renderHeader({ ...ON, efeito })
    await waitFor(() => expect(layer()).not.toBeNull())
    const moving = propsOf(efeito)
    expect(hasKeyframes(moving.animate)).toBe(true)
    expect(moving.transition).toMatchObject({ repeat: Infinity, duration: 2.2, delay: 1 })
  })

  it('movimento reduzido no celular: o ponto fica parado, sem quadros nem repetição', async () => {
    motion.reduced = true
    renderHeader(ON)
    await waitFor(() => expect(screen.queryByTestId('agents-highlight-dot')).not.toBeNull())
    const still = propsOf('agents-highlight-dot')
    expect(hasKeyframes(still.animate)).toBe(false)
    expect(still.transition).toEqual({ duration: 0 })
    cleanup()
    motion.reduced = false
    motion.props.clear()
    renderHeader(ON)
    await waitFor(() => expect(screen.queryByTestId('agents-highlight-dot')).not.toBeNull())
    expect(hasKeyframes(propsOf('agents-highlight-dot').animate)).toBe(true)
    expect(propsOf('agents-highlight-dot').transition).toMatchObject({ repeat: Infinity })
  })

  it.each([
    ['aura', '-z-10'],
    ['anel', '-z-10'],
    ['sublinhado', '-z-10'],
  ] as const)('ordem de pintura (%s): envoltório isolado, camada antes do botão e atrás dele', async (efeito, z) => {
    renderHeader({ ...ON, efeito })
    await waitFor(() => expect(layer()).not.toBeNull())
    const frame = screen.getByTestId('agents-highlight')
    expect(frame.classList.contains('isolate')).toBe(true)
    expect(frame.classList.contains('relative')).toBe(true)
    expect(frame.lastElementChild).toBe(trigger())
    expect(frame.firstElementChild!.contains(layer())).toBe(true)
    expect(frame.firstElementChild!.nextElementSibling).toBe(trigger())
    expect(layer()!.classList.contains(z)).toBe(true)
  })

  it('ordem de pintura (brilho): o reflexo fica por cima do botão, recortado pelo contorno', async () => {
    renderHeader({ ...ON, efeito: 'brilho' })
    await waitFor(() => expect(layer()).not.toBeNull())
    const frame = screen.getByTestId('agents-highlight')
    expect(frame.classList.contains('isolate')).toBe(true)
    const clip = frame.firstElementChild!
    expect(clip.nextElementSibling).toBe(trigger())
    expect(['z-10', 'overflow-hidden', 'rounded-100', 'pointer-events-none'].every((cls) => clip.classList.contains(cls))).toBe(true)
    expect(clip.getAttribute('aria-hidden')).toBe('true')
  })

  it('hover esmaece o realce e ele volta ao tirar o mouse', async () => {
    renderHeader(ON)
    await waitFor(() => expect(layer()).not.toBeNull())
    fireEvent.pointerEnter(screen.getByTestId('agents-highlight'))
    await waitFor(() => expect(layer()).toBeNull())
    fireEvent.pointerLeave(screen.getByTestId('agents-highlight'))
    await waitFor(() => expect(layer()).not.toBeNull())
  })

  it('aba escondida para a animação; ao voltar, o realce volta', async () => {
    let hidden = false
    const spy = vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    try {
      renderHeader(ON)
      await waitFor(() => expect(layer()).not.toBeNull())
      hidden = true
      act(() => void document.dispatchEvent(new Event('visibilitychange')))
      await waitFor(() => expect(layer()).toBeNull())
      expect(screen.queryByTestId('agents-highlight-dot')).toBeNull()
      hidden = false
      act(() => void document.dispatchEvent(new Event('visibilitychange')))
      await waitFor(() => expect(layer()).not.toBeNull())
    } finally {
      spy.mockRestore()
    }
  })

  it('pausas não recomeçam a chamada: depois do hover no 2º pulso, só o que falta (sem o atraso), até o teto', async () => {
    let now = 0
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      // 3 pulsos de 2,2 s com pausa de 1,1 s e 1 s de atraso: aos 4,4 s o 2º pulso está no meio.
      renderHeader({ ...DEFAULT_AGENTS_HIGHLIGHT })
      await waitFor(() => expect(layer()).not.toBeNull())
      expect(propsOf('aura').transition).toMatchObject({ repeat: 2, delay: 1 })
      const frame = screen.getByTestId('agents-highlight')
      now = 4400
      fireEvent.pointerEnter(frame)
      await waitFor(() => expect(layer()).toBeNull())
      fireEvent.pointerLeave(frame)
      await waitFor(() => expect(layer()).not.toBeNull())
      expect(propsOf('aura').transition).toMatchObject({ repeat: 0, delay: 1.1 })
      // Interrompido de novo no último: a chamada acabou e o hover seguinte não traz mais pulsos.
      now = 4400 + 1500
      fireEvent.pointerEnter(frame)
      await waitFor(() => expect(layer()).toBeNull())
      fireEvent.pointerLeave(frame)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(layer()).toBeNull()
    } finally {
      clock.mockRestore()
    }
  })

  it('reentrada durante a saída: a contagem rearma e soma os dois trechos, sem passar do teto de pulsos', async () => {
    let now = 0
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    motion.holdExit = true
    try {
      renderHeader({ ...DEFAULT_AGENTS_HIGHLIGHT })
      await waitFor(() => expect(layer()).not.toBeNull())
      const frame = screen.getByTestId('agents-highlight')
      const shown = layer()
      // Hover no 2º pulso (conta 2) e saída do cursor antes de a camada terminar de sair: volta a mesma instância.
      now = 4400
      fireEvent.pointerEnter(frame)
      fireEvent.pointerLeave(frame)
      await waitFor(() => expect(propsOf('aura').transition).toMatchObject({ repeat: 0, delay: 1.1 }))
      expect(layer()).toBe(shown)
      // Novo hover no último pulso: conta mais 1, a chamada acaba e nada volta depois.
      now = 4400 + 1500
      fireEvent.pointerEnter(frame)
      act(() => motion.pendingExits.splice(0).forEach((release) => release()))
      await waitFor(() => expect(layer()).toBeNull())
      motion.holdExit = false
      fireEvent.pointerLeave(frame)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(layer()).toBeNull()
    } finally {
      clock.mockRestore()
    }
  })

  it('"Para até fechar o navegador": abrir grava o já vi e a próxima visita não destaca', async () => {
    renderHeader({ ...ON, aposAbrir: 'sessao' })
    await waitFor(() => expect(layer()).not.toBeNull())
    fireEvent.click(trigger())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(trigger().getAttribute('aria-expanded')).toBe('false'))
    expect(window.sessionStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBe('1')
    await waitFor(() => expect(layer()).toBeNull())
    cleanup()
    renderHeader({ ...ON, aposAbrir: 'sessao' })
    expect(layer()).toBeNull()
    expect(screen.queryByTestId('agents-highlight-dot')).toBeNull()
  })

  it('"Para nesta página": abrir o menu para o realce sem gravar nada no navegador; a próxima visita destaca de novo', async () => {
    renderHeader({ ...ON, aposAbrir: 'pagina' })
    await waitFor(() => expect(layer()).not.toBeNull())
    fireEvent.click(trigger())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(trigger().getAttribute('aria-expanded')).toBe('false'))
    fireEvent.blur(trigger())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(layer()).toBeNull()
    expect(window.sessionStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBeNull()
    expect(window.localStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBeNull()
    cleanup()
    renderHeader({ ...ON, aposAbrir: 'pagina' })
    await waitFor(() => expect(layer()).not.toBeNull())
  })

  it('"Não destaca mais neste navegador": guarda no armazenamento permanente', async () => {
    window.localStorage.setItem(AGENTS_HIGHLIGHT_SEEN_KEY, '1')
    renderHeader({ ...ON, aposAbrir: 'sempre' })
    expect(layer()).toBeNull()
    cleanup()
    renderHeader({ ...ON, aposAbrir: 'sessao' })
    await waitFor(() => expect(layer()).not.toBeNull())
  })

  it('celular: ponto no botão do menu só com "Também no celular"; abrir o menu tira o ponto e marca o título', async () => {
    renderHeader({ ...ON, celular: false })
    await waitFor(() => expect(layer()).not.toBeNull())
    expect(screen.queryByTestId('agents-highlight-dot')).toBeNull()
    cleanup()
    renderHeader(ON)
    await waitFor(() => expect(screen.queryByTestId('agents-highlight-dot')).not.toBeNull())
    const menu = header().getByRole('button', { name: 'Abrir menu' })
    expect(menu.contains(screen.getByTestId('agents-highlight-dot'))).toBe(true)
    fireEvent.click(menu)
    await waitFor(() => expect(screen.queryByTestId('agents-highlight-dot')).toBeNull())
    expect(screen.getByTestId('agents-highlight-title-dot').getAttribute('aria-hidden')).toBe('true')
  })
})
