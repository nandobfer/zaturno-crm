/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { CampaignCostDto } from '@/features/campaigns/types'

const mocks = vi.hoisted(() => ({ query: {} as Record<string, unknown>, refetch: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/campaigns/hooks/useCampaignDispatch', () => ({ useCampaignCost: () => mocks.query }))

import { CampaignCostCard } from '@/features/campaigns/components/dispatch/CampaignCostCard'

const COST: CampaignCostDto = {
  disponivel: true,
  motivo: null,
  custo: 21.5,
  moeda: 'BRL',
  porCategoria: [
    { categoria: 'MARKETING', entregues: 40, volumeNumero: 100, custoNumero: 50, custo: 20 },
    { categoria: 'UTILITY', entregues: 10, volumeNumero: 20, custoNumero: 3, custo: 1.5 },
  ],
  parcial: true,
  compartilhado: false,
  periodo: { inicio: '2026-11-05T03:00:00.000Z', fim: '2026-11-06T03:00:00.000Z' },
  avisos: ['A Meta não informa o custo desta conta (crédito de parceiro).'],
}
const state = (over: Record<string, unknown>) => ({ isPending: false, isError: false, isFetching: false, data: undefined, error: null, refetch: mocks.refetch, ...over })
const normalize = (text: string | null) => (text ?? '').replace(/\s/g, ' ')

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

describe('card de custo real da campanha (ZC-37)', () => {
  it('mostra o custo, cada categoria com os entregues cobrados no número, o aviso de parcial e os avisos da Meta', () => {
    mocks.query = state({ data: COST })
    render(<CampaignCostCard campaignId="c1" />)
    expect(screen.getByText('Custo real (Meta)')).toBeTruthy()
    const items = screen.getAllByRole('listitem').map((item) => normalize(item.textContent))
    expect(items).toEqual(['Marketing · 40 de 100 cobradas no númeroR$ 20,00', 'Utilidade · 10 de 20 cobradas no númeroR$ 1,50'])
    expect(screen.getByText(/Parcial: a Meta consolida os valores em algumas horas\./)).toBeTruthy()
    expect(screen.getByText(/crédito de parceiro/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }))
    expect(mocks.refetch).toHaveBeenCalled()
  })

  it('indisponível mostra o motivo; erro mostra a mensagem e "Tentar novamente"', () => {
    mocks.query = state({ data: { ...COST, disponivel: false, motivo: 'O custo aparece depois dos primeiros envios.', porCategoria: [] } })
    render(<CampaignCostCard campaignId="c1" />)
    expect(screen.getByText('O custo aparece depois dos primeiros envios.')).toBeTruthy()
    cleanup()
    mocks.query = state({ isError: true, error: new Error('x') })
    render(<CampaignCostCard campaignId="c1" />)
    expect(screen.getByText('Não foi possível obter o custo real na Meta.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(mocks.refetch).toHaveBeenCalled()
  })
})
