/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { QuoteCatalogItemDto, QuoteDto } from '@/features/funnel/types'

const mocks = vi.hoisted(() => ({
  catalog: { data: { filialVenda: null, produtos: [] } as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  mutateAsync: vi.fn(),
  credit: { data: undefined as unknown },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStock', () => ({ useStockAccess: () => ({ enabled: false, isLoading: false, fonte: null }), useStockLookup: () => ({ data: undefined, isLoading: false }) }))
vi.mock('@/features/stock/hooks/useStockRealtime', () => ({ useStockRealtime: () => undefined }))
// Número animado mostra o valor final (sem a animação do framer-motion nos testes).
vi.mock('@/components/motion/AnimatedNumber', () => ({ AnimatedNumber: ({ value, formatter }: { value: number; formatter?: (v: number) => string }) => <span>{formatter ? formatter(value) : String(value)}</span> }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [] }) }))
vi.mock('@/features/funnel/hooks/useQuotes', () => ({
  useDebouncedValue: <T,>(value: T) => value,
  useQuoteCatalog: () => mocks.catalog,
  useQuoteCredit: () => mocks.credit,
  useSaveQuote: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))

import { QuoteEditor } from '@/features/funnel/components/quotes/QuoteEditor'

const product = (id: string, nome: string, preco: number, precoTabela: number, oferta: string | null): QuoteCatalogItemDto => ({
  productId: id,
  sku: id === 'd0000000000000000000000a' ? 'SKU-p1' : 'SKU-p2',
  nome,
  unidade: 'un',
  imagemUrl: null,
  precoTabela,
  preco,
  oferta: oferta ? { id: `o-${id}`, nome: oferta, desconto: { tipo: 'valor', valor: precoTabela - preco } } : null,
})
const P1 = 'd0000000000000000000000a'
const P2 = 'd0000000000000000000000b'
const CATALOG = [product(P1, 'Pneu 185', 2790, 3100, 'Oferta B'), product(P2, 'Alinhamento', 120, 120, null)]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.catalog = { data: { filialVenda: null, produtos: CATALOG }, isLoading: false, isError: false, refetch: vi.fn() }
  mocks.credit = { data: undefined }
  mocks.mutateAsync.mockResolvedValue({ id: 'q1' })
})
afterEach(() => cleanup())

const renderEditor = (props: Partial<React.ComponentProps<typeof QuoteEditor>> = {}) =>
  render(<QuoteEditor open onOpenChange={props.onOpenChange ?? vi.fn()} leadId="l1" clientId="c1" {...props} />)

describe('QuoteEditor: todo o catálogo, vários produtos e piso de preço', () => {
  it('adiciona produto com e sem oferta sem fechar a busca; o já incluído fica como "na cotação" (RF-033)', () => {
    renderEditor()
    expect(screen.getByText('Oferta B')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar SKU-p1 · Pneu 185' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar SKU-p2 · Alinhamento' }))
    const added = screen.getByRole('button', { name: 'SKU-p1 · Pneu 185 já está na cotação' }) as HTMLButtonElement
    expect(added.disabled).toBe(true)
    expect(screen.getByLabelText('Quantidade de SKU-p1 · Pneu 185')).toBeTruthy()
    expect(screen.getByLabelText('Quantidade de SKU-p2 · Alinhamento')).toBeTruthy()
    expect(screen.getByLabelText('Buscar produto')).toBeTruthy()
  })

  it('mostra o piso e recusa preço abaixo dele; acima é enviado ao salvar (CA-006, CA-007)', async () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar SKU-p1 · Pneu 185' }))
    expect(screen.getByText(/Mínimo R\$\s?2\.790,00/)).toBeTruthy()
    const price = screen.getByLabelText('Preço unitário de SKU-p1 · Pneu 185')
    fireEvent.change(price, { target: { value: '2700,00' } })
    expect(screen.getByRole('alert').textContent).toMatch(/O preço mínimo de SKU-p1 · Pneu 185 é R\$\s?2\.790,00\./)
    expect((screen.getByRole('button', { name: 'Salvar cotação' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(price, { target: { value: '2850,00' } })
    const save = screen.getByRole('button', { name: 'Salvar cotação' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled())
    expect(mocks.mutateAsync.mock.calls[0]![0]).toEqual({ quoteId: undefined, input: { itens: [{ productId: P1, quantidade: 1, precoUnitario: 2850 }] } })
  })

  it('total e economia somam os itens; o alerta de crédito aparece sem bloquear', () => {
    mocks.credit = { data: { disponivel: true, alertas: {}, avaliacao: { tipo: 'acima', excedente: 5800, limite: 50000 } } }
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar SKU-p1 · Pneu 185' }))
    fireEvent.change(screen.getByLabelText('Quantidade de SKU-p1 · Pneu 185'), { target: { value: '20' } })
    expect(screen.getByText(/Total:/).textContent).toMatch(/R\$\s?55\.800,00/)
    expect(screen.getByText(/Economia com ofertas:/).textContent).toMatch(/R\$\s?6\.200,00/)
    expect(screen.getByText(/R\$\s?5\.800,00 acima do limite de crédito/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Salvar cotação' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('busca sem resultado orienta e oferece limpar a busca (MSG-036)', () => {
    mocks.catalog = { ...mocks.catalog, data: [] }
    renderEditor()
    fireEvent.change(screen.getByLabelText('Buscar produto'), { target: { value: 'xyz' } })
    expect(screen.getByText('Nenhum produto encontrado para "xyz".')).toBeTruthy()
    // O campo do DS também tem o "Limpar busca" (o X); o do estado vazio é o último.
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpar busca' }).at(-1)!)
    expect((screen.getByLabelText('Buscar produto') as HTMLInputElement).value).toBe('')
  })

  it('editar: item já cotado mantém o piso congelado; cancelar com alteração pede confirmação (MSG-026)', () => {
    const onOpenChange = vi.fn()
    const quote: QuoteDto = {
      id: 'q1', leadId: 'l1', status: 'aberta', total: 2790, economia: 310, criadaEm: '2026-10-01T12:00:00Z', itensAlteradosEm: '2026-10-01T12:00:00Z', canceladaEm: null, propostas: 0,
      itens: [{ id: 'i1', productId: P1, offerId: 'o1', ofertaNome: 'Oferta B', descricao: 'SKU-p1 · Pneu 185', unidade: 'un', quantidade: 1, precoTabela: 3100, pisoPreco: 2790, precoUnitario: 2790, subtotal: 2790 }],
    }
    renderEditor({ quote, onOpenChange })
    expect(screen.getByText(/Mínimo R\$\s?2\.790,00/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Quantidade de SKU-p1 · Pneu 185'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByText('Descartar as alterações?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('separa o catálogo dos itens adicionados com divisor e título com a contagem', () => {
    renderEditor()
    const divider = screen.getByTestId('quote-items-divider')
    expect(divider.textContent).toBe('Itens da cotação (0)')
    expect(divider.querySelector('[data-orientation="horizontal"], [role="none"], [role="separator"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar SKU-p1 · Pneu 185' }))
    expect(screen.getByTestId('quote-items-divider').textContent).toBe('Itens da cotação (1)')
  })

  it('catálogo mostra 5 produtos por vez (linha de altura fixa e lista com rolagem)', () => {
    renderEditor()
    const list = screen.getByTestId('quote-catalog-list')
    expect(list.className).toContain('overflow-y-auto')
    expect(list.className).toContain('max-h-[calc(17.5rem+6px)]')
    const row = screen.getByText('Pneu 185').closest('li')!
    expect(row.className).toContain('h-14')
  })

  it('busca e filtro de oferta na mesma linha, com a mesma altura do campo', () => {
    renderEditor()
    const search = screen.getByRole('searchbox', { name: 'Buscar produto' })
    expect(search.parentElement!.className).toContain('h-9')
    const tabs = screen.getByRole('radiogroup', { name: 'Filtrar por oferta' })
    expect(tabs.className).toContain('h-9')
    // O seletor tem uma raiz própria (rolagem com degradê, ZC-57): ela é o item da linha e leva a largura total do
    // celular e o `shrink-0`; a linha continua alinhada ao centro.
    const item = tabs.parentElement!
    expect(item.classList.contains('w-full')).toBe(true)
    expect(item.classList.contains('shrink-0')).toBe(true)
    expect(item.parentElement!.className).toContain('items-center')
  })
})
