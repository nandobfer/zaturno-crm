/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { ASSISTANT_TABS_STORAGE_KEY } from '@/features/assistant/constants'
import { openAssistantTab, useAssistantTabs, withTabOpened } from '@/features/assistant/hooks/useAssistantTabs'
import type { AssistantSessionDto } from '@/features/assistant/types'
import { readStoredPreference, writeStoredPreference } from '@/hooks/useStoredPreference'

const session = (id: string): AssistantSessionDto => ({
  id,
  title: id,
  summary: '',
  titleSource: 'auto',
  status: 'idle',
  archived: false,
  messageCount: 0,
  lastMessageAt: '2026-11-22T10:00:00.000Z',
  createdAt: '2026-11-22T10:00:00.000Z',
  tipo: 'conversa',
  guia: null,
})

const stored = () => JSON.parse(window.localStorage.getItem(ASSISTANT_TABS_STORAGE_KEY) ?? 'null')

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('abas do chat do assistente (ZC-24)', () => {
  it('withTabOpened: acrescenta no fim e ativa, sem repetir, até 6 abas', () => {
    expect(withTabOpened({ open: ['a', 'b'], active: 'a' }, 'c')).toEqual({ open: ['a', 'b', 'c'], active: 'c' })
    expect(withTabOpened({ open: ['a', 'b', 'c'], active: 'c' }, 'a')).toEqual({ open: ['b', 'c', 'a'], active: 'a' })
    expect(withTabOpened({ open: ['1', '2', '3', '4', '5', '6'], active: '1' }, '7')).toEqual({ open: ['2', '3', '4', '5', '6', '7'], active: '7' })
  })

  it('openAssistantTab (de fora do painel) grava a aba e o painel montado a recebe na hora', () => {
    const { result } = renderHook(() => useAssistantTabs([session('c1'), session('s-guia')]))
    act(() => openAssistantTab('s-guia'))
    expect(result.current.tabs).toEqual({ open: ['s-guia'], active: 's-guia' })
    expect(stored()).toEqual({ open: ['s-guia'], active: 's-guia' })
  })

  it('localStorage bloqueado (modo privado): abrir a aba do guia preserva as conversas abertas guardadas em memória', () => {
    const blocked = () => {
      throw new Error('bloqueado')
    }
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked)
    writeStoredPreference(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'c2'], active: 'c2' }))
    openAssistantTab('s-guia')
    expect(JSON.parse(readStoredPreference(ASSISTANT_TABS_STORAGE_KEY)!)).toEqual({ open: ['c1', 'c2', 's-guia'], active: 's-guia' })
  })

  it('regressão: com a lista de sessões sendo buscada de novo, a aba recém-aberta não é apagada', () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 's-guia'], active: 's-guia' }))
    const { rerender } = renderHook(({ fresh }) => useAssistantTabs([session('c1')], fresh), { initialProps: { fresh: false } })
    expect(stored()).toEqual({ open: ['c1', 's-guia'], active: 's-guia' })
    // A lista atualizada não traz a sessão (guia arquivado): aí sim a aba sai.
    rerender({ fresh: true })
    expect(stored()).toEqual({ open: ['c1'], active: 'c1' })
  })
})
