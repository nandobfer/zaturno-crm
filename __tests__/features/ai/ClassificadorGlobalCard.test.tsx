/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ enabled: true, mutate: vi.fn(), saveOptions: null as null | { successMessage?: (saved: { settings: { enabled: boolean } }) => string } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/ai/hooks/useAi', () => ({
  useAiFeature: () => ({ isLoading: false, isError: false, data: { settings: { enabled: mocks.enabled }, isDefault: false, availability: { available: mocks.enabled, reason: null }, updatedAt: null } }),
  useSaveAiFeature: (_feature: string, options: typeof mocks.saveOptions) => {
    mocks.saveOptions = options
    return { mutate: mocks.mutate, isPending: false }
  },
}))

import { ClassificadorGlobalCard, CLASSIFICADOR_GLOBAL_OFF_NOTICE, CLASSIFICADOR_GLOBAL_OFF_TOAST, CLASSIFICADOR_GLOBAL_ON_TOAST } from '@/features/ai/components/classificador/ClassificadorGlobalCard'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.enabled = true
})

describe('interruptor global do Agente Classificador (Integrações › IA)', () => {
  it('desligar pede confirmação e só grava depois dela', () => {
    render(<ClassificadorGlobalCard readOnly={false} />)
    fireEvent.click(screen.getByRole('switch'))
    expect(mocks.mutate).not.toHaveBeenCalled()
    expect(screen.getByText('Desligar o Agente Classificador?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    expect(mocks.mutate).toHaveBeenCalledWith({ enabled: false }, expect.anything())
  })

  it('ligar grava na hora; desligado mostra o aviso', () => {
    mocks.enabled = false
    render(<ClassificadorGlobalCard readOnly={false} />)
    expect(screen.getByText(CLASSIFICADOR_GLOBAL_OFF_NOTICE)).toBeTruthy()
    fireEvent.click(screen.getByRole('switch'))
    expect(mocks.mutate).toHaveBeenCalledWith({ enabled: true }, expect.anything())
  })

  it('o toast diz se ligou ou desligou em todas as empresas', () => {
    render(<ClassificadorGlobalCard readOnly={false} />)
    expect(mocks.saveOptions?.successMessage?.({ settings: { enabled: true } })).toBe(CLASSIFICADOR_GLOBAL_ON_TOAST)
    expect(mocks.saveOptions?.successMessage?.({ settings: { enabled: false } })).toBe(CLASSIFICADOR_GLOBAL_OFF_TOAST)
  })

  it('somente leitura não altera', () => {
    render(<ClassificadorGlobalCard readOnly />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })
})
