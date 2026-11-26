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

  it('aba desconhecida sai só depois de uma busca nova que confirma a ausência (guia arquivado/conversa excluída)', async () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 's-guia'], active: 's-guia' }))
    let resolve: (list: AssistantSessionDto[]) => void = () => undefined
    const verify = vi.fn(() => new Promise<AssistantSessionDto[]>((done) => (resolve = done)))
    renderHook(() => useAssistantTabs([session('c1')], verify))
    // Enquanto a busca não volta, a lista em cache não fecha nada.
    expect(stored()).toEqual({ open: ['c1', 's-guia'], active: 's-guia' })
    expect(verify).toHaveBeenCalledTimes(1)
    await act(async () => resolve([session('c1')]))
    expect(stored()).toEqual({ open: ['c1'], active: 'c1' })
  })

  it('busca que falha não fecha nenhuma aba', async () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'x'], active: 'x' }))
    const verify = vi.fn(async () => {
      throw new Error('rede')
    })
    renderHook(() => useAssistantTabs([session('c1')], verify))
    await act(async () => undefined)
    expect(verify).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
  })

  it('regressão: duas abas do navegador — a outra, com a lista em cache velha, não fecha a conversa recém-criada', async () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1'], active: 'c1' }))
    const verifyA = vi.fn(async () => [session('c1'), session('x')])
    const verifyB = vi.fn(async () => [session('c1'), session('x')])
    // A criou `x` (já no cache dela); B nunca soube de `x`.
    const a = renderHook(() => useAssistantTabs([session('c1'), session('x')], verifyA))
    renderHook(() => useAssistantTabs([session('c1')], verifyB))
    await act(async () => a.result.current.open('x'))
    await act(async () => undefined)
    expect(stored()).toEqual({ open: ['c1', 'x'], active: 'x' })
    expect(verifyB).toHaveBeenCalledTimes(1)
    expect(verifyA).not.toHaveBeenCalled()
  })

  it('close: fecha a aba pelas abas atuais e ignora id que não está aberto', () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'c2'], active: 'c2' }))
    const { result } = renderHook(() => useAssistantTabs([session('c1'), session('c2')]))
    const writes = vi.spyOn(window.localStorage, 'setItem')
    act(() => result.current.close('outra'))
    expect(writes).not.toHaveBeenCalled()
    expect(stored()).toEqual({ open: ['c1', 'c2'], active: 'c2' })
    act(() => result.current.close('c2'))
    expect(stored()).toEqual({ open: ['c1'], active: 'c1' })
  })

  it('aba aberta enquanto a verificação anterior está pendente não se perde', async () => {
    window.localStorage.setItem(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify({ open: ['c1', 'gone'], active: 'gone' }))
    let resolve: (list: AssistantSessionDto[]) => void = () => undefined
    const verify = vi.fn(() => new Promise<AssistantSessionDto[]>((done) => (resolve = done)))
    const { result } = renderHook(() => useAssistantTabs([session('c1'), session('c2')], verify))
    act(() => result.current.open('c2'))
    await act(async () => resolve([session('c1'), session('c2')]))
    expect(stored()).toEqual({ open: ['c1', 'c2'], active: 'c2' })
  })
})
