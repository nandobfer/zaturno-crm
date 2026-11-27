/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

/** ZC-63: painel "Custos por agente" — carregando, vazio, erro, KPIs, tabela por agente, gráfico e divisão. */

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))

import { AiCostsPanel } from '@/features/ai/components/costs/AiCostsPanel'

const money = (usd: number | null) => ({ usd, brl: usd === null ? null : usd * 5 })
const totals = (listUsd: number | null, effectiveUsd: number | null, patch: Record<string, unknown> = {}) => ({
  listUsd,
  listBrl: listUsd === null ? null : listUsd * 5,
  effectiveUsd,
  effectiveBrl: effectiveUsd === null ? null : effectiveUsd * 5,
  savingsUsd: listUsd !== null && effectiveUsd !== null ? listUsd - effectiveUsd : null,
  savingsBrl: null,
  partial: false,
  brlPartial: false,
  missingPrices: [],
  estimated: false,
  notices: [],
  ...patch,
})
const agent = (key: string, label: string, list: number, effective: number, requests: number) => ({
  key,
  label,
  ...totals(list, effective),
  requests,
  failedRequests: 0,
  perCall: { list: money(list / requests), effective: money(effective / requests) },
  perCalendarDay: { list: money(list / 30), effective: money(effective / 30) },
  perActiveDay: { list: money(list / 2), effective: money(effective / 2) },
  activeDays: 2,
})
const row = (key: string, label: string) => ({ key, label, ...totals(1, 0.5), requests: 3, failedRequests: 0 })
const summary = (patch: Record<string, unknown> = {}) => ({
  total: { ...agent('outros', 'Todos os agentes', 10, 4, 50), ...patch },
  agents: [agent('atendente', 'Agente Atendente', 8, 3, 40), agent('garimpeiro', 'Agente Garimpeiro', 2, 1, 10)],
  days: [{ date: '2026-11-23', listUsd: 6, effectiveUsd: 2, listBrl: 30, effectiveBrl: 10, partial: false }],
  calendarDays: 30,
  breakdown: { providers: [row('gemini', 'Google')], models: [row('gemini/x', 'x (Google)')], plans: [row('p', 'Google · Conta A · Créditos')], companies: [row('c1', 'Acme')] },
})
const reply = (data: unknown) => ({ data: { success: true, data } })

function renderPanel(path = '/administracao/integracoes/ai/custos') {
  tabRouter.reset(path)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AiCostsPanel />
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('AiCostsPanel', () => {
  it('carregando mostra o esqueleto e depois os KPIs, a tabela por agente, o gráfico e a divisão', async () => {
    mocks.get.mockResolvedValue(reply(summary()))
    renderPanel()
    expect(screen.getByRole('status', { name: 'Carregando consumo' })).toBeTruthy()
    const agents = await screen.findByRole('table', { name: 'Custo por agente' })
    expect(agents.textContent).toContain('Agente Atendente')
    expect(agents.textContent).toContain('Agente Garimpeiro')
    const kpis = document.querySelector('[data-guide="ia.custos.totais"]')!
    expect(kpis.textContent).toContain('Custo de tabela')
    expect(kpis.textContent).toContain('Custo efetivo')
    expect(kpis.textContent).toContain('Economia')
    expect(screen.getByRole('img', { name: 'Custo por dia' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Custo por provedor' }).textContent).toContain('Google')
    expect(mocks.get.mock.calls[0]![0]).toBe('/ai/costs')
    expect(mocks.get.mock.calls[0]![1].params.from).toMatch(/T/)
  })

  it('a divisão troca entre provedor, modelo, chave/plano e empresa', async () => {
    mocks.get.mockResolvedValue(reply(summary()))
    renderPanel()
    await screen.findByRole('table', { name: 'Custo por provedor' })
    fireEvent.click(screen.getByRole('radio', { name: 'Chave/plano' }))
    expect((await screen.findByRole('table', { name: 'Custo por chave/plano' })).textContent).toContain('Conta A · Créditos')
    fireEvent.click(screen.getByRole('radio', { name: 'Empresa' }))
    expect((await screen.findByRole('table', { name: 'Custo por empresa' })).textContent).toContain('Acme')
  })

  it('clicar no agente filtra o painel pela URL (agente) e refaz a consulta', async () => {
    mocks.get.mockResolvedValue(reply(summary()))
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Agente Garimpeiro' }))
    await waitFor(() => expect(mocks.get.mock.calls.some((call) => call[1].params.agent === 'garimpeiro')).toBe(true))
  })

  it('agente na URL já recorta a consulta', async () => {
    mocks.get.mockResolvedValue(reply(summary()))
    renderPanel('/administracao/integracoes/ai/custos?agente=assistente')
    await waitFor(() => expect(mocks.get.mock.calls[0]![1].params.agent).toBe('assistente'))
  })

  it('totais parciais avisam os modelos sem preço; estimados e R$ indisponível também', async () => {
    mocks.get.mockResolvedValue(reply(summary({ partial: true, missingPrices: ['openai/whisper-1'], estimated: true, brlPartial: true, notices: ['Cotação PTAX de 23/11/2026 indisponível: o valor em R$ ficou parcial.'] })))
    renderPanel()
    expect(await screen.findByText(/sem preço para openai\/whisper-1/)).toBeTruthy()
    expect(screen.getByText(/são estimados/)).toBeTruthy()
    expect(screen.getByText(/Cotação PTAX de 23\/11\/2026/)).toBeTruthy()
  })

  it('vazio sugere outro período; erro mostra "Tentar novamente"', async () => {
    mocks.get.mockResolvedValueOnce(reply({ ...summary(), total: { ...summary().total, requests: 0 } }))
    renderPanel()
    expect(await screen.findByText('Nenhum uso de IA neste período')).toBeTruthy()
    cleanup()
    mocks.get.mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(reply(summary()))
    renderPanel()
    expect(await screen.findByText('Não foi possível carregar o consumo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(await screen.findByRole('table', { name: 'Custo por agente' })).toBeTruthy()
  })
})
