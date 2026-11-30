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
    expect(screen.getByText('Abrir o JEV').getAttribute('href')).toBe('/administracao/integracoes/provedores-ia/jev')
    expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true)
  })

  it('somente leitura: controles desabilitados e sem adicionar/remover fallback', () => {
    const jev = { enabled: true, model: 'jev-latest', fallbacks: [{ provider: 'jev' as const, model: 'jev-preview', variant: null }] }
    render(withClient(<Harness readOnly providers={[status('jev', 'JEV')]} initial={{ ...DEFAULT_SALES_AGENT_FEATURE, jev }} />))
    expect(screen.getByRole('switch', { name: 'Decidir com o JEV' }).hasAttribute('disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Adicionar fallback' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remover 1º fallback' })).toBeNull()
    expect((document.getElementById('sales-agent-jev-model') as HTMLButtonElement).disabled).toBe(true)
  })

  it('usa o mesmo seletor compartilhado, sem abas de provedor, e cada fallback é outro modelo do JEV', () => {
    render(withClient(<Harness providers={[status('jev', 'JEV')]} initial={{ ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest', fallbacks: [] } }} />))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getByText('Modelos de reserva (fallback)')).toBeTruthy()
    expect(screen.getByText('Sem fallback: se o principal falhar, o uso falha.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    expect(screen.getByRole('group', { name: '1º fallback' })).toBeTruthy()
    expect(document.getElementById('sales-agent-jev-fallback-1-model')).toBeTruthy()
    expect(screen.queryByRole('radiogroup')).toBeNull()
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

  it('a lista nasce vazia e "Adicionar fallback" inclui um item vazio no fim', () => {
    const onChange = vi.fn()
    const first = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }
    const { rerender } = render(withClient(<ProviderModelCard value={{ ...empty, fallbacks: [] }} onChange={onChange} providers={STANDARD} />))
    expect(screen.queryByRole('group', { name: '1º fallback' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    expect(onChange).toHaveBeenLastCalledWith({ fallbacks: [{ provider: null, model: null, variant: null }] })
    rerender(withClient(<ProviderModelCard value={{ ...empty, fallbacks: [first] }} onChange={onChange} providers={STANDARD} />))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    expect(onChange).toHaveBeenLastCalledWith({ fallbacks: [first, { provider: null, model: null, variant: null }] })
  })

  it('itens numerados na ordem das tentativas; remover tira só aquele item', () => {
    const onChange = vi.fn()
    const a = { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null }
    const b = { provider: 'gemini' as const, model: 'gemini-3-flash', variant: null }
    const c = { provider: 'vercel-gateway' as const, model: 'openai/gpt-5', variant: null }
    render(withClient(<ProviderModelCard value={{ ...empty, fallbacks: [a, b, c] }} onChange={onChange} providers={[...STANDARD, status('vercel-gateway', 'Vercel AI Gateway')]} />))
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['1º fallback', '2º fallback', '3º fallback'])
    fireEvent.click(screen.getByRole('button', { name: 'Remover 2º fallback' }))
    expect(onChange).toHaveBeenLastCalledWith({ fallbacks: [a, c] })
  })

  it('cada item tem as próprias abas (mesmo filtro do principal) e mostra o próprio erro', () => {
    const providers = STANDARD.map((provider) => (provider.id === 'deepseek' ? { ...provider, supportsTools: false } : provider))
    const fallbacks = [
      { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null },
      { provider: null, model: null, variant: null },
    ]
    render(withClient(<ProviderModelCard requireTools value={{ ...empty, provider: 'openai', model: 'gpt-5', fallbacks }} onChange={vi.fn()} providers={providers} errors={{ fallbacks: [undefined, { model: 'Selecione o modelo de reserva' }] }} />))
    expect(screen.getAllByRole('radiogroup').map((group) => group.getAttribute('aria-label'))).toEqual(['Provedor de IA', 'Provedor do 1º fallback de IA', 'Provedor do 2º fallback de IA'])
    const deepseek = screen.getAllByRole('radio', { name: /DeepSeek/ })
    expect(deepseek.slice(1).every((option) => option.hasAttribute('disabled'))).toBe(true)
    expect(deepseek[2]!.getAttribute('title')).toBe('DeepSeek: não executa as ferramentas do CRM')
    expect(screen.getAllByText('Selecione o modelo de reserva')).toHaveLength(1)
  })

  it('somente leitura: sem adicionar nem remover', () => {
    render(withClient(<ProviderModelCard readOnly value={{ ...empty, fallbacks: [{ provider: 'anthropic', model: 'claude-sonnet', variant: null }] }} onChange={vi.fn()} providers={STANDARD} />))
    expect(screen.queryByRole('button', { name: 'Adicionar fallback' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remover 1º fallback' })).toBeNull()
  })

  it('sem a prop de fallbacks (uso que não oferece) não mostra a lista', () => {
    render(withClient(<ProviderModelCard value={empty} onChange={vi.fn()} providers={STANDARD} />))
    expect(screen.queryByRole('button', { name: 'Adicionar fallback' })).toBeNull()
  })
})
