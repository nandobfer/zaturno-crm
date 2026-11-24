/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FormProvider, useForm } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStockRealtime', () => ({ useStockRealtime: () => undefined }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { ProductsPicker } from '@/features/campaigns/components/wizard/offer/ProductsPicker'
import { DEFAULT_CAMPAIGN, type CampaignInput } from '@/features/campaigns/schemas'

type Params = { ids?: string; estoqueFiliais?: string; comEstoque?: string }
const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })
const P230 = '64b000000000000000000230'
const aviso = { selo: 'sem_estoque', mensagem: 'Pneu 230 está sem estoque em 1 das filiais escolhidas.' }
const item = (id: string, nome: string, estoqueCampanha?: unknown, valor: number | null = 100) => ({
  id,
  sku: nome.toUpperCase(),
  nome,
  categoria: '',
  // `preco` é 0 sem preço (basePrice); quem decide é `precoUf.valor` (`null` = sem preço).
  preco: valor ?? 0,
  precoUf: { uf: '*', valor, propria: true, proximo: null },
  imagemUrl: null,
  ...(estoqueCampanha ? { estoqueCampanha } : {}),
})
const list = (items: unknown[], estoqueCampanha: unknown = { erro: false }) => ok({ items, total: items.length, categorias: [], ufs: [], estoque: null, estoqueCampanha })

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function Picker({ value = [P230] }: { value?: string[] }) {
  const form = useForm<CampaignInput>({ defaultValues: { ...DEFAULT_CAMPAIGN, segmento: { filiais: ['64b0000000000000000000b1'], filtros: {} } } })
  return (
    <QueryClientProvider client={client()}>
      <FormProvider {...form}>
        <ProductsPicker value={value} onChange={vi.fn()} readOnly={false} />
      </FormProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockImplementation((_url: string, config?: { params?: Params }) =>
    config?.params?.ids ? list([item(P230, 'Pneu 230', { disponivel: 0, aviso })]) : list([item('64b000000000000000000001', 'Pneu 1', { disponivel: 3, aviso: null })]),
  )
})
afterEach(() => cleanup())

describe('seletor de produtos da campanha: estoque (issue #153)', () => {
  it('regressão: o escolhido fora dos 200 primeiros mostra selo e aviso; o estoque vem de /products nas filiais do segmento, não de /stock/lookup', async () => {
    render(<Picker />)
    expect(await screen.findByText('Pneu 230 está sem estoque em 1 das filiais escolhidas.')).toBeTruthy()
    const urls = mocks.get.mock.calls.map(([url]) => url as string)
    expect(urls.some((url) => url.includes('/stock/lookup'))).toBe(false)
    const chosen = mocks.get.mock.calls.find(([, config]) => (config as { params?: Params })?.params?.ids)!
    expect(chosen[0]).toBe('/acme/products')
    expect((chosen[1] as { params: Params }).params).toMatchObject({ ids: P230, estoqueFiliais: '64b0000000000000000000b1' })
  })

  it('"Com estoque" é pedido ao servidor (sobre o catálogo inteiro)', async () => {
    render(<Picker value={[]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Com estoque' }))
    await waitFor(() => expect(mocks.get.mock.calls.some(([, config]) => (config as { params?: Params })?.params?.comEstoque === 'sim')).toBe(true))
  })

  it('falha ao carregar o estoque mostra o erro com "Tentar de novo", que refaz as consultas', async () => {
    mocks.get.mockImplementation(() => list([item('64b000000000000000000001', 'Pneu 1')], { erro: true }))
    render(<Picker />)
    expect(await screen.findByText('Não foi possível carregar o estoque.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Com estoque' })).toBeNull()
    const calls = mocks.get.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThan(calls))
  })
})

describe('seletor de produtos da campanha: produto grátis (ZC-35)', () => {
  it('grátis aparece para escolha com "Grátis"; sem preço fica de fora da lista e o escolhido sem preço é marcado', async () => {
    const BRINDE = '64b000000000000000000002'
    const SEM = '64b000000000000000000003'
    mocks.get.mockImplementation((_url: string, config?: { params?: Params }) =>
      config?.params?.ids ? list([item(BRINDE, 'Brinde chosen', undefined, 0), item(SEM, 'Sem chosen', undefined, null)]) : list([item(BRINDE, 'Brinde', undefined, 0), item(SEM, 'Sem preco', undefined, null)]),
    )
    render(<Picker value={[BRINDE, SEM]} />)
    const options = await screen.findByRole('list', { name: 'Produtos ativos' })
    expect(options.textContent).toContain('Brinde')
    expect(options.textContent).toContain('Grátis')
    expect(options.textContent).not.toContain('Sem preco')
    const chosen = screen.getByRole('list', { name: 'Produtos escolhidos' })
    await waitFor(() => expect(chosen.textContent).toContain('Brinde chosen'))
    expect(chosen.textContent).toContain('Grátis')
    expect(chosen.textContent).toContain('sem preço')
  })
})
