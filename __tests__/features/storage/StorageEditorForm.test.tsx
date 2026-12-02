/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))
const { stub } = vi.hoisted(() => ({
  stub: (name: string) =>
    function Stub() {
      return React.createElement('div', { 'data-testid': name })
    },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
// Cards da central (`@nandobfer/integracoes`, ZC-71): aqui só importa onde cada um aparece.
vi.mock('@nandobfer/integracoes/react', async (original) => ({
  ...(await original<typeof import('@nandobfer/integracoes/react')>()),
  ApiDocsCard: stub('api-docs-card'),
  PublicFieldsCard: stub('public-card'),
  SecretFieldsCard: stub('secret-card'),
  CronJobsCard: stub('cron-card'),
  DetailHeader: stub('header'),
  DetailActions: stub('actions'),
}))

import { StorageEditorForm } from '@/features/storage/components/StorageEditorForm'
import { getIntegrationDef } from '@/lib/integrations/catalog'

const metrics = (patch: Record<string, unknown> = {}) => ({
  requests: 5,
  failedRequests: 1,
  writes: 2,
  reads: 3,
  bytesWritten: 2048,
  bytesRead: null,
  missingWriteBytes: 0,
  missingReadBytes: 3,
  ...patch,
})

const usage = (patch: Record<string, unknown> = {}) => ({
  total: metrics(),
  resources: [{ key: 'proposals', label: 'PDFs de propostas', ...metrics() }],
  companies: [{ key: 'c1', label: 'Acme', ...metrics() }],
  ...patch,
})

const occupancy = {
  total: { objects: 4, bytes: 4096 },
  resources: [{ key: 'products', label: 'Imagens de produtos', objects: 4, bytes: 4096 }],
  companies: [{ key: 'c1', label: 'Acme', objects: 4, bytes: 4096 }],
  parcial: true,
  calculadoEm: '2026-10-23T13:00:00.000Z',
}

const reply = (data: unknown) => ({ data: { success: true, data } })

function route(usageData: unknown = usage()) {
  mocks.get.mockImplementation(async (url: string) => (url === '/storage/usage' ? reply(usageData) : reply(occupancy)))
}

/** Endereço da tela: `?aba=<aba>` (endereço antigo) vira o caminho da aba (ZC-27); os demais parâmetros ficam na query. */
const URL_OF = '/administracao/integracoes/storage_s3'
function addressOf(search = '') {
  const params = new URLSearchParams(search.replace(/^\?/, ''))
  const aba = params.get('aba')
  params.delete('aba')
  const query = params.toString()
  return `${URL_OF}${aba ? `/${aba}` : ''}${query ? `?${query}` : ''}`
}

function renderForm(search = '', dirty = false, onUndo = vi.fn()) {
  tabRouter.reset(addressOf(search))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const draft = { swaggerUrl: '', publicValues: {}, secrets: {} } as never
  render(
    <QueryClientProvider client={client}>
      <StorageEditorForm
        def={getIntegrationDef('storage_s3')}
        data={{ publicValues: {}, secrets: {} } as never}
        draft={draft}
        setDraft={vi.fn()}
        dirty={dirty}
        readOnly={false}
        pending={false}
        capabilities={{ edit: true, explore: true, test: true, logs: true, run: false, reveal: true } as never}
        onSave={vi.fn(async () => true)}
        onUndo={onUndo}
        onExplore={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('página do Storage S3', () => {
  it('abre na aba Geral com as seções de configuração, sem "Documentação da API" (`apiDocs: false`, lib v0.21.0)', () => {
    renderForm()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Geral', 'Consumo'])
    expect(screen.getByRole('tab', { name: 'Geral' }).getAttribute('aria-selected')).toBe('true')
    for (const id of ['header', 'public-card', 'secret-card', 'actions']) expect(screen.getByTestId(id)).toBeTruthy()
    expect(screen.queryByTestId('api-docs-card')).toBeNull()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('troca para Consumo pelo caminho (ZC-27) e volta para a Geral', async () => {
    route()
    renderForm()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Consumo' }))
    expect(tabRouter.replace).toHaveBeenCalledWith(`${URL_OF}/consumo`)
    expect(await screen.findByRole('table', { name: 'Consumo por recurso' })).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Geral' }))
    expect(tabRouter.path).toBe(`${URL_OF}/geral`)
  })

  it('com alteração não salva, trocar de aba pede descarte', async () => {
    const onUndo = vi.fn()
    renderForm('', true, onUndo)
    expect(tabRouter.path).toBe(`${URL_OF}/geral`)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Consumo' }))
    expect(tabRouter.path).toBe(`${URL_OF}/geral`)
    fireEvent.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(onUndo).toHaveBeenCalled()
    expect(tabRouter.path).toBe(`${URL_OF}/consumo`)
  })
})

describe('aba Consumo', () => {
  it('mostra totais, consumo por recurso e por empresa, e o espaço ocupado', async () => {
    route()
    renderForm('?aba=consumo')
    expect(await screen.findByRole('table', { name: 'Consumo por recurso' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Consumo por empresa' })).toBeTruthy()
    expect(screen.getAllByText('PDFs de propostas').length).toBeGreaterThan(0)
    expect(screen.getByText(/5 operação\(ões\) · 1 falha\(s\)/)).toBeTruthy()
    expect(screen.getByText(/Volumes parciais: 0 gravação\(ões\) e 3 acesso\(s\)/)).toBeTruthy()
    expect(await screen.findByRole('table', { name: 'Espaço por recurso' })).toBeTruthy()
    expect(screen.getByText(/Resultado parcial/)).toBeTruthy()
    const usageCall = mocks.get.mock.calls.find((call) => call[0] === '/storage/usage')!
    expect(usageCall[1].params.from).toMatch(/T/)
  })

  it('sem uso no período mostra o vazio com "Último mês"', async () => {
    route(usage({ total: metrics({ requests: 0 }), resources: [], companies: [] }))
    renderForm('?aba=consumo')
    expect(await screen.findByText('Nenhum uso do storage neste período')).toBeTruthy()
  })

  it('erro do espaço ocupado oferece "Tentar novamente" e recalcula', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/storage/usage') return reply(usage())
      throw new Error('falhou')
    })
    renderForm('?aba=consumo')
    expect(await screen.findByText('Não foi possível calcular o espaço ocupado')).toBeTruthy()
    const calls = mocks.get.mock.calls.filter((call) => call[0] === '/storage/occupancy').length
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    await waitFor(() => expect(mocks.get.mock.calls.filter((call) => call[0] === '/storage/occupancy').length).toBe(calls + 1))
  })

  it('período inválido na URL não consulta o consumo', () => {
    mocks.get.mockImplementation(async () => reply(occupancy))
    renderForm('?aba=consumo&usageFrom=2026-13-01')
    expect(screen.getByText('Período inválido')).toBeTruthy()
    expect(mocks.get.mock.calls.some((call) => call[0] === '/storage/usage')).toBe(false)
  })
})
