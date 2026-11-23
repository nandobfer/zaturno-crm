import { describe, expect, it } from 'vitest'
import { groupAssistantParts, summarizeActivity } from '@/features/assistant/activity'
import type { AssistantPart, AssistantStepPart } from '@/features/assistant/types'

/** Agrupamento dos passos numa linha única (ZC-25): consolidação só de renderização. */

const step = (id: string, overrides: Partial<AssistantStepPart> = {}): AssistantStepPart => ({ type: 'step', id, label: `Passo ${id}`, state: 'done', errorCode: null, confirmation: null, ...overrides })

describe('linha única dos passos do assistente', () => {
  it('9 passos seguidos viram um bloco só, com o último como atual', () => {
    const parts: AssistantPart[] = Array.from({ length: 9 }, (_, index) => step(`s${index + 1}`))
    const segments = groupAssistantParts(parts)
    expect(segments).toHaveLength(1)
    expect(segments[0]).toMatchObject({ kind: 'activity', key: 's1' })
    const summary = summarizeActivity((segments[0] as { steps: AssistantStepPart[] }).steps)
    expect(summary.count).toBe(9)
    expect(summary.current.id).toBe('s9')
    expect(summary.failureCode).toBeNull()
  })

  it('passo com confirmação vira card e quebra o bloco', () => {
    const confirmation = { actionId: 'act-1', summary: 'Exclui', status: 'pending' as const }
    const segments = groupAssistantParts([step('a'), step('b'), step('c', { confirmation }), step('d')])
    expect(segments.map((segment) => segment.kind)).toEqual(['activity', 'confirmation', 'activity'])
    expect(segments[2]).toMatchObject({ key: 'd' })
  })

  it('texto entre passos separa os blocos', () => {
    const segments = groupAssistantParts([step('a'), { type: 'text', text: 'Achei.' }, step('b')])
    expect(segments.map((segment) => segment.kind)).toEqual(['activity', 'text', 'activity'])
  })

  it('falha no meio continua no resumo depois de outros passos darem certo (a mais recente)', () => {
    const summary = summarizeActivity([step('a', { state: 'error', errorCode: 'NOT_FOUND' }), step('b', { state: 'error', errorCode: 'FORBIDDEN' }), step('c')])
    expect(summary.current.id).toBe('c')
    expect(summary.failureCode).toBe('FORBIDDEN')
  })

  it('sem partes, nenhum segmento', () => {
    expect(groupAssistantParts([])).toEqual([])
  })
})
