/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { PaymentConditionDto, ProductDto, ProductPriceDto } from '@/features/products/types'

const mocks = vi.hoisted(() => ({ conditions: vi.fn(), remove: vi.fn(), save: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/products/hooks/usePaymentConditions', () => ({ usePaymentConditions: () => mocks.conditions(), usePaymentConditionsRealtime: vi.fn() }))
vi.mock('@/features/products/hooks/useProducts', () => ({
  useRemoveProductPrice: () => ({ mutate: mocks.remove, isPending: false }),
  useSetProductPrice: () => ({ mutateAsync: mocks.save, isPending: false }),
}))

import { ProductPricesTab } from '@/features/products/components/prices/ProductPricesTab'
import { PriceEntryDialog } from '@/features/products/components/prices/PriceEntryDialog'

const condition = (over: Partial<PaymentConditionDto>): PaymentConditionDto => ({ id: 'c', chave: 'a_vista', rotulo: 'À vista', parcelas: 1, valorInformado: 'total', base: true, arquivado: false, ...over })
const price = (uf: string, vigenteDesde: string, situacao: ProductPriceDto['situacao'], valores: Record<string, number>): ProductPriceDto => ({ uf, vigenteDesde, valores, situacao, importada: false })
const PRODUCT = {
  id: 'p1',
  precos: [price('*', '2026-01-01', 'vigente', { a_vista: 1500 }), price('PR', '2026-10-01', 'vigente', { a_vista: 1595, '6x': 273 }), price('PR', '2099-11-01', 'agendado', { a_vista: 1700 }), price('PR', '2026-09-01', 'anterior', { a_vista: 1550 }), { ...price('SC', '2099-11-01', 'agendado', { a_vista: 1455 }), importada: true }],
} as unknown as ProductDto

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conditions.mockReturnValue({ data: [condition({}), condition({ id: 'c6', chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', base: false })], isLoading: false, isError: false })
})
afterEach(cleanup)

describe('aba Preços do produto', () => {
  it('uma linha por UF (Todas as UFs primeiro), coluna por condição, total da parcela e o aviso do agendado', () => {
    render(<ProductPricesTab product={PRODUCT} readOnly={false} />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByRole('rowheader').textContent).toContain('Todas as UFs')
    expect(within(rows[1]!).getByRole('rowheader').textContent).toContain('PR')
    expect(rows[1]!.textContent).toMatch(/R\$\s273,00/)
    expect(rows[1]!.textContent).toMatch(/= R\$\s1\.638,00/)
    expect(rows[1]!.textContent).toContain('Novo preço em 01/11/2099')
    expect(rows[1]!.textContent).not.toMatch(/1\.700/)
    // Todas as UFs não tem "Remover"; o PR tem.
    expect(screen.queryByRole('button', { name: 'Remover *' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remover PR' })).toBeTruthy()
  })

  it('UF só com preço agendado: a linha mostra o que vale hoje (Todas as UFs, em cinza) e o selo; o agendado fica no histórico', () => {
    render(<ProductPricesTab product={PRODUCT} readOnly={false} />)
    const sc = screen.getAllByRole('row').find((row) => within(row).queryByRole('rowheader')?.textContent?.startsWith('SC'))!
    expect(sc.textContent).toContain('hoje vale o de Todas as UFs')
    expect(sc.textContent).toMatch(/R\$\s1\.500,00/)
    expect(sc.textContent).not.toMatch(/1\.455/)
    expect(sc.textContent).toContain('Novo preço em 01/11/2099')
  })

  it('histórico mostra agendado (cancelável) e anterior', () => {
    render(<ProductPricesTab product={PRODUCT} readOnly={false} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Histórico' })[0]!)
    expect(screen.getByText('Agendado')).toBeTruthy()
    expect(screen.getByText('Anterior')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar agendamento' }))
    expect(mocks.remove).toHaveBeenCalledWith({ uf: 'PR', vigenteDesde: '2099-11-01' })
  })

  it('remover UF pede confirmação explícita', () => {
    render(<ProductPricesTab product={PRODUCT} readOnly={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remover PR' }))
    expect(screen.getByText('Remover o preço de PR?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover UF' }))
    expect(mocks.remove).toHaveBeenCalledWith({ uf: 'PR' }, expect.anything())
  })

  it('somente leitura: sem adicionar, editar nem remover (o histórico continua)', () => {
    render(<ProductPricesTab product={PRODUCT} readOnly />)
    expect(screen.queryByRole('button', { name: /Adicionar UF/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Novo preço para/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remover/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Histórico' }).length).toBeGreaterThan(0)
  })
})

describe('preço de uma UF: maior que zero ou vazio (#54)', () => {
  const CONDITIONS = [condition({}), condition({ id: 'c6', chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', base: false })]
  const open = (ativo: boolean) => {
    render(<PriceEntryDialog open onOpenChange={vi.fn()} productId="p1" ativo={ativo} conditions={CONDITIONS} initial={{ uf: 'PR', valores: { a_vista: 1595 } }} usedUfs={[]} />)
    return document.getElementById('price-6x') as HTMLInputElement
  }

  it('critério 4: R$ 0,00 numa condição do produto ativo mostra o erro e não salva; vazio salva sem preço', async () => {
    mocks.save.mockResolvedValue({})
    const parcela = open(true)
    expect(parcela.value).toBe('')
    act(() => parcela.focus())
    fireEvent.keyDown(parcela, { key: '0' })
    expect(parcela.value).toBe('0,00')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preço' }))
    await waitFor(() => expect(screen.getByText('Informe um preço maior que R$ 0,00 ou deixe vazio')).toBeTruthy())
    expect(mocks.save).not.toHaveBeenCalled()

    act(() => parcela.focus())
    parcela.setSelectionRange(0, parcela.value.length)
    fireEvent.keyDown(parcela, { key: 'Backspace' })
    expect(parcela.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preço' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ uf: 'PR', valores: { a_vista: 1595 } })))
  })

  it('produto ativo: à vista R$ 0,00 = grátis e salva (ZC-35)', async () => {
    mocks.save.mockResolvedValue({})
    open(true)
    const avista = document.getElementById('price-a_vista') as HTMLInputElement
    act(() => avista.focus())
    avista.setSelectionRange(0, avista.value.length)
    fireEvent.keyDown(avista, { key: 'Backspace' })
    expect(avista.value).toBe('0,00')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preço' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ uf: 'PR', valores: { a_vista: 0 } })))
  })

  it('produto inativo: R$ 0,00 na condição vira sem preço e salva', async () => {
    mocks.save.mockResolvedValue({})
    const parcela = open(false)
    act(() => parcela.focus())
    fireEvent.keyDown(parcela, { key: '0' })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preço' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ valores: { a_vista: 1595 } })))
  })
})
