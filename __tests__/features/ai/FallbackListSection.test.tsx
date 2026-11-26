/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(async () => ({ data: { success: true, data: [] } })) }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { FallbackListSection } from '@/features/ai/components/FallbackListSection'
import type { ProviderModelChoiceValue } from '@/features/ai/components/ProviderModelFields'
import { fallbackListErrors } from '@/features/ai/components/useFeatureForm'
import type { AiProviderStatusDto } from '@/lib/ai/providers'

const status = (id: AiProviderStatusDto['id'], name: string): AiProviderStatusDto => ({
  id,
  integrationId: `ai_${id}` as AiProviderStatusDto['integrationId'],
  name,
  configured: true,
  connected: true,
  supportsTextGeneration: true,
  supportsTools: true,
  supportsImage: true,
  supportsAudio: true,
  supportsTranscription: false,
  supportsFiles: true,
  supportsSampling: true,
  variantLabel: '',
})

const PROVIDERS = [status('openai', 'OpenAI'), status('vercel-gateway', 'Vercel AI Gateway')]

function Harness({ initial = [] as ProviderModelChoiceValue[] }) {
  const [value, setValue] = useState(initial)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <FallbackListSection idPrefix="ai-fallback" value={value} onChange={setValue} providers={PROVIDERS} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </QueryClientProvider>
  )
}

afterEach(cleanup)

describe('FallbackListSection', () => {
  it('lista sem limite: adiciona v\u00e1rios itens vazios, numerados, e leva o foco ao novo item', () => {
    render(<Harness />)
    for (let index = 0; index < 4; index++) fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['1\u00ba fallback', '2\u00ba fallback', '3\u00ba fallback', '4\u00ba fallback'])
    expect(document.activeElement?.getAttribute('aria-label')).toBe('4\u00ba fallback')
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toHaveLength(4)
  })

  it('remover tira o item escolhido, renumera os demais e devolve o foco ao bot\u00e3o de adicionar', () => {
    const a = { provider: 'openai' as const, model: 'gpt-5', variant: null }
    const b = { provider: 'vercel-gateway' as const, model: 'anthropic/claude-sonnet-4.5', variant: null }
    render(<Harness initial={[a, b]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remover 1\u00ba fallback' }))
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual([b])
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['1\u00ba fallback'])
    expect(document.activeElement?.textContent).toContain('Adicionar fallback')
    expect(screen.queryByText('Sem fallback: se o principal falhar, o uso falha.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remover 1\u00ba fallback' }))
    expect(screen.getByText('Sem fallback: se o principal falhar, o uso falha.')).toBeTruthy()
  })
})

describe('fallbackListErrors', () => {
  it('converte os erros do formul\u00e1rio (lista esparsa) em erros por item', () => {
    const sparse: unknown[] = []
    sparse[1] = { model: { message: 'Repetido na lista de fallbacks' } }
    expect(fallbackListErrors(sparse)).toEqual([undefined, { provider: undefined, model: 'Repetido na lista de fallbacks' }])
    expect(fallbackListErrors({ 0: { provider: { message: 'Selecione o provedor de reserva' } } })).toEqual([{ provider: 'Selecione o provedor de reserva', model: undefined }])
    expect(fallbackListErrors(undefined)).toEqual([])
  })
})
