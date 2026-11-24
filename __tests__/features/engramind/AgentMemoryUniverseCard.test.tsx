/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  universeProps: [] as Array<Record<string, unknown>>,
  network: { memories: [] as Array<{ id: string; channel: string; status: string }>, isLoading: false, error: null as unknown, memoriesProgress: { loaded: 0, total: 0, done: true } },
  get: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@xyflow/react/dist/style.css', () => ({}))
vi.mock('@engramind/client/react', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    EngramindProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    AgentUniverse: (props: Record<string, unknown>) => {
      mocks.universeProps.push(props)
      return <div data-testid="universe" />
    },
    useEngramindNetwork: () => mocks.network,
  }
})
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorCode: () => null, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: null }) }))

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgentMemoryUniverseCard } from '@/features/engramind/components/AgentMemoryUniverseCard'
import { contactChannel } from '@/features/engramind/constants'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const C1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const C2 = 'c2c2c2c2c2c2c2c2c2c2c2c2'
const LABELS = { [contactChannel(A, C1)]: { prefix: 'Contato · ', title: 'Helena', hint: 'Memórias sobre Helena' } }

function mount(props: Partial<React.ComponentProps<typeof AgentMemoryUniverseCard>> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AgentMemoryUniverseCard scopeRef={{ area: 'empresa', slug: 'acme', scope: { kind: 'cliente', clientId: 'dddddddddddddddddddddddd' } }} agent="vendedor" title="Memórias do agente" description="O que o agente registrou." variant="section" {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  mocks.universeProps = []
  mocks.network.memories = []
  mocks.get.mockImplementation(async (url: string) => ({ data: { success: true, data: url.endsWith('/labels') ? LABELS : { related: {}, pending: false } } }))
})
afterEach(cleanup)

const lastUniverse = () => mocks.universeProps.at(-1)!

describe('AgentMemoryUniverseCard (ZC-36)', () => {
  it('título, contagem só das ativas do escopo e o universo do Agente Vendedor pelo proxy do escopo', async () => {
    mocks.network.memories = [
      { id: 'm_1', channel: contactChannel(A, C1), status: 'active' },
      { id: 'm_2', channel: contactChannel(A, C1), status: 'permanent' },
      { id: 'm_3', channel: contactChannel(A, C1), status: 'archived' },
      { id: 'm_4', channel: contactChannel(A, C2), status: 'active' },
    ]
    mount()
    await waitFor(() => expect(screen.getByTestId('agent-memory-count').textContent).toContain('2 ativas'))
    expect(screen.getByText('Memórias do agente')).toBeTruthy()
    expect(lastUniverse().agent).toBe('zaturno/agente-vendedor')
    expect(mocks.get).toHaveBeenCalledWith('/acme/agent-memory/cliente/dddddddddddddddddddddddd/labels', expect.anything())
  })

  it('includeChannel só aceita os canais do escopo (rótulos do servidor)', async () => {
    mocks.network.memories = [{ id: 'm_1', channel: contactChannel(A, C1), status: 'active' }]
    mount()
    await waitFor(() => expect(typeof lastUniverse().includeChannel).toBe('function'))
    const include = lastUniverse().includeChannel as (slug: string) => boolean
    expect(include(contactChannel(A, C1))).toBe(true)
    expect(include(contactChannel(A, C2))).toBe(false)
  })

  it('hideWhenEmpty: some sem memórias ativas e aparece quando há', async () => {
    mount({ hideWhenEmpty: true })
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    expect(screen.queryByTestId('agent-memory-universe')).toBeNull()
    cleanup()
    mocks.network.memories = [{ id: 'm_1', channel: contactChannel(A, C1), status: 'active' }]
    mount({ hideWhenEmpty: true })
    expect(await screen.findByTestId('agent-memory-universe')).toBeTruthy()
  })

  it('somente leitura: sem "Nova memória" e com as ações desabilitadas; com permissão, cria', async () => {
    mount({ readOnly: true, allowCreate: true })
    await waitFor(() => expect(lastUniverse()).toBeTruthy())
    expect(lastUniverse()).toMatchObject({ readOnly: true, allowCreate: false })
    cleanup()
    mount({ allowCreate: true })
    await waitFor(() => expect(lastUniverse()).toMatchObject({ readOnly: false, allowCreate: true }))
  })

  it('cartão das configurações ocupa a altura visível (fill viewport)', async () => {
    mount({ variant: 'card', scopeRef: { area: 'admin', scope: { kind: 'vendedor' } } })
    await waitFor(() => expect(lastUniverse()).toMatchObject({ fill: 'viewport' }))
    expect(screen.getByTestId('agent-memory-universe').getAttribute('data-network-fill-root')).toBe('block')
    expect(mocks.get).toHaveBeenCalledWith('/ai/agent-memory/vendedor/labels', expect.anything())
  })
})
