/** @vitest-environment happy-dom */

import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: vi.fn() }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useActiveCustomFields: () => ({ data: [] }) }))
// Quadro do funil (ZC-29): o de fábrica, sem consulta própria (as asserções contam as chamadas da Lista).
vi.mock('@/features/funnel/hooks/useFunnelBoard', async () => {
  const { DEFAULT_FUNNEL_BOARD, labelOf, colorOf } = await import('@/features/funnel/board')
  return {
    useFunnelBoard: () => ({ board: DEFAULT_FUNNEL_BOARD, labelOf: (key: string) => labelOf(DEFAULT_FUNNEL_BOARD, key), colorOf: (key: string) => colorOf(DEFAULT_FUNNEL_BOARD, key) }),
    useFunnelBoardRealtime: () => {},
  }
})

import { FunnelListView } from '@/features/funnel/components/list/FunnelListView'
import { DEFAULT_FUNNEL_FILTERS, type FunnelFilters } from '@/features/funnel/hooks/useFunnel'
import { useFunnelList } from '@/features/funnel/hooks/useFunnelList'

/**
 * Regressão F3: enquanto os recortes de "Não fechada" estão incompletos ou contraditórios, a API
 * recusaria (400). A Lista não consulta e diz o motivo, em vez do "tentar novamente" genérico.
 */

const permissions = { assign: false, move: false, markLost: false, export: true }
const actions = { canMarkLost: false, onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() }
const page = { success: true, data: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } }

function View({ filters }: { filters: FunnelFilters }) {
  const list = useFunnelList(filters, true)
  return <FunnelListView list={list} filters={filters} onFiltersChange={vi.fn()} members={[]} permissions={permissions} canSkipJustification={false} actions={actions} />
}

const renderView = (filters: FunnelFilters, wrapper?: (children: ReactNode) => ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const ui = (value: FunnelFilters) => <QueryClientProvider client={client}>{wrapper ? wrapper(<View filters={value} />) : <View filters={value} />}</QueryClientProvider>
  const view = render(ui(filters))
  return { rerender: (next: FunnelFilters) => view.rerender(ui(next)) }
}

const unclosed = (over: Partial<FunnelFilters>): FunnelFilters => ({ ...DEFAULT_FUNNEL_FILTERS, cotacao: 'nao_fechada', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.get.mockResolvedValue({ data: page })
})
afterEach(cleanup)

describe('Lista com recortes de "Não fechada" incompletos (F3)', () => {
  it('"Entre datas" sem a data Até: não consulta, explica o que falta e não mostra o "tentar novamente"', async () => {
    renderView(unclosed({ ncPeriodo: 'entre', ncDe: '2026-10-01' }))
    const alert = await screen.findByTestId('funnel-unclosed-issue')
    expect(alert.textContent).toContain('Informe a data Até')
    expect(alert.textContent).toContain('A lista volta a atualizar quando os recortes estiverem completos.')
    expect(screen.queryByRole('button', { name: /tentar novamente/i })).toBeNull()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('valor De maior que Até: mesma mensagem do campo, sem consulta; Exportar fica desabilitado', async () => {
    renderView(unclosed({ ncValorDe: '5000', ncValorAte: '1000' }))
    expect((await screen.findByTestId('funnel-unclosed-issue')).textContent).toContain('De não pode ser maior que Até')
    expect((screen.getByRole('button', { name: /Exportar/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('completar o recorte consulta a lista e some o aviso; recorte válido desde o início consulta direto', async () => {
    const view = renderView(unclosed({ ncPeriodo: 'entre', ncDe: '2026-09-01' }))
    expect(await screen.findByTestId('funnel-unclosed-issue')).toBeTruthy()
    view.rerender(unclosed({ ncPeriodo: 'entre', ncDe: '2026-09-01', ncAte: '2026-09-30' }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
    expect(mocks.get.mock.calls[0]![1].params).toMatchObject({ cotacao: 'nao_fechada', ncPeriodo: 'entre', ncDe: '2026-09-01', ncAte: '2026-09-30' })
    await waitFor(() => expect(screen.queryByTestId('funnel-unclosed-issue')).toBeNull())
    expect(await screen.findByText('Nenhum lead encontrado')).toBeTruthy()
  })

  it('outras opções de Cotação ignoram recortes soltos na URL: consulta normal, sem aviso', async () => {
    renderView({ ...DEFAULT_FUNNEL_FILTERS, cotacao: 'vencida', ncPeriodo: 'entre', ncDe: '2026-10-01' })
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('funnel-unclosed-issue')).toBeNull()
  })

  it('um erro real da API continua mostrando o "tentar novamente"', async () => {
    mocks.get.mockRejectedValue(new Error('falhou'))
    renderView(unclosed({ ncPeriodo: 'ultimos_90_dias' }))
    expect(await screen.findByRole('button', { name: /tentar novamente/i })).toBeTruthy()
    expect(screen.queryByTestId('funnel-unclosed-issue')).toBeNull()
  })
})
