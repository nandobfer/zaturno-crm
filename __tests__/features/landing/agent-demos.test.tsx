/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'

const motion = vi.hoisted(() => ({ reduced: false, inView: true }))
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>()
  return { ...actual, useReducedMotion: () => motion.reduced, useInView: () => motion.inView }
})

import { DEMO_HOLD_MS, DEMO_STEP_MS, useDemoLoop } from '@/features/landing/components/agents/demos/useDemoLoop'
import { assistantPosition } from '@/features/landing/components/agents/demos/AssistantDemo'
import { classifierOrder } from '@/features/landing/components/agents/demos/ClassifierDemo'
import { AttendantDemo } from '@/features/landing/components/agents/demos/AttendantDemo'
import { DEFAULT_AGENT_PAGES } from '@/features/landing/agent-pages-content'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  motion.reduced = false
  motion.inView = true
})

describe('loop das demonstrações (ZC-58)', () => {
  it('avança um passo por intervalo, segura o quadro final e recomeça', () => {
    const { result } = renderHook(() => useDemoLoop(2))
    expect(result.current.step).toBe(0)
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS))
    expect(result.current.step).toBe(1)
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS))
    expect(result.current.step).toBe(2)
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS))
    expect(result.current.step).toBe(2)
    act(() => void vi.advanceTimersByTime(DEMO_HOLD_MS - DEMO_STEP_MS))
    expect(result.current.step).toBe(0)
  })

  it('fora da tela fica parada no passo em que estava', () => {
    const { result, rerender } = renderHook(() => useDemoLoop(4))
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS))
    motion.inView = false
    rerender()
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS * 5))
    expect(result.current).toMatchObject({ step: 1, playing: false })
  })

  it('movimento reduzido: estado final, sem loop', () => {
    motion.reduced = true
    const { result } = renderHook(() => useDemoLoop(3))
    expect(result.current).toMatchObject({ step: 3, playing: false, reduced: true })
    act(() => void vi.advanceTimersByTime(DEMO_HOLD_MS * 3))
    expect(result.current.step).toBe(3)
  })

  it('Atendente: "digitando" só antes de uma mensagem do agente, enquanto a demo anda', () => {
    const script = DEFAULT_AGENT_PAGES.atendente.demonstracao.roteiro
    render(<AttendantDemo caption="legenda" script={script} />)
    // Passo 0: a próxima é do cliente.
    expect(screen.queryByTestId('attendant-typing')).toBeNull()
    act(() => void vi.advanceTimersByTime(DEMO_STEP_MS))
    expect(script.mensagens[1]!.autor).toBe('agente')
    expect(screen.getByTestId('attendant-typing')).toBeTruthy()
  })

  it('Classificador reordena por nota no fim; Assistente encontra a cena e o passo de cada momento', () => {
    const clientes = [
      { id: 'a', nome: 'A', classe: 'X', nota: 10, sinal: 's', indicado: false },
      { id: 'b', nome: 'B', classe: 'X', nota: 90, sinal: 's', indicado: true },
    ]
    expect(classifierOrder(clientes, false).map((c) => c.id)).toEqual(['a', 'b'])
    expect(classifierOrder(clientes, true).map((c) => c.id)).toEqual(['b', 'a'])
    const cenas = DEFAULT_AGENT_PAGES.assistente.demonstracao.roteiro.cenas
    // Cada cena padrão tem 2 ações: 4 passos (pedido, 2 ações, resposta).
    expect(assistantPosition(cenas, 0)).toEqual({ scene: 0, local: 0 })
    expect(assistantPosition(cenas, 4)).toEqual({ scene: 0, local: 4 })
    expect(assistantPosition(cenas, 5)).toEqual({ scene: 1, local: 1 })
    expect(assistantPosition(cenas, 8)).toEqual({ scene: 1, local: 4 })
  })
})
