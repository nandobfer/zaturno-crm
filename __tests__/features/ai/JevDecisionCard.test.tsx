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
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { JevDecisionCard } from '@/features/ai/components/sales-agent/JevDecisionCard'
import { ProviderModelCard } from '@/features/ai/components/ProviderModelCard'
import { DEFAULT_SALES_AGENT_FEATURE, salesAgentFeatureSchema, type SalesAgentFeatureSettings } from '@/features/ai/schemas'
import type { AiProviderStatusDto } from '@/lib/ai/providers'

const status = (id: AiProviderStatusDto['id'], name: string, patch: Partial<AiProviderStatusDto> = {}): AiProviderStatusDto => ({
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
  ...patch,
})

function withClient(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>
}

function Harness({ providers, readOnly = false, initial = DEFAULT_SALES_AGENT_FEATURE }: { providers: AiProviderStatusDto[]; readOnly?: boolean; initial?: SalesAgentFeatureSettings }) {
  const form = useForm<SalesAgentFeatureSettings>({ resolver: zodResolver(salesAgentFeatureSchema), defaultValues: initial })
  return <JevDecisionCard form={form} providers={providers} readOnly={readOnly} />
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ data: { success: true, data: [{ id: 'jev-latest', name: 'jev-latest', variants: [], group: null, contextWindow: null }] } })
})

describe('JevDecisionCard', () => {
  it('ligar mostra o modelo do JEV e os pontos fixos, sem produto não encontrado', () => {
    render(withClient(<Harness providers={[status('jev', 'JEV')]} />))
    expect(screen.queryByText('Modelo do JEV')).toBeNull()
    fireEvent.click(screen.getByRole('switch'))
    expect(screen.getByText('Modelo do JEV')).toBeTruthy()
    expect(screen.getByText('O cliente pede preço (com o gatilho ligado na empresa)')).toBeTruthy()
    expect(screen.queryByText(/^O cliente .*produto não encontrado/i)).toBeNull()
  })

  it('explica as três faixas com os limiares do código e não fala mais da ferramenta', () => {
    render(withClient(<Harness providers={[status('jev', 'JEV')]} />))
    expect(screen.getByText(/O JEV decide só quando está seguro \(70% ou mais de "sim", ou 30% ou menos\)/)).toBeTruthy()
    expect(screen.queryByText(/ferramenta/i)).toBeNull()
  })

  it('JEV não configurado: avisa com o link para o provedor e não deixa ligar', () => {
    render(withClient(<Harness providers={[status('jev', 'JEV', { configured: false, connected: false })]} />))
    expect(screen.getByText(/O JEV não está configurado/)).toBeTruthy()
    expect(screen.getByText('Abrir o JEV').getAttribute('href')).toBe('/administracao/integracoes/ai_jev')
    expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true)
  })

  it('somente leitura: controles desabilitados', () => {
    render(withClient(<Harness readOnly providers={[status('jev', 'JEV')]} initial={{ ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest', fallback: null } }} />))
    expect(screen.getByRole('switch', { name: 'Decidir com o JEV' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('switch', { name: 'Usar um modelo de reserva (fallback)' }).hasAttribute('disabled')).toBe(true)
    expect((document.getElementById('sales-agent-jev-model') as HTMLButtonElement).disabled).toBe(true)
  })

  it('usa o mesmo seletor compartilhado, sem abas de provedor, e o fallback é outro modelo do JEV', () => {
    render(withClient(<Harness providers={[status('jev', 'JEV')]} initial={{ ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest', fallback: null } }} />))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByText('Modelo de reserva')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Usar um modelo de reserva (fallback)' }))
    expect(screen.getByText('Modelo de reserva')).toBeTruthy()
    expect(document.getElementById('sales-agent-jev-fallback-model')).toBeTruthy()
  })
})

const STANDARD = [status('gemini', 'Google'), status('openai', 'OpenAI'), status('anthropic', 'Anthropic'), status('opencode-go', 'OpenCode Go'), status('deepseek', 'DeepSeek'), status('command-code', 'Command Code'), status('jev', 'JEV')]
const empty = { provider: null, model: null, variant: null, temperature: null, maxOutputTokens: null }

describe('ProviderModelCard', () => {
  it('o JEV não aparece entre os provedores de um uso de IA', () => {
    render(withClient(<ProviderModelCard value={empty} onChange={vi.fn()} providers={[status('gemini', 'Google'), status('jev', 'JEV')]} />))
    expect(screen.getByText('Google')).toBeTruthy()
    expect(screen.queryByText('JEV')).toBeNull()
  })

  it('as abas de provedor seguem a lista padrão', () => {
    render(withClient(<ProviderModelCard value={empty} onChange={vi.fn()} providers={STANDARD} />))
    expect(screen.getAllByRole('radio').map((option) => option.textContent)).toEqual(['Google', 'OpenAI', 'Anthropic', 'OpenCode Go', 'DeepSeek', 'Command Code'])
  })

  it('ligar o fallback revela o mesmo seletor e nasce vazio', () => {
    const onChange = vi.fn()
    render(withClient(<ProviderModelCard value={{ ...empty, fallback: null }} onChange={onChange} providers={STANDARD} />))
    expect(screen.queryByText('Provedor de reserva')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Usar um provedor de reserva (fallback)' }))
    expect(onChange).toHaveBeenCalledWith({ fallback: { provider: null, model: null, variant: null } })
  })

  it('fallback ligado: abas próprias, provedor sem ferramentas travado no Agente Vendedor e erro visível', () => {
    const providers = STANDARD.map((provider) => (provider.id === 'deepseek' ? { ...provider, supportsTools: false } : provider))
    render(withClient(<ProviderModelCard requireTools value={{ ...empty, provider: 'openai', model: 'gpt-5', fallback: { provider: null, model: null, variant: null } }} onChange={vi.fn()} providers={providers} errors={{ fallbackModel: 'Selecione o modelo de reserva' }} />))
    expect(screen.getAllByRole('radiogroup').map((group) => group.getAttribute('aria-label'))).toEqual(['Provedor de IA', 'Provedor de reserva de IA'])
    const fallbackDeepseek = screen.getAllByRole('radio', { name: /DeepSeek/ })[1]!
    expect(fallbackDeepseek.hasAttribute('disabled')).toBe(true)
    expect(fallbackDeepseek.getAttribute('title')).toBe('DeepSeek: não executa as ferramentas do CRM')
    expect(screen.getByText('Selecione o modelo de reserva')).toBeTruthy()
  })

  it('sem a prop de fallback (uso que não oferece) não mostra o interruptor', () => {
    render(withClient(<ProviderModelCard value={empty} onChange={vi.fn()} providers={STANDARD} />))
    expect(screen.queryByRole('switch')).toBeNull()
  })
})
