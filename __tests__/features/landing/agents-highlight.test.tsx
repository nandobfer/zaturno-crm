/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>()
  return { ...actual, useReducedMotion: () => motion.reduced }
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
} from '@/features/landing/utils/agents-highlight'

const ctas = landingCtas({ signedIn: false, signupOpen: true, labels: content.botoes })
const agents = landingAgentsNav(content.agentes, null)
const ON: AgentsHighlightConfig = { ...DEFAULT_AGENTS_HIGHLIGHT, repeticao: 'continua' }

const renderHeader = (highlight: AgentsHighlightConfig) => render(<LandingHeader ctas={ctas} nav={[]} agents={agents} highlight={highlight} />)
const header = () => within(screen.getByTestId('landing-header'))
const trigger = () => header().getByRole('button', { name: 'Agentes' })
const layer = () => document.querySelector('[data-agents-highlight]')

beforeEach(() => {
  motion.reduced = false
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
    await waitFor(() => expect(layer()).toBeNull())
    expect(window.sessionStorage.getItem(AGENTS_HIGHLIGHT_SEEN_KEY)).toBeNull()
  })

  it('movimento reduzido: sem loop, só o realce parado', async () => {
    motion.reduced = true
    renderHeader(ON)
    await waitFor(() => expect(layer()).not.toBeNull())
    expect(layer()!.getAttribute('data-motion')).toBe('static')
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
