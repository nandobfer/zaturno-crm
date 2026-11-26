/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'
import type { ProductDto } from '@/features/products/types'

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), save: vi.fn(), upload: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStock', () => ({ useStockAccess: () => ({ enabled: false, isLoading: false, fonte: null }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', async () => ({ ...(await import('../../helpers/tab-route')).nextNavigationMock(), useRouter: () => ({ push: mocks.push, replace: mocks.replace }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/products/hooks/useProducts', () => ({
  useSaveProduct: () => ({ mutateAsync: mocks.save, isPending: false }),
  useProductImage: () => ({ mutate: vi.fn(), mutateAsync: mocks.upload, isPending: false }),
}))
vi.mock('@/features/products/components/prices/ProductPricesTab', () => ({ ProductPricesTab: () => <p>Conteúdo de preços</p> }))
vi.mock('@/features/products/components/offers/ProductOffersTab', () => ({ ProductOffersTab: () => <p>Conteúdo de ofertas</p> }))
vi.mock('@/features/products/components/ProductDeleteDialog', () => ({ ProductDeleteDialog: () => null }))
vi.mock('@/features/products/components/form/ProductSummaryCard', () => ({ ProductSummaryCard: ({ image }: { image: React.ReactNode }) => <aside>{image}</aside> }))
vi.mock('@/features/products/components/form/ProductImageField', () => ({
  ProductImageField: ({ onSelect }: { onSelect: (file: File) => void }) => (
    <button type="button" onClick={() => onSelect(new File(['x'], 'pneu.png', { type: 'image/png' }))}>
      Escolher imagem
    </button>
  ),
}))

import { ProductForm } from '@/features/products/components/form/ProductForm'

const PRODUCT = {
  id: 'p1', sku: 'PN-1', nome: 'Pneu 295', descricao: '', categoria: 'Pneus', unidade: 'un', preco: 1500, precos: [], precoUf: { uf: '*', valor: 1500, propria: true, proximo: null },
  precosBase: [], origem: { tipo: 'manual', em: null }, campos: {}, imagemUrl: null, ativo: true, ofertas: 0, ofertaVigente: null, atualizadoEm: null,
} as unknown as ProductDto

const nome = () => screen.getByLabelText('Nome') as HTMLInputElement
const typeName = (value: string) => fireEvent.change(nome(), { target: { value } })
// Abas do Radix (Tabs do DS) trocam no mouseDown.
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }))
const dialogOpen = () => screen.queryByText('Descartar as alterações?') !== null

beforeEach(() => {
  vi.clearAllMocks()
  tabRouter.reset('/acme/produtos/p1/geral')
  mocks.upload.mockResolvedValue(null)
})
afterEach(() => cleanup())

describe('produto com alterações não salvas (#59)', () => {
  it('trocar de aba abre o aviso; continuar editando mantém a aba Geral com o nome alterado', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('Pneu 295 novo')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    openTab('Preços')
    expect(dialogOpen()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(dialogOpen()).toBe(false)
    expect(screen.queryByText('Conteúdo de preços')).toBeNull()
    expect(nome().value).toBe('Pneu 295 novo')
  })

  it('descartar abre a aba Preços e, ao voltar para Geral, o nome original está lá', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('Outro nome')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    openTab('Preços')
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(screen.getByText('Conteúdo de preços')).toBeTruthy())
    openTab('Geral')
    await waitFor(() => expect(nome().value).toBe('Pneu 295'))
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('salvar e continuar salva o produto e abre a aba Preços', async () => {
    mocks.save.mockResolvedValue({ ...PRODUCT, nome: 'Pneu salvo' })
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('Pneu salvo')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    openTab('Preços')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(screen.getByText('Conteúdo de preços')).toBeTruthy())
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Pneu salvo' }))
  })

  it('critério 2 (ZC-35): editar o produto ativo para R$ 0,00 salva grátis, sem erro de preço', async () => {
    mocks.save.mockResolvedValue({ ...PRODUCT, preco: 0 })
    render(<ProductForm product={PRODUCT} defs={[]} />)
    const preco = screen.getByLabelText(/Preço à vista/) as HTMLInputElement
    act(() => preco.focus())
    preco.setSelectionRange(0, preco.value.length)
    fireEvent.keyDown(preco, { key: '0' })
    expect(preco.value).toBe('0,00')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ preco: 0, ativo: true })))
    expect(screen.queryByText(/Informe o preço/)).toBeNull()
  })

  it('critério 3 (ZC-35): apagar o preço deixa o campo vazio, que não é grátis: não salva e pede o preço', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    const preco = screen.getByLabelText(/Preço à vista/) as HTMLInputElement
    act(() => preco.focus())
    preco.setSelectionRange(0, preco.value.length)
    fireEvent.keyDown(preco, { key: 'Backspace' })
    expect(preco.value).toBe('')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Informe o preço do produto ativo (R$ 0,00 = grátis)')).toBeTruthy()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('produto inativo salvo sem preço: editar só o nome salva sem pedir preço e continua sem preço (null, não grátis)', async () => {
    mocks.save.mockResolvedValue({ ...PRODUCT, ativo: false, nome: 'Pneu inativo revisado' })
    const inativo = { ...PRODUCT, ativo: false, preco: 0, precoUf: { uf: '*', valor: null, propria: false, proximo: null } } as unknown as ProductDto
    render(<ProductForm product={inativo} defs={[]} />)
    expect((screen.getByLabelText(/Preço à vista/) as HTMLInputElement).value).toBe('')
    typeName('Pneu inativo revisado')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Pneu inativo revisado', ativo: false, preco: null })))
    expect(screen.queryByText(/Informe o preço/)).toBeNull()
  })

  it('critério 3 (ZC-35): produto salvo sem preço abre com o campo vazio (não R$ 0,00) e só salva com o preço informado', async () => {
    const semPreco = { ...PRODUCT, preco: 0, precoUf: { uf: '*', valor: null, propria: false, proximo: null } } as unknown as ProductDto
    render(<ProductForm product={semPreco} defs={[]} />)
    const preco = screen.getByLabelText(/Preço à vista/) as HTMLInputElement
    expect(preco.value).toBe('')
    typeName('Pneu 295 revisado')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Informe o preço do produto ativo (R$ 0,00 = grátis)')).toBeTruthy()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('salvar e continuar com o nome vazio mantém a pessoa na tela com o erro no campo', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    openTab('Preços')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(dialogOpen()).toBe(false))
    expect(screen.queryByText('Conteúdo de preços')).toBeNull()
    expect(nome().getAttribute('aria-invalid')).toBe('true')
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('alterar e voltar ao valor original não abre o aviso', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('Pneu 2950')
    typeName('Pneu 295')
    openTab('Preços')
    await waitFor(() => expect(screen.getByText('Conteúdo de preços')).toBeTruthy())
    expect(dialogOpen()).toBe(false)
  })

  it('Cancelar com alterações abre o aviso antes de voltar para a lista', async () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    typeName('Outro nome')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(dialogOpen()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/produtos'))
  })

  it('novo produto: a imagem escolhida conta como alteração e salvar segue para o destino pedido, não para o produto', async () => {
    mocks.save.mockResolvedValue({ ...PRODUCT, id: 'p9', nome: 'Pneu novo' })
    render(<ProductForm product={null} defs={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escolher imagem' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(dialogOpen()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }))

    typeName('Pneu novo')
    fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'PN-9' } })
    // Critério 1 (ZC-35): o preço começa em R$ 0,00 e o produto ativo salva grátis, sem o erro de preço.
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/produtos'))
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ preco: 0, ativo: true }))
    expect(screen.queryByText(/Informe o preço do produto ativo/)).toBeNull()
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ id: 'p9' }))
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('novo produto salvo: a sentinela sai antes de trocar "novo" pelo produto, e o voltar não reabre o formulário vazio (ZC-59)', async () => {
    tabRouter.reset('/acme/produtos/novo')
    mocks.save.mockResolvedValue({ ...PRODUCT, id: 'p9', nome: 'Pneu novo' })
    const log: string[] = []
    mocks.replace.mockImplementation((href: string) => log.push(`replace ${href}`))
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      log.push('back')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    render(<ProductForm product={null} defs={[]} />)
    typeName('Pneu novo')
    fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'PN-9' } })
    // Com alteração, a sentinela (mesma URL) entra no histórico.
    await waitFor(() => expect(tabRouter.push).toHaveBeenCalledWith(expect.stringContaining('/acme/produtos/novo')))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(log).toContain('replace /acme/produtos/p9/geral'))
    expect(log.filter((entry) => entry === 'back')).toHaveLength(1)
    expect(log.indexOf('back')).toBeLessThan(log.indexOf('replace /acme/produtos/p9/geral'))
    back.mockRestore()
  })
})

describe('abas do produto no caminho (ZC-27)', () => {
  it('trocar de aba sem alterações muda o caminho; o caminho-base e o link antigo ?aba= redirecionam', () => {
    render(<ProductForm product={PRODUCT} defs={[]} />)
    openTab('Preços')
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/produtos/p1/precos')
    expect(screen.getByText('Conteúdo de preços')).toBeTruthy()
    cleanup()
    tabRouter.reset('/acme/produtos/p1?aba=ofertas')
    render(<ProductForm product={PRODUCT} defs={[]} />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/produtos/p1/ofertas')
    expect(screen.getByText('Conteúdo de ofertas')).toBeTruthy()
  })

  it('sem fonte de estoque, /estoque cai na Geral; produto novo não mexe no caminho', () => {
    tabRouter.reset('/acme/produtos/p1/estoque')
    render(<ProductForm product={PRODUCT} defs={[]} />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/produtos/p1/geral')
    cleanup()
    tabRouter.reset('/acme/produtos/novo')
    render(<ProductForm product={null} defs={[]} />)
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })
})
