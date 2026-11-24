/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), can: vi.fn((_key: string) => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, patch: mocks.patch }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))

import { DiscountField } from '@/features/offers/components/shared/DiscountField'
import { ProductPicker } from '@/features/offers/components/form/ProductPicker'
import { OfferCard } from '@/features/offers/components/OfferCard'
import { ProductOffersTab } from '@/features/products/components/offers/ProductOffersTab'
import type { Discount } from '@/features/offers/constants'
import type { OfferDto, ProductOfferDto } from '@/features/offers/types'
import type { ProductDto } from '@/features/products/types'

const item = { id: 'i1', productId: 'p1', sku: 'SKU-1', nome: 'Pneu', unidade: 'un', imagemUrl: null, produtoAtivo: true, precoCheio: 100, precosBase: [{ uf: '*', desde: '2026-01-01', valor: 100 as number | null }], precosCondicoes: {}, linhas: [{ uf: '*', desconto: { tipo: 'percentual' as const, valor: 10 }, condicoes: {} }], preco: 90 }
const product: ProductDto = { id: 'p1', sku: 'SKU-1', nome: 'Pneu', descricao: '', categoria: 'Pneus', unidade: 'un', preco: 100, precosBase: [{ uf: '*', desde: '2026-01-01', valor: 100 }], imagemUrl: null, ativo: true, ofertas: 1, ofertaVigente: null, atualizadoEm: null } as unknown as ProductDto
const productOffer = (over: Partial<ProductOfferDto> = {}): ProductOfferDto => ({
  id: 'o1',
  codigo: 'OF-0001',
  nome: 'Promo outubro',
  ativa: true,
  situacao: 'vigente',
  vigencia: { inicio: '2026-10-01T03:00:00Z', fim: '2026-10-31T23:00:00Z' },
  filiais: 'todas',
  ufs: [],
  travada: false,
  item,
  outrosProdutos: 2,
  ...over,
})
const offer: OfferDto = {
  id: 'o1',
  codigo: 'OF-0001',
  nome: 'Promo outubro',
  descricao: '',
  ativa: true,
  situacao: 'vigente',
  vigencia: { inicio: '2026-10-01T03:00:00Z', fim: '2026-10-31T23:00:00Z' },
  vigenciaDias: { inicio: '2026-10-01', fim: '2026-10-31', indeterminada: false },
  filiais: 'todas',
  ufs: [],
  itens: [item],
  campanhasVinculadas: [],
  travada: false,
}

function withQuery(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})
afterEach(() => cleanup())

describe('DiscountField', () => {
  function Harness({ initial, compact }: { initial: Discount; compact?: boolean }) {
    const [value, setValue] = useState<Discount>(initial)
    return <DiscountField value={value} onChange={setValue} prices={{ precosBase: [{ uf: '*', desde: '2026-01-01', valor: 100 }], ufs: [], periodo: { inicio: '2026-10-01', fim: '2026-10-31' } }} compact={compact} />
  }

  it('com UFs na oferta, confere contra o menor preço delas e diz a UF', () => {
    function ByUf() {
      const [value, setValue] = useState<Discount>({ tipo: 'valor', valor: 85 })
      return <DiscountField value={value} onChange={setValue} prices={{ precosBase: [{ uf: '*', desde: '2026-01-01', valor: 100 }, { uf: 'SC', desde: '2026-01-01', valor: 80 }], ufs: ['PR', 'SC'], periodo: { inicio: '2026-10-01', fim: null } }} />
    }
    render(<ByUf />)
    expect(screen.getByRole('alert').textContent?.replace(/\u00a0/g, ' ')).toBe('O desconto é maior que o preço do produto em SC (R$ 80,00, o menor das UFs da oferta na vigência)')
  })

  it('desconto zero não é erro (0% e R$ 0)', () => {
    render(<Harness initial={{ tipo: 'percentual', valor: 0 }} />)
    expect(screen.queryByRole('alert')).toBeNull()
    cleanup()
    render(<Harness initial={{ tipo: 'valor', valor: 0 }} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('compacto (linha do item): tipo abreviado e valor lado a lado, com o texto completo acessível', () => {
    render(<Harness compact initial={{ tipo: 'percentual', valor: 10 }} />)
    const fixo = screen.getByRole('radio', { name: 'Preço promocional' })
    expect(fixo.textContent).toBe('Fixo')
    expect(fixo.getAttribute('title')).toBe('Preço promocional')
    expect(screen.getByRole('radio', { name: 'R$ de desconto' }).textContent).toBe('R$')
    const input = screen.getByLabelText('Desconto (%)')
    // Mesma linha: o seletor e o campo de valor dividem o mesmo contêiner flex (acima da caixa do campo).
    const box = input.parentElement!
    expect(box.parentElement!.closest('.flex.items-center')?.contains(screen.getByRole('radiogroup'))).toBe(true)
    expect(box.classList.contains('h-8')).toBe(true)
    expect(screen.queryByText(/Economia de/)).toBeNull()
  })

  it('mostra o preço final e a economia ao vivo', () => {
    render(<Harness initial={{ tipo: 'percentual', valor: 10 }} />)
    expect(screen.getByText(/Economia de R\$\s?10,00 por unidade \(10%\)/)).toBeTruthy()
  })

  it('desconto em R$ maior que o preço do produto vira erro acionável', () => {
    render(<Harness initial={{ tipo: 'valor', valor: 10 }} />)
    // Digitação bancária (como no Smart Desk): os dígitos entram pelos centavos.
    fireEvent.change(screen.getByLabelText('Desconto (R$)'), { target: { value: '15000' } })
    expect((screen.getByLabelText('Desconto (R$)') as HTMLInputElement).value).toBe('150,00')
    expect(screen.getByRole('alert').textContent).toBe('O desconto é maior que o preço do produto')
  })

  it('trocar para "Preço promocional" começa no preço final atual', () => {
    render(<Harness initial={{ tipo: 'percentual', valor: 20 }} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Preço promocional' }))
    expect((screen.getByLabelText('Preço promocional (R$)') as HTMLInputElement).value).toBe('80,00')
  })
})

describe('ProductPicker (busca de produtos da oferta)', () => {
  const option = (id: string, nome: string, ativo = true, valor: number | null = 100) => ({ id, sku: `SKU-${id}`, nome, unidade: 'un', preco: valor ?? 0, precosBase: [{ uf: '*', desde: '2026-01-01', valor }], precosCondicoes: {}, imagemUrl: null, ativo })

  it('busca no servidor, esconde os já na oferta, bloqueia inativos e escolhe pelo clique', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [option('p1', 'Pneu'), option('p2', 'Óleo'), option('p3', 'Filtro', false)] } })
    const onPick = vi.fn()
    withQuery(<ProductPicker selected={new Set(['p2'])} onPick={onPick} />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar produto/ }))
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    expect(mocks.get).toHaveBeenCalledWith('/acme/products/options', expect.anything())
    const inactive = screen.getByRole('option', { name: /Filtro/ })
    expect(inactive.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('option', { name: /Pneu/ }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
    fireEvent.click(screen.getByRole('button', { name: /Adicionar produto/ }))
    fireEvent.change(screen.getByLabelText('Buscar produto'), { target: { value: 'pneu' } })
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/acme/products/options', { params: { busca: 'pneu', ids: undefined } }))
  })

  it('produto grátis aparece "Grátis"; produto sem preço aparece "sem preço", não "Grátis" (ZC-35)', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [option('p1', 'Brinde', true, 0), option('p2', 'Sem tabela', false, null)] } })
    withQuery(<ProductPicker selected={new Set()} onPick={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar produto/ }))
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    expect(screen.getByRole('option', { name: /Brinde/ }).textContent).toContain('Grátis')
    const semPreco = screen.getByRole('option', { name: /Sem tabela/ }).textContent
    expect(semPreco).toContain('sem preço')
    expect(semPreco).not.toContain('Grátis')
  })
})

describe('ProductOffersTab (aba Ofertas do produto)', () => {
  it('lista só o preço deste produto em cada oferta, com os outros produtos resumidos e o link da oferta', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [productOffer()] } })
    withQuery(<ProductOffersTab product={product} />)
    await waitFor(() => expect(screen.getByText('Promo outubro')).toBeTruthy())
    expect(mocks.get).toHaveBeenCalledWith('/acme/products/p1/offers')
    expect(screen.getByText('10% de desconto')).toBeTruthy()
    expect(screen.getByText(/2 outros produtos/)).toBeTruthy()
    expect(screen.getByText('Promo outubro').closest('a')?.getAttribute('href')).toBe('/acme/ofertas/o1')
    expect(screen.getByRole('button', { name: /Nova oferta/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Editar desconto em Promo outubro' })).toBeTruthy()
  })

  it('oferta em campanha: ações do item bloqueadas; sem offers.edit, nenhuma ação', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [productOffer({ travada: true })] } })
    withQuery(<ProductOffersTab product={product} />)
    await waitFor(() => expect(screen.getByText('Em campanha')).toBeTruthy())
    // Bloqueada, a ação continua focável (aria-disabled) para a dica explicar o motivo.
    expect(screen.getByRole('button', { name: 'Editar desconto em Promo outubro' }).getAttribute('aria-disabled')).toBe('true')
    cleanup()
    mocks.can.mockImplementation((key: string) => key !== 'offers.edit')
    withQuery(<ProductOffersTab product={product} />)
    await waitFor(() => expect(screen.getByText('Promo outubro')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /Nova oferta/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Editar desconto/ })).toBeNull()
  })

  it('sem ofertas: estado vazio com a ação de criar', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [] } })
    withQuery(<ProductOffersTab product={product} />)
    await waitFor(() => expect(screen.getByText('Este produto ainda não está em nenhuma oferta')).toBeTruthy())
  })
})

describe('OfferCard', () => {
  it('vigência indeterminada aparece como "A partir de … · sem término"', () => {
    withQuery(<OfferCard offer={{ ...offer, vigencia: { inicio: '2026-10-01T12:00:00Z', fim: null } }} canEdit={false} canStartCampaign={false} onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
    expect(screen.getByText(/A partir de 01\/10\/2026 · sem término/)).toBeTruthy()
  })

  it('interruptor ativa/inativa e preço final com o cheio riscado', () => {
    const onToggle = vi.fn()
    const open = { ...offer, vigencia: { inicio: '2026-10-01T12:00:00Z', fim: null } }
    withQuery(<OfferCard offer={open} canEdit canStartCampaign onToggleActive={onToggle} onStartCampaign={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Oferta Promo outubro ativa'))
    expect(onToggle).toHaveBeenCalledWith(open, false)
    expect(screen.getByText(/R\$\s?100,00/).className).toContain('line-through')
    expect(screen.getByRole('button', { name: /Iniciar campanha/ })).toBeTruthy()
  })

  it('oferta encerrada mostra o interruptor desligado e travado, com "Encerrada em", mesmo gravada como ativa (#140, #78)', () => {
    const ended = { ...offer, situacao: 'encerrada' as const, vigencia: { inicio: '2026-10-07T03:00:00Z', fim: '2026-10-15T02:59:59Z' } }
    withQuery(<OfferCard offer={ended} canEdit canStartCampaign onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
    expect(screen.getByText('Encerrada')).toBeTruthy()
    const toggle = screen.getByLabelText('Oferta Promo outubro ativa') as HTMLButtonElement
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(toggle.disabled).toBe(true)
    expect(toggle.closest('[title]')?.getAttribute('title')).toBe('Encerrada em 14/10/2026')
  })

  it('oferta inativa com a vigência já terminada também trava o interruptor (#78)', () => {
    const ended = { ...offer, ativa: false, situacao: 'inativa' as const, vigencia: { inicio: '2026-10-07T03:00:00Z', fim: '2026-10-15T02:59:59Z' } }
    withQuery(<OfferCard offer={ended} canEdit canStartCampaign onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
    const toggle = screen.getByLabelText('Oferta Promo outubro ativa') as HTMLButtonElement
    expect(toggle.disabled).toBe(true)
    expect(toggle.closest('[title]')?.getAttribute('title')).toBe('Encerrada em 14/10/2026')
  })

  it('preço que varia entre as UFs das filiais vira faixa (menor → maior) com o detalhe por UF', () => {
    // RS tem preço próprio; PR e SC usam o de Todas as UFs. Em 01/11 (dentro da vigência) o RS muda.
    const precosBase = [{ uf: '*', desde: '2026-01-01', valor: 100 }, { uf: 'RS', desde: '2026-01-01', valor: 120 }, { uf: 'RS', desde: '2099-11-01', valor: 130 }]
    const byUf = { ...offer, ufs: ['PR', 'RS', 'SC'], vigenciaDias: { inicio: '2026-10-01', fim: '', indeterminada: true }, itens: [{ ...item, precosBase }] }
    withQuery(<OfferCard offer={byUf} canEdit={false} canStartCampaign={false} onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Preço por UF: de R\$\s90,00 a R\$\s108,00/ })).toBeTruthy()
    expect(screen.getByText('Preço muda em 01/11')).toBeTruthy()
  })

  describe('item sem preço nas UFs da oferta (#132) e item grátis (ZC-35)', () => {
    const always = { ...offer, vigencia: { inicio: '2026-01-01T03:00:00Z', fim: null }, vigenciaDias: { inicio: '2026-01-01', fim: '', indeterminada: true } }
    const zero = { ...item, id: 'i0', nome: 'Pneu sem preço', precosBase: [{ uf: '*', desde: '2026-01-01', valor: null }] }
    const free = { ...item, id: 'i2', nome: 'Brinde', precosBase: [{ uf: '*', desde: '2026-01-01', valor: 0 }], linhas: [{ uf: '*', desconto: null, condicoes: {} }] }

    it('produto grátis aparece "Grátis" e mantém "Iniciar campanha"', () => {
      withQuery(<OfferCard offer={{ ...always, itens: [free] }} canEdit={false} canStartCampaign onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
      expect(screen.getByText('Grátis')).toBeTruthy()
      expect(screen.queryByText('(fora da campanha)')).toBeNull()
      expect(screen.getByRole('button', { name: /Iniciar campanha/ })).toBeTruthy()
    })

    it('sem nenhum produto vendável: avisa no item, esconde "Iniciar campanha" e aponta a correção', () => {
      withQuery(<OfferCard offer={{ ...always, itens: [zero] }} canEdit={false} canStartCampaign onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
      expect(screen.getByText('(fora da campanha)')).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Iniciar campanha/ })).toBeNull()
      expect(screen.getByRole('status').textContent).toContain('Nenhum produto com preço nas UFs da oferta')
      expect(screen.getByRole('link', { name: 'Corrija os preços' }).getAttribute('href')).toBe('/acme/ofertas/o1')
    })

    it('com outro produto vendável: avisa só no item sem preço e mantém "Iniciar campanha"', () => {
      withQuery(<OfferCard offer={{ ...always, itens: [zero, item] }} canEdit={false} canStartCampaign onToggleActive={vi.fn()} onStartCampaign={vi.fn()} />)
      expect(screen.getAllByText('(fora da campanha)')).toHaveLength(1)
      expect(screen.getByRole('button', { name: /Iniciar campanha/ })).toBeTruthy()
      expect(screen.queryByRole('status')).toBeNull()
    })
  })
})
