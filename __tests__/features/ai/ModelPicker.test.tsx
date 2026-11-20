/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { ModelPicker } from '@/features/ai/components/ModelPicker'
import { transcriptionModelOptions } from '@/features/ai/utils/transcription-models'

const model = (id: string, name = id) => ({ id, name, variants: [], group: null, contextWindow: null })

function withClient(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>
}

beforeEach(() => {
  mocks.get.mockReset()
  mocks.get.mockResolvedValue({ data: { success: true, data: [model('gemini-3-flash', 'Gemini 3 Flash'), model('gemini-3.5-transcribe', 'Repetido'), model('text-embedding-004')] } })
})
afterEach(() => cleanup())

describe('opções do seletor da transcrição', () => {
  it('Gemini: transcrição dedicada primeiro, depois os que ouvem áudio; repetido só no primeiro; sem modelos que não recebem áudio', () => {
    const options = transcriptionModelOptions('gemini', [model('gemini-3-flash'), model('gemini-3.5-transcribe'), model('text-embedding-004'), model('imagen-4')])
    expect(options.map((option) => [option.id, option.modo])).toEqual([
      ['gemini-3.5-transcribe', 'dedicado'],
      ['gemini-3-flash', 'arquivo'],
    ])
  })

  it('OpenAI: só os modelos de transcrição dedicados', () => {
    const options = transcriptionModelOptions('openai', [model('gpt-4o')])
    expect(options.every((option) => option.modo === 'dedicado')).toBe(true)
    expect(options.map((option) => option.id)).not.toContain('gpt-4o')
  })
})

describe('ModelPicker da transcrição', () => {
  it('Gemini mostra os dois grupos e o item do segundo grupo volta com modo "arquivo"', async () => {
    const onPick = vi.fn()
    render(withClient(<ModelPicker id="m" kind="transcription" provider="gemini" value={null} onPick={onPick} />))
    expect(screen.getByRole('button', { name: 'Atualizar a lista de modelos' })).toBeTruthy()
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/ai/providers/gemini/models'))
    fireEvent.click(screen.getByRole('button', { name: /Escolha o modelo/ }))
    await screen.findByText('Gemini 3 Flash')
    expect(screen.getByText('Modelos de transcrição')).toBeTruthy()
    expect(screen.getByText('Modelos que ouvem áudio')).toBeTruthy()
    expect(screen.queryByText('Repetido')).toBeNull()
    expect(screen.queryByText('text-embedding-004')).toBeNull()
    fireEvent.click(screen.getByText('Gemini 3 Flash'))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'gemini-3-flash', modo: 'arquivo' }))
  })

  it('OpenAI: só o grupo de transcrição, sem "Atualizar" nem chamada à lista do provedor', async () => {
    render(withClient(<ModelPicker id="m" kind="transcription" provider="openai" value={null} onPick={vi.fn()} />))
    expect(screen.queryByRole('button', { name: 'Atualizar a lista de modelos' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Escolha o modelo/ }))
    await screen.findByText('Whisper')
    expect(screen.getByText('Modelos de transcrição')).toBeTruthy()
    expect(screen.queryByText('Modelos que ouvem áudio')).toBeNull()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('falha na lista do provedor não esconde os modelos de transcrição', async () => {
    mocks.get.mockRejectedValue(new Error('down'))
    render(withClient(<ModelPicker id="m" kind="transcription" provider="gemini" value={null} onPick={vi.fn()} />))
    await screen.findByText('Não foi possível listar os modelos que ouvem áudio')
    fireEvent.click(screen.getByRole('button', { name: /Escolha o modelo/ }))
    await screen.findByText('Gemini 3.5 Transcribe')
  })
})
