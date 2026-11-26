/** @vitest-environment happy-dom */

import { act, renderHook, waitFor } from '@testing-library/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { describe, expect, it, vi } from 'vitest'
import { useFeatureForm } from '@/features/ai/components/useFeatureForm'
import { DEFAULT_SUMMARY_FEATURE, summaryFeatureSchema, type SummaryFeatureSettings } from '@/features/ai/schemas'

/** Fiação da lista de fallbacks (ZC-44) no formulário real de um uso de IA: valor, alteração e erros por item. */

const saved: SummaryFeatureSettings = { ...DEFAULT_SUMMARY_FEATURE, enabled: true, provider: 'openai', model: 'gpt-5', fallbacks: [] }
const reserva = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }

function setup() {
  const onDirtyChange = vi.fn()
  const hook = renderHook(() => useFeatureForm<SummaryFeatureSettings>(zodResolver(summaryFeatureSchema), DEFAULT_SUMMARY_FEATURE, saved, onDirtyChange))
  return { ...hook, onDirtyChange }
}

describe('useFeatureForm com a lista de fallbacks', () => {
  it('o salvo chega ao cartão com a lista (vazia) e adicionar um fallback reflete no valor e marca alterado', async () => {
    const { result, onDirtyChange } = setup()
    await waitFor(() => expect(result.current.modelValue.provider).toBe('openai'))
    expect(result.current.modelValue.fallbacks).toEqual([])
    expect(result.current.dirty).toBe(false)

    act(() => result.current.setModel({ fallbacks: [reserva] }))
    await waitFor(() => expect(result.current.modelValue.fallbacks).toEqual([reserva]))
    expect(result.current.form.getValues('fallbacks')).toEqual([reserva])
    expect(result.current.dirty).toBe(true)
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  })

  it('item sem modelo: o erro do schema chega no índice do item', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.modelValue.provider).toBe('openai'))

    act(() => result.current.setModel({ fallbacks: [reserva, { provider: 'gemini', model: null, variant: null }] }))
    await waitFor(() => expect(result.current.modelErrors.fallbacks?.[1]?.model).toBe('Selecione o modelo de reserva'))
    expect(result.current.modelErrors.fallbacks?.[0]).toBeUndefined()
  })
})
