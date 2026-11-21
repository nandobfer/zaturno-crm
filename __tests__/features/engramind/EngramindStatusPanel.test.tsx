/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { EngramindConnectionDto } from '@/features/engramind/types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, delete: mocks.delete }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))

import { EngramindStatusPanel } from '@/features/engramind/components/EngramindStatusPanel'

const state = (patch: Partial<EngramindConnectionDto> = {}): EngramindConnectionDto => ({
  configured: true,
  webhookUrl: 'https://crm.exemplo.com/api/engramind/webhook',
  bootstrap: { ok: true, ranAt: '2026-11-20T12:00:00Z', steps: [{ id: 'whoami', label: 'Validar o token do app', status: 'ok', message: 'Token de app do app zaturno', at: '2026-11-20T12:00:00Z' }] },
  agentTokenConfigured: true,
  webhookSecretConfigured: true,
  memoryContext: { unavailable: false, since: null, lastOkAt: '2026-11-20T12:00:00Z', reason: null },
  pending: { total: 0, lastRunAt: null, failures: [] },
  ...patch,
})

function renderPanel(readOnly = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <EngramindStatusPanel readOnly={readOnly} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('EngramindStatusPanel', () => {
  it('mostra os passos da configuração automática e o estado disponível', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: state() } })
    renderPanel()
    expect(await screen.findByText('Validar o token do app')).toBeTruthy()
    expect(screen.getByText('Disponível')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Repetir configuração automática/ })).toBeTruthy()
  })

  it('Engramind indisponível: avisa desde quando e que o atendimento usa o cache; pendências com falha', async () => {
    mocks.get.mockResolvedValue({
      data: {
        success: true,
        data: state({
          memoryContext: { unavailable: true, since: '2026-11-20T13:00:00Z', lastOkAt: '2026-11-20T12:00:00Z', reason: 'fora do ar' },
          pending: { total: 2, lastRunAt: null, failures: [{ id: 'p1', channel: 'zaturno/empresas/a/contatos/b', op: 'upsert', error: 'Texto fora do limite', failed: true, attempts: 1 }] },
        }),
      },
    })
    renderPanel()
    expect(await screen.findByText(/Indisponível desde/)).toBeTruthy()
    expect(screen.getByText(/usa o último contexto em cache/)).toBeTruthy()
    expect(screen.getByText('Recusada')).toBeTruthy()
    mocks.post.mockResolvedValue({ data: { success: true, data: { delivered: 1, failed: 0, remaining: 1 } } })
    fireEvent.click(screen.getByRole('button', { name: /Entregar agora/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/engramind/pending-writes'))
  })

  it('somente leitura: sem botões de ação', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: state({ pending: { total: 1, lastRunAt: null, failures: [] } }) } })
    renderPanel(true)
    await screen.findByText('Validar o token do app')
    expect(screen.queryByRole('button', { name: /configuração automática/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Entregar agora/ })).toBeNull()
  })

  it('erro ao carregar: tentar novamente', async () => {
    mocks.get.mockRejectedValue(new Error('falhou'))
    renderPanel()
    expect(await screen.findByText('Não foi possível carregar o estado do Engramind')).toBeTruthy()
  })
})
