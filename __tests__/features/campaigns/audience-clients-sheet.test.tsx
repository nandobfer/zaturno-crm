/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { AudienceClientsSheet } from '@/features/campaigns/components/wizard/audience/AudienceClientsSheet'
import { filterAudienceRows } from '@/features/campaigns/utils/audience-clients'
import type { AudienceClientRowDto } from '@/features/campaigns/types'

const row = (id: string, razaoSocial: string, cidade: string, vendedor: string | null): AudienceClientRowDto => ({
  id, razaoSocial, nomeFantasia: null, cidade, uf: 'PR', situacao: 'inativo', ultimaCompra: '2026-02-14', faturamento12m: 100_000, vendedor: vendedor ? { id: `v-${id}`, nome: vendedor } : null, contatos: 1, tirado: false,
})
const ROWS = [row('a', 'Cooperativa Recanto', 'Assis', 'Ana Ribeiro'), row('b', 'Sítio Pioneira', 'Dourados', 'Carlos Menezes'), row('c', 'Granja Ouro Verde', 'Maringá', null)]

function renderSheet() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AudienceClientsSheet open onOpenChange={vi.fn()} segment={{ filiais: 'todas', filtros: {} }} products={null} clientes={3} contatos={3} excluidos={['b']} onToggle={vi.fn()} onUndo={vi.fn()} />
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('Clientes do público (#197)', () => {
  it('mostra que está carregando e depois a lista; a busca filtra na tela, sem novo pedido ao servidor', async () => {
    let resolve: (value: unknown) => void = () => undefined
    mocks.post.mockReturnValue(new Promise((done) => (resolve = done)))
    renderSheet()
    expect(screen.getByText(/Carregando os 3 clientes do público/)).toBeTruthy()

    resolve({ data: { success: true, data: { clientes: 2, contatos: 2, itens: ROWS } } })
    expect(await screen.findByText('Cooperativa Recanto')).toBeTruthy()
    expect(screen.getByText('Mostrando 3 de 3')).toBeTruthy()
    expect(screen.getByText('1 tirado à mão')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Buscar por cliente, cidade ou vendedor'), { target: { value: 'carlos' } })
    await waitFor(() => expect(screen.queryByText('Cooperativa Recanto')).toBeNull())
    expect(screen.getByText('Sítio Pioneira')).toBeTruthy()
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('busca por cliente, cidade ou vendedor, sem acento nem caixa', () => {
    expect(filterAudienceRows(ROWS, 'maringa').map((item) => item.id)).toEqual(['c'])
    expect(filterAudienceRows(ROWS, 'SITIO').map((item) => item.id)).toEqual(['b'])
    expect(filterAudienceRows(ROWS, '')).toBe(ROWS)
  })
})
