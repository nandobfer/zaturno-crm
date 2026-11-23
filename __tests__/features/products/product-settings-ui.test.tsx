/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { RoutedTab, tabRouter } from '../../helpers/tab-route'
import type { PaymentConditionDto } from '@/features/products/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), conditions: vi.fn(), archive: vi.fn(), create: vi.fn(), fields: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/products/hooks/usePaymentConditions', () => ({
  usePaymentConditions: () => mocks.conditions(),
  usePaymentConditionsRealtime: vi.fn(),
  useReorderPaymentConditions: () => ({ mutate: vi.fn() }),
  useArchivePaymentCondition: () => ({ mutate: mocks.archive, isPending: false }),
  useCreatePaymentCondition: () => ({ mutateAsync: mocks.create, isPending: false }),
  useUpdatePaymentCondition: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({
  useCustomFieldSettings: () => mocks.fields(),
  useCustomFieldsRealtime: vi.fn(),
  useReorderCustomFields: () => ({ mutate: vi.fn() }),
  useArchiveCustomField: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateCustomField: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateCustomField: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

import { ProductSettingsTab } from '@/features/products/components/settings/ProductSettingsTab'

const condition = (over: Partial<PaymentConditionDto>): PaymentConditionDto => ({ id: 'c6', chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela', base: false, arquivado: false, ...over })
const CONDITIONS = [
  condition({ id: 'base', chave: 'a_vista', rotulo: 'À vista / 28dd', parcelas: 1, valorInformado: 'total', base: true }),
  condition({}),
  condition({ id: 'c2', chave: '2x', rotulo: '2X', parcelas: 2, arquivado: true }),
]

const BASE = '/acme/configuracoes/produtos'
const renderTab = () => render(<RoutedTab base={BASE}>{(secao) => <ProductSettingsTab secao={secao} />}</RoutedTab>)

beforeEach(() => {
  vi.clearAllMocks()
  tabRouter.reset(BASE)
  mocks.can.mockReturnValue(true)
  mocks.conditions.mockReturnValue({ data: CONDITIONS, isLoading: false, isError: false })
  mocks.fields.mockReturnValue({ data: { campos: [], fonteClientes: null, fontePausada: null, limite: 50 }, isLoading: false, isError: false })
})
afterEach(cleanup)

describe('Configurações › Produtos', () => {
  it('lista a base fixa (sem arquivar) e as parceladas com o que a planilha informa', () => {
    renderTab()
    expect(screen.getByText('À vista / 28dd')).toBeTruthy()
    expect(screen.getByText('Base')).toBeTruthy()
    expect(screen.getByText('Preço cheio: as ofertas dão desconto sobre ele')).toBeTruthy()
    expect(screen.getByText('6 parcelas · informa o valor da parcela')).toBeTruthy()
    // Só a 6X tem "Arquivar" (a base não arquiva; a 2X está arquivada e oculta).
    expect(screen.getAllByRole('button', { name: 'Arquivar condição' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar condição' }))
    expect(mocks.archive).toHaveBeenCalledWith({ condition: CONDITIONS[1], arquivado: true })
    fireEvent.click(screen.getByRole('button', { name: /Arquivadas \(1\)/ }))
    expect(screen.getByRole('button', { name: 'Restaurar condição' })).toBeTruthy()
  })

  it('nova condição: o exemplo mostra parcela × total e some com 1 parcela', () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /Nova condição/ }))
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '6' } })
    expect(screen.getByText('Informe a parcela: 6x de R$ 273,00 = R$ 1.638,00 no total.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '1' } })
    expect(screen.getByText('Preço único (à vista, 28 dias…).')).toBeTruthy()
    expect(screen.queryByRole('radiogroup', { name: 'O preço informado é' })).toBeNull()
  })

  it('só com settings.products.view: sem criar, editar, arquivar nem arrastar', () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.products.manage')
    renderTab()
    expect(screen.queryByRole('button', { name: /Nova condição/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar condição' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Mover/ })).toBeNull()
  })

  it('aba "Atributos do produto" com estado vazio, onde aparecem e o aviso dos internos', () => {
    renderTab()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Atributos do produto/ }))
    fireEvent.click(screen.getByRole('tab', { name: /Atributos do produto/ }))
    expect(screen.getByText('Nenhum campo da empresa')).toBeTruthy()
    expect(screen.getByText(/preenchido em “Informações adicionais” no cadastro/)).toBeTruthy()
    expect(screen.getByText(/ Atributos internos nunca vão ao Agente Atendente\. \d+ de \d+ atributos ativos\.$/)).toBeTruthy()
    expect(tabRouter.path).toBe(`${BASE}/campos`)
  })

  it('cada sub-aba no caminho (ZC-27): sem sub-aba abre Condições de pagamento; /campos abre Atributos', () => {
    renderTab()
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/condicoes`, { scroll: false })
    expect(screen.getByRole('tab', { name: /Condições de pagamento/ }).getAttribute('aria-selected')).toBe('true')
    cleanup()
    tabRouter.reset(`${BASE}/campos`)
    renderTab()
    expect(screen.getByText('Nenhum campo da empresa')).toBeTruthy()
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })
})
