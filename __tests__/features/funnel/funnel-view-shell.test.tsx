/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * Casca do kanban do funil (ZC-33): a tela inteira (`FunnelView`) é que entrega a altura útil ao
 * quadro — raiz com `md:min-h-full`, bloco do kanban com `md:flex-1 md:basis-0` e a linha do quadro
 * com `flex-1`. Sem estas classes no pai, as colunas voltam ao piso e o bug da ZC-33 reaparece, então
 * o teste renderiza a tela (com os dados e a sessão simulados) e cobra as classes do pai.
 */

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/api', () => {
  const pending = () => new Promise(() => {})
  return {
    api: { get: vi.fn(pending), post: vi.fn(pending), put: vi.fn(pending), patch: vi.fn(pending), delete: vi.fn(pending) },
    apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
    apiErrorCode: (error: { code?: string }) => error?.code ?? null,
  }
})
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => false, userId: 'u1' }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/companies/hooks/useCompanyDirectory')>()
  return {
    ...actual,
    useCompanyBranches: () => ({ data: [] }),
    useCompanyMembers: () => ({ data: [] }),
    useCompanyHasBranches: () => false,
  }
})
vi.mock('@/features/funnel/hooks/useFunnel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/funnel/hooks/useFunnel')>()
  return {
    ...actual,
    useFunnel: () => ({
      data: { colunas: {}, desfechos: { perdido: [], opt_out: [] } },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
  }
})
vi.mock('@/features/funnel/hooks/useFunnelList', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/funnel/hooks/useFunnelList')>()
  return { ...actual, useFunnelList: () => ({ table: { data: { total: 0 } } }) }
})
vi.mock('@/features/funnel/hooks/useFunnelBoard', async () => {
  const { DEFAULT_FUNNEL_BOARD } = await import('@/features/funnel/board')
  return {
    useFunnelBoard: () => ({ board: DEFAULT_FUNNEL_BOARD }),
    useFunnelBoardRealtime: () => {},
    funnelBoardKeys: { all: (slug: string) => ['funnel-board', slug] },
    funnelBoardPath: (slug: string) => `/${slug}/funnel`,
  }
})
vi.mock('@/features/funnel/hooks/useFunnelColumnMutations', () => {
  const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false })
  return { useCreateFunnelColumn: mutation, useUpdateFunnelColumn: mutation, useReorderFunnelColumns: mutation }
})
vi.mock('@/features/funnel/hooks/useFunnelRealtime', () => ({ useFunnelRealtime: () => {} }))
vi.mock('@/features/funnel/hooks/useGuardedMove', () => ({
  useGuardedMove: () => ({
    move: { mutate: vi.fn() },
    justification: { pending: null, request: vi.fn(), cancel: vi.fn(), confirm: vi.fn() },
    quoteGuard: { pending: null, cancel: vi.fn(), confirm: vi.fn() },
    requestMove: vi.fn(),
    converting: null,
    cancel: vi.fn(),
    complete: vi.fn(),
  }),
}))

import { FunnelView } from '@/features/funnel/components/FunnelView'
import { KANBAN_PAGE_CLASS, KANBAN_ROW_CLASS, KANBAN_VIEW_CLASS } from '@/features/funnel/components/board-layout'

const classesOf = (node: Element) => node.getAttribute('class') ?? ''
const missingTokens = (actual: string, expected: string) => {
  const tokens = new Set(actual.split(/\s+/).filter(Boolean))
  return expected.split(/\s+/).filter((token) => !tokens.has(token))
}

function renderView() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <FunnelView />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/acme/funil')
  window.localStorage.clear()
})
afterEach(cleanup)

describe('casca de altura do kanban (ZC-33)', () => {
  it('a tela entrega a altura útil ao quadro: raiz, bloco do kanban e linha do quadro', () => {
    renderView()
    const page = screen.getByTestId('funnel-page')
    const view = screen.getByTestId('funnel-kanban')
    const row = screen.getByTestId('funnel-board-row')

    expect(missingTokens(classesOf(page), KANBAN_PAGE_CLASS)).toEqual([])
    expect(missingTokens(classesOf(view), KANBAN_VIEW_CLASS)).toEqual([])
    expect(missingTokens(classesOf(row), KANBAN_ROW_CLASS)).toEqual([])

    // O quadro de verdade fica dentro da entrega de altura (e não fora dela).
    expect(row.contains(screen.getByTestId('funnel-columns'))).toBe(true)
    expect(page.contains(view)).toBe(true)
  })

  it('as classes da casca continuam sendo as que dão a altura (não podem esvaziar)', () => {
    expect(KANBAN_PAGE_CLASS).toContain('md:min-h-full')
    expect(KANBAN_VIEW_CLASS).toContain('md:flex-1')
    expect(KANBAN_VIEW_CLASS).toContain('md:basis-0')
    expect(KANBAN_ROW_CLASS).toContain('flex-1')
  })
})
