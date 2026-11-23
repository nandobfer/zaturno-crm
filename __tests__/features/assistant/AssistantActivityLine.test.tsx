/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

/**
 * Linha única de atividade (ZC-25): com movimento reduzido, a troca de rótulo não recebe animação (sem
 * initial/animate/exit/transition); sem ele, recebe o deslocamento curto. Mock próprio do framer-motion que registra
 * as props do rótulo e devolve `useReducedMotion` nos dois valores.
 */

const motionState = vi.hoisted(() => ({ reduced: false, label: [] as Array<Record<string, unknown>> }))

vi.mock('framer-motion', () => {
  const MOTION_PROPS = new Set(['initial', 'animate', 'exit', 'variants', 'transition', 'layout'])
  const motion = new Proxy(
    {},
    {
      get: (_target, tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
          if (props['data-testid'] === 'assistant-activity-label') motionState.label.push(props)
          const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
          return React.createElement(tag, domProps, children)
        },
    },
  )
  return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, useReducedMotion: () => motionState.reduced }
})

import { AssistantActivityLine } from '@/features/assistant/components/chat/AssistantActivityLine'
import type { AssistantStepPart } from '@/features/assistant/types'

const step = (id: string, label: string, overrides: Partial<AssistantStepPart> = {}): AssistantStepPart => ({ type: 'step', id, label, state: 'done', errorCode: null, confirmation: null, ...overrides })

beforeEach(() => {
  motionState.label = []
})
afterEach(cleanup)

describe('troca de rótulo da linha única', () => {
  it('sem movimento reduzido: o rótulo novo entra com fade e deslocamento curto', () => {
    motionState.reduced = false
    render(<AssistantActivityLine steps={[step('s1', 'Consultando clientes'), step('s2', 'Consultando a agenda', { state: 'running' })]} />)
    const props = motionState.label.at(-1)!
    expect(props.initial).toEqual({ opacity: 0, y: 5 })
    expect(props.animate).toEqual({ opacity: 1, y: 0 })
    expect(props.exit).toEqual({ opacity: 0, y: -5 })
    expect(props.transition).toMatchObject({ duration: 0.16 })
  })

  it('com movimento reduzido: nenhuma animação de troca (sem deslocamento, exit nem transition)', () => {
    motionState.reduced = true
    render(<AssistantActivityLine steps={[step('s1', 'Consultando clientes'), step('s2', 'Consultando a agenda', { state: 'running' })]} />)
    const props = motionState.label.at(-1)!
    expect(props.initial).toBe(false)
    expect(props.animate).toBeUndefined()
    expect(props.exit).toBeUndefined()
    expect(props.transition).toBeUndefined()
    expect(screen.getByTestId('assistant-activity-label').textContent).toBe('Consultando a agenda…')
  })

  it('falha: a frase amigável fica na mesma linha do passo, sem parágrafo extra', () => {
    render(<AssistantActivityLine steps={[step('s1', 'Atualizando usuários', { state: 'error', errorCode: 'FORBIDDEN' }), step('s2', 'Consultando clientes')]} />)
    const failure = screen.getByTestId('assistant-activity-failure')
    expect(failure.textContent).toContain('Seu perfil não permite fazer isso por aqui.')
    expect(failure.parentElement).toBe(screen.getByTestId('assistant-activity-label').parentElement!.parentElement)
    expect(screen.getByTestId('assistant-step').querySelector('p')).toBeNull()
  })
})
