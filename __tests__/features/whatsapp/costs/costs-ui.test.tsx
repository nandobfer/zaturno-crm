/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../../helpers/framer-motion'
import type { PricingTableDto, SpendLimitStateDto, SpendOverviewDto } from '@/features/whatsapp/costs/types'

const mocks = vi.hoisted(() => ({ pricing: vi.fn(), savePricing: vi.fn(), saveLimit: vi.fn(), banner: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/whatsapp/costs/hooks/useMetaPricing', () => ({ useMetaPricing: () => mocks.pricing(), useSaveMetaPricing: () => ({ mutateAsync: mocks.savePricing, isPending: false }) }))
vi.mock('@/features/whatsapp/costs/hooks/useWhatsAppCosts', () => ({
  useSaveSpendLimit: () => ({ mutateAsync: mocks.saveLimit, isPending: false }),
  useCostBanner: () => mocks.banner(),
  whatsAppCostKeys: { banner: () => ['b'] },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

import { MetaPricingCard } from '@/features/integrations/components/meta/MetaPricingCard'
import { SpendLimitDialog } from '@/features/settings/components/whatsapp/costs/SpendLimitDialog'
import { CostTotals } from '@/features/settings/components/whatsapp/costs/CostTotals'
import { WhatsAppCostBanner } from '@/features/company-plan/components/WhatsAppCostBanner'

const row = (item: string, rotulo: string, valor: number | null) => ({ item, rotulo, conhecida: true, valor, vigenteDesde: valor === null ? null : '2026-01-01T03:00:00.000Z', proximas: [], historico: [] })
const TABLE: PricingTableDto = { pais: 'BR', moeda: 'BRL', linhas: [row('MARKETING', 'Marketing', 0.35), row('UTILITY', 'Utilidade', null)], franquia: row('franquia_servico', 'Franquia', 1000) }

const limitState = (over: Partial<SpendLimitStateDto> = {}): SpendLimitStateDto => ({ escopo: 'empresa', numeroId: null, numeroTitulo: null, consumo: 120, limites: { plano: null, empresa: null, numero: null }, vigente: null, percent: null, nivel: 'ok', atingido: false, excedido: 0, aoAtingir: 'so_avisar', acaoEfetiva: 'so_avisar', ...over })
const OVERVIEW: SpendOverviewDto = { ciclo: { inicio: '2026-11-01T12:00:00.000Z', fim: '2026-12-01T12:00:00.000Z' }, plano: { nome: 'Lua', limite: null }, empresa: limitState(), numeros: [], consumoPorNumero: { n1: 30 }, limiares: { aviso: 80, critico: 100 } }

beforeEach(() => {
  mocks.pricing.mockReturnValue({ data: TABLE, isLoading: false, isError: false, refetch: vi.fn() })
  mocks.savePricing.mockResolvedValue(TABLE)
  mocks.saveLimit.mockResolvedValue({ acimaDoConsumo: false })
  window.localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('integração Meta › Custos (ZC-45)', () => {
  it('categoria sem preço mostra "Sem preço definido"; salvar pede confirmação com as mudanças', async () => {
    render(<MetaPricingCard readOnly={false} />)
    expect(screen.getByTestId('meta-price-UTILITY').textContent).toContain('Sem preço definido')
    const save = screen.getByRole('button', { name: 'Salvar preços' })
    expect(save.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Mensagens grátis por número/mês'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preços' }))
    expect(await screen.findByText('Salvar os preços por mensagem?')).toBeTruthy()
    expect(mocks.savePricing).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar preços' }).at(-1)!)
    await waitFor(() => expect(mocks.savePricing).toHaveBeenCalledWith({ linhas: [expect.objectContaining({ item: 'franquia_servico', valor: 500 })] }))
  })

  it('sem integrations.meta.edit: somente leitura, sem campos nem salvar', () => {
    render(<MetaPricingCard readOnly />)
    expect(screen.queryByRole('button', { name: 'Salvar preços' })).toBeNull()
    expect(screen.queryByLabelText('Vigência a partir de')).toBeNull()
  })
})

describe('custos da empresa (ZC-45)', () => {
  it('estimado e custo real sempre lado a lado, inclusive com erro do real', () => {
    render(<CostTotals estimado={{ custo: 12.5, cobraveis: 3, gratuitas: 2, semPreco: 1 }} real={{ data: undefined, loading: false, error: true, fetching: false, onRetry: vi.fn() }} />)
    expect(screen.getByTestId('estimated-cost-block').textContent).toContain('3 mensagens cobráveis · 2 gratuitas')
    expect(screen.getByTestId('real-cost-block').textContent).toContain('Não foi possível consultar a Meta agora')
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
    expect(screen.getByText('Totais parciais: 1 mensagem sem preço definido')).toBeTruthy()
  })

  it('"Definir limite mensal": Número só com número escolhido; aviso quando o valor já foi ultrapassado; 4 opções ao atingir', async () => {
    const { unmount } = render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={null} numeroConsumo={0} />)
    expect(screen.getByRole('radio', { name: 'Escolha um número no filtro para definir o limite dele' }).hasAttribute('disabled')).toBe(true)
    for (const label of ['Só avisar', 'Pausar campanhas', 'Bloquear templates', 'Bloquear todos os envios']) expect(screen.getByRole('radio', { name: label })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Limite mensal (R$)'), { target: { value: '10000' } })
    expect(await screen.findByText('Este valor já foi ultrapassado neste mês.')).toBeTruthy()
    unmount()
    render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={{ id: 'n1', titulo: 'Loja' }} numeroConsumo={30} />)
    expect(screen.getByRole('radio', { name: 'Número Loja' }).hasAttribute('disabled')).toBe(false)
  })
})

describe('faixa de custo no topo (ZC-45)', () => {
  it('mostra o texto e "Ver custos"; fechada some e volta ao subir de faixa', () => {
    mocks.banner.mockReturnValue({ data: { nivel: 'aviso', percent: 85 } })
    const { rerender } = render(<WhatsAppCostBanner />)
    expect(screen.getByTestId('whatsapp-cost-banner').textContent).toContain('O gasto com WhatsApp chegou a 85% do limite mensal')
    expect(screen.getByRole('link', { name: 'Ver custos' }).getAttribute('href')).toBe('/acme/configuracoes/whatsapp/custos')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o aviso de custo do WhatsApp' }))
    expect(screen.queryByTestId('whatsapp-cost-banner')).toBeNull()
    mocks.banner.mockReturnValue({ data: { nivel: 'atingido', percent: 100 } })
    rerender(<WhatsAppCostBanner />)
    expect(screen.getByTestId('whatsapp-cost-banner').textContent).toContain('O limite mensal de gasto com WhatsApp foi atingido')
  })
})
