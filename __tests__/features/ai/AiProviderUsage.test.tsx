/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

/** `get` = consumo; o chaveiro (`/keys`) responde por `keys`. */
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  keys: vi.fn(async () => ({ data: { success: true, data: { keys: [] as unknown[], usingEnvKey: false } } })),
  /** Props recebidas pelo dublê do `DetailHeader` (o botão de voltar vai por `back`). */
  headerProps: [] as Array<Record<string, unknown>>,
}))
const { stub } = vi.hoisted(() => ({
  stub: (name: string) =>
    function Stub() {
      return React.createElement('div', { 'data-testid': name })
    },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/lib/api', () => ({
  api: { get: (url: string, config?: unknown) => (url.endsWith('/keys') ? mocks.keys() : mocks.get(url, config)) },
  apiErrorMessage: (_e: unknown, fallback: string) => fallback,
}))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/features/integrations/components/detail/GeneralCard', () => ({ GeneralCard: stub('general-card') }))
vi.mock('@/features/integrations/components/detail/ApiDocsCard', () => ({ ApiDocsCard: stub('api-docs-card') }))
vi.mock('@/features/integrations/components/detail/PublicFieldsCard', () => ({ PublicFieldsCard: stub('public-card') }))
vi.mock('@/features/integrations/components/detail/SecretFieldsCard', () => ({ SecretFieldsCard: stub('secret-card') }))
vi.mock('@/features/integrations/components/detail/DetailHeader', () => ({
  DetailHeader: (props: Record<string, unknown>) => {
    mocks.headerProps.push(props)
    return React.createElement('div', { 'data-testid': 'header' })
  },
}))
vi.mock('@/features/ai/components/provider/AiModelsCard', () => ({ AiModelsCard: stub('models-card') }))

import { AiProviderEditorForm } from '@/features/ai/components/provider/AiProviderEditorForm'
import { AiUsageCard } from '@/features/ai/components/provider/AiUsageCard'
import { getIntegrationDef } from '@/lib/integrations/catalog'
import { getAiProvider } from '@/lib/ai/providers'

const metrics = (patch: Record<string, unknown> = {}) => ({
  requests: 3,
  failedRequests: 1,
  inputTokens: 1200,
  outputTokens: 30,
  totalTokens: 1230,
  costUsd: 0.0000504,
  missingTokenRequests: 0,
  missingCostRequests: 0,
  ...patch,
})

function withClient(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>
}

const reply = (data: unknown) => ({ data: { success: true, data } })

const URL_OF = '/administracao/integracoes/ai_jev'
/** Endereço da tela: `?aba=<aba>` (endereço antigo) vira o caminho da aba (ZC-27); os demais parâmetros ficam na query. */
function addressOf(search = '') {
  const params = new URLSearchParams(search.replace(/^\?/, ''))
  const aba = params.get('aba')
  params.delete('aba')
  const query = params.toString()
  return `${URL_OF}${aba ? `/${aba}` : ''}${query ? `?${query}` : ''}`
}

function renderForm(search = '') {
  tabRouter.reset(addressOf(search))
  const draft = { environment: 'externo', debugMode: false, swaggerUrl: '', publicValues: {}, secrets: {} } as never
  render(
    withClient(
      <AiProviderEditorForm
        def={getIntegrationDef('ai_jev')}
        provider={getAiProvider('jev')}
        data={{ publicValues: {}, secrets: {} } as never}
        draft={draft}
        setDraft={vi.fn()}
        dirty={false}
        readOnly={false}
        pending={false}
        onSave={vi.fn(async () => true)}
        onUndo={vi.fn()}
        onExplore={vi.fn()}
      />,
    ),
  )
}

const keyRing = (keys: Array<{ id: string; name: string; active: boolean }>) => ({ data: { success: true, data: { keys: keys.map((key) => ({ ...key, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' })), usingEnvKey: false } } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.headerProps = []
  mocks.keys.mockImplementation(async () => keyRing([]))
  tabRouter.reset('/administracao/integracoes/ai_jev')
})
afterEach(cleanup)

describe('página do provedor de IA', () => {
  it('mostra Configuração, Modelos e Consumo; /consumo abre o consumo', async () => {
    mocks.get.mockResolvedValue(reply({ total: metrics({ requests: 0 }), features: [], companies: [] }))
    renderForm('?aba=consumo')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Configuração', 'Modelos', 'Consumo'])
    expect(screen.getByRole('tab', { name: 'Consumo' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('Nenhum uso do JEV neste período')).toBeTruthy()
  })

  it('troca de aba pelo caminho (ZC-27), sem a aba padrão na URL', () => {
    renderForm()
    expect(screen.getByTestId('general-card')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Modelos' }))
    expect(screen.getByTestId('models-card')).toBeTruthy()
    expect(tabRouter.replace).toHaveBeenCalledWith(`${URL_OF}/modelos`)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Configuração' }))
    expect(tabRouter.path).toBe(`${URL_OF}/configuracao`)
  })

  it.each(['', '?aba=modelos', '?aba=consumo'])('ZC-67: o cabeçalho tem "Voltar aos provedores" para a lista de provedores (%s)', (search) => {
    mocks.get.mockResolvedValue(reply({ total: metrics({ requests: 0 }), features: [], companies: [] }))
    renderForm(search)
    expect(mocks.headerProps.length).toBeGreaterThan(0)
    expect(mocks.headerProps.at(-1)!.back).toEqual({ href: '/administracao/integracoes/ai', label: 'Voltar aos provedores' })
  })
})

describe('AiUsageCard', () => {
  it('mostra totais, consumo por uso de IA e por empresa', async () => {
    mocks.get.mockResolvedValue(
      reply({
        total: metrics(),
        features: [{ key: 'sales-agent', label: 'Agente Atendente', ...metrics() }],
        companies: [{ key: 'c1', label: 'Acme', ...metrics() }],
      }),
    )
    render(withClient(<AiUsageCard provider="jev" />))
    expect(await screen.findByRole('table', { name: 'Consumo por uso de IA' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Consumo por empresa' })).toBeTruthy()
    expect(screen.getByText('Agente Atendente')).toBeTruthy()
    expect(screen.getByText('Acme')).toBeTruthy()
    expect(screen.getByText(/3 chamada\(s\) · 1 falha\(s\)/)).toBeTruthy()
    expect(screen.getByText(/Registros retidos por 180 dias/)).toBeTruthy()
    const params = mocks.get.mock.calls[0]![1].params
    expect(params.from).toMatch(/T/)
    expect(mocks.get.mock.calls[0]![0]).toBe('/ai/providers/jev/usage')
  })

  it('ZC-63: custo de tabela, efetivo e economia em US$ e R$; desconhecido aparece "—" e o total parcial é avisado', async () => {
    const cost = { listUsd: 2, listBrl: 10.5, effectiveUsd: 0.5, effectiveBrl: null, savingsUsd: 1.5, savingsBrl: null, partial: true, brlPartial: true, missingPrices: ['openai/gpt-4o-mini-transcribe'], estimated: true, notices: [] }
    mocks.get.mockResolvedValue(
      reply({
        total: metrics({ cost }),
        features: [{ key: 'sales-agent', label: 'Agente Atendente', ...metrics({ cost }) }],
        companies: [{ key: 'c1', label: 'Acme', ...metrics({ cost: null }) }],
        plan: null,
      }),
    )
    render(withClient(<AiUsageCard provider="openai" />))
    const table = await screen.findByRole('table', { name: 'Consumo por uso de IA' })
    expect(table.textContent).toContain('Custo de tabela')
    expect(table.textContent).toContain('Custo efetivo')
    expect(screen.getByText('Economia')).toBeTruthy()
    expect(screen.getAllByText('R$ indisponível').length).toBeGreaterThan(0)
    expect(screen.getByRole('table', { name: 'Consumo por empresa' }).textContent).toContain('—')
    expect(screen.getByText(/sem preço para openai\/gpt-4o-mini-transcribe/)).toBeTruthy()
    expect(screen.getByText(/são estimados/)).toBeTruthy()
    expect(screen.getByText(/catálogo de preços do models.dev/)).toBeTruthy()
  })

  it('ZC-63: com uma chave filtrada, o card mostra o resumo do plano (rateio, ociosidade ou créditos)', async () => {
    mocks.keys.mockImplementation(async () => keyRing([{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Principal', active: true }]))
    mocks.get.mockResolvedValue(reply({ total: metrics({ cost: null }), features: [], companies: [], plan: { keyName: 'Principal', summary: 'Créditos · US$ 300,00 de face', notices: ['O CRM já usou US$ 12,00 de US$ 300,00 (custo de tabela); restam US$ 288,00.'] } }))
    tabRouter.reset('/administracao/integracoes/ai_jev?usageKey=key_aaaaaaaaaaaaaaaaaa')
    render(withClient(<AiUsageCard provider="openai" />))
    expect(await screen.findByText(/Plano da chave Principal: Créditos/)).toBeTruthy()
    expect(screen.getByText(/restam US\$ 288,00/)).toBeTruthy()
  })

  it('Vercel AI Gateway: origem do custo de tabela (informado; BYOK pelo catálogo) e créditos da conta', async () => {
    mocks.get.mockImplementation(async (url: string) =>
      url.endsWith('/credits')
        ? reply({ balance: 95.5, totalUsed: 4.5, keys: { total: 1, ok: 1, failures: [] } })
        : reply({ total: metrics({ costUsd: 0.0321, missingCostRequests: 2 }), features: [{ key: 'sales-agent', label: 'Agente Vendedor', ...metrics({ costUsd: 0.0321, missingCostRequests: 2 }) }], companies: [] }),
    )
    render(withClient(<AiUsageCard provider="vercel-gateway" />))
    expect(await screen.findByText(/Custo de tabela informado pelo Vercel AI Gateway em cada chamada; chaves BYOK/)).toBeTruthy()
    expect(await screen.findByText('Saldo de créditos (USD)')).toBeTruthy()
    expect(screen.getByText('Total já usado (USD)')).toBeTruthy()
    expect(mocks.get.mock.calls.map((call) => call[0])).toContain('/ai/providers/vercel-gateway/credits')
  })

  it('créditos indisponíveis: aviso próprio com "Tentar novamente", sem derrubar o consumo', async () => {
    let creditsCalls = 0
    mocks.get.mockImplementation(async (url: string) => {
      if (!url.endsWith('/credits')) return reply({ total: metrics(), features: [], companies: [] })
      creditsCalls += 1
      if (creditsCalls === 1) throw new Error('fora')
      return reply({ balance: 10, totalUsed: 1, keys: { total: 1, ok: 1, failures: [] } })
    })
    render(withClient(<AiUsageCard provider="vercel-gateway" />))
    expect(await screen.findByText('Não foi possível consultar os créditos')).toBeTruthy()
    expect(await screen.findByRole('table', { name: 'Consumo por uso de IA' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Saldo de créditos (USD)')).toBeTruthy()
  })

  it('outros provedores não consultam créditos', async () => {
    mocks.get.mockResolvedValue(reply({ total: metrics(), features: [], companies: [] }))
    render(withClient(<AiUsageCard provider="jev" />))
    await screen.findByRole('table', { name: 'Consumo por uso de IA' })
    expect(mocks.get.mock.calls.some((call) => String(call[0]).endsWith('/credits'))).toBe(false)
    expect(screen.queryByText('Saldo de créditos (USD)')).toBeNull()
  })

  it('erro mostra "Tentar novamente" e refaz a consulta', async () => {
    mocks.get.mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(reply({ total: metrics({ requests: 0 }), features: [], companies: [] }))
    render(withClient(<AiUsageCard provider="jev" />))
    expect(await screen.findByText('Não foi possível carregar o consumo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2))
  })

  it('filtro por chave de API: opções na ordem, escolha vai para a URL e recorta a consulta', async () => {
    mocks.keys.mockImplementation(async () => keyRing([{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Principal', active: true }, { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Reserva', active: false }]))
    mocks.get.mockResolvedValue(reply({ total: metrics(), features: [], companies: [] }))
    tabRouter.reset('/administracao/integracoes/ai_jev?usageKey=key_bbbbbbbbbbbbbbbbbb')
    render(withClient(<AiUsageCard provider="jev" />))
    await waitFor(() => expect(mocks.get.mock.calls.some((call) => (call[1] as { params: { key?: string } }).params.key === 'key_bbbbbbbbbbbbbbbbbb')).toBe(true))
    expect(screen.getByRole('combobox', { name: 'Chave de API' }).textContent).toContain('Reserva')
  })

  it('id de chave que não é do chaveiro volta para "Todas" e consulta sem recorte', async () => {
    mocks.keys.mockImplementation(async () => keyRing([{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Principal', active: true }]))
    mocks.get.mockResolvedValue(reply({ total: metrics({ requests: 0 }), features: [], companies: [] }))
    tabRouter.reset('/administracao/integracoes/ai_jev?usageKey=key_cccccccccccccccccc')
    render(withClient(<AiUsageCard provider="jev" />))
    expect(await screen.findByText('Selecione outro período ou outra chave para consultar o consumo.')).toBeTruthy()
    expect(mocks.get.mock.calls.every((call) => (call[1] as { params: { key?: string } }).params.key === undefined)).toBe(true)
  })

  it('período inválido na URL não consulta a API', () => {
    tabRouter.reset('/administracao/integracoes/ai_jev?usageFrom=2026-13-01')
    render(withClient(<AiUsageCard provider="jev" />))
    expect(screen.getByText('Período inválido')).toBeTruthy()
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
