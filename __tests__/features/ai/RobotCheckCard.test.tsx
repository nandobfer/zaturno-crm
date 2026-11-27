/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { RobotCheckCard } from '@/features/ai/components/sales-agent/RobotCheckCard'
import { DEFAULT_SALES_AGENT_FEATURE, salesAgentFeatureSchema, type SalesAgentFeatureSettings } from '@/features/ai/schemas'
import { DEFAULT_ROBOT_INSTRUCTIONS } from '@/features/ai/constants'
import type { AiProviderStatusDto } from '@/lib/ai/providers'

const status = (id: AiProviderStatusDto['id'], name: string): AiProviderStatusDto => ({
  id,
  integrationId: `ai_${id}` as AiProviderStatusDto['integrationId'],
  name,
  configured: true,
  connected: true,
  supportsTextGeneration: id !== 'jev',
  supportsTools: id !== 'jev',
  supportsImage: false,
  supportsAudio: false,
  supportsSampling: id !== 'jev',
  variantLabel: '',
})

function Harness({ initial = DEFAULT_SALES_AGENT_FEATURE }: { initial?: SalesAgentFeatureSettings }) {
  const form = useForm<SalesAgentFeatureSettings>({ resolver: zodResolver(salesAgentFeatureSchema), defaultValues: initial })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <RobotCheckCard form={form} providers={[status('gemini', 'Google'), status('openai', 'OpenAI'), status('jev', 'JEV')]} readOnly={false} />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  mocks.get.mockResolvedValue({ data: { success: true, data: [] } })
})

describe('RobotCheckCard (ZC-69)', () => {
  it('padrão JEV (D6): com as Decisões com o JEV desligadas, avisa que valem só os sinais do CRM', () => {
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'JEV' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/valem só os sinais do CRM/)).toBeTruthy()
    expect((screen.getByLabelText(/Instrução da pergunta/) as HTMLTextAreaElement).value).toBe(DEFAULT_ROBOT_INSTRUCTIONS)
  })

  it('o seletor de provedor aparece só em "Outro provedor"; "O mesmo do agente" não pede provedor', () => {
    render(<Harness />)
    expect(screen.queryByRole('radiogroup', { name: /Provedor de IA/ })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'O mesmo do agente' }))
    expect(screen.queryByText(/valem só os sinais do CRM/)).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Google' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Outro provedor' }))
    expect(screen.getByRole('radio', { name: 'Google' })).toBeTruthy()
  })
})
