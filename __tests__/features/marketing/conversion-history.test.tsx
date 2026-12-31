/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ list: {} as Record<string, unknown>, detail: {} as Record<string, unknown>, result: undefined as unknown, simulate: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/marketing/components/conversions/LeadSearchPicker', () => ({ LeadSearchPicker: ({ onPick }: { onPick: (id: string) => void }) => <button onClick={() => onPick('l9')}>escolher lead</button> }))
vi.mock('@/features/marketing/components/conversions/ConversionDestinations', () => ({ ConversionDestinations: () => null }))
vi.mock('@/features/marketing/hooks/useMarketingEvents', () => ({ useConversionEvents: () => ({ isLoading: false, isError: false, data: { eventos: [] } }) }))
vi.mock('@/features/marketing/hooks/useMarketingConversions', () => ({
  useLeadConversions: () => mocks.list,
  useLeadConversion: () => mocks.detail,
  useSimulateConversion: () => ({ isPending: false, mutate: mocks.simulate, reset: vi.fn(), data: mocks.result }),
}))

import { ConversionHistorySection } from '@/features/marketing/components/conversions/ConversionHistorySection'
import { ConversionSimulationDialog } from '@/features/marketing/components/conversions/ConversionSimulationDialog'

const conversion = {
  id: 'c1', eventos: [{ nome: 'Venda', versao: 2 }], acontecimento: 'venda', origemFato: 'Cotação aceita', ocorridaEm: '2026-12-20T12:00:00.000Z', previstaPara: null, valor: 1500, moeda: 'BRL',
  situacao: 'bloqueado', impedimentos: [{ codigo: 'atribuicao_ausente', texto: 'Falta a autorização.' }], revisao: 1,
  destinos: [{ id: 'd1', conexaoNome: 'Matriz', situacao: 'aguardando' }],
}
const loaded = (data: unknown) => ({ isLoading: false, isError: false, data, refetch: vi.fn() })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.result = undefined
  mocks.list = loaded({ itens: [conversion], page: 1, limit: 10, total: 1 })
  mocks.detail = loaded({
    ...conversion, origemPublicitaria: null, proximaTentativaEm: null, google: [],
    revisoes: [{ numero: 1, tipo: 'registro', motivo: 'fato', ocorridaEm: conversion.ocorridaEm, registradaEm: conversion.ocorridaEm, valor: 1500, moeda: 'BRL', ajusteExterno: 'nenhum' }],
    tentativas: [{ processamentoId: 'local', numero: 1, revisao: 1, resultado: 'bloqueado', em: conversion.ocorridaEm }, { processamentoId: 'd1', numero: 1, revisao: 1, resultado: 'falha', em: conversion.ocorridaEm }],
  })
})
afterEach(() => cleanup())

describe('Conversões na ficha', () => {
  it('lista o marco com valor e situação e abre o diagnóstico', () => {
    render(<ConversionHistorySection leadId="l1" />)
    expect(screen.getByText(/Só há envio nos destinos que a empresa ativou/)).toBeTruthy()
    expect(screen.getByText(/^Matriz: Aguardando/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Venda.*Cotação aceita.*1\.500,00.*Bloqueado/ }))
    expect(screen.getByText('Falta a autorização.')).toBeTruthy()
    expect(screen.getByText('Venda (versão 2)')).toBeTruthy()
    expect(screen.getByText(/Fato reconhecido/)).toBeTruthy()
    expect(screen.getByText(/Falha.* · Matriz$/)).toBeTruthy()
  })

  it('sem o valor na resposta, nenhum valor aparece', () => {
    const { valor: _valor, moeda: _moeda, ...hidden } = conversion
    mocks.list = loaded({ itens: [hidden], page: 1, limit: 10, total: 1 })
    render(<ConversionHistorySection leadId="l1" />)
    expect(document.body.textContent).not.toContain('R$')
  })

  it('vazio explica de onde vêm; erro oferece tentar de novo', () => {
    mocks.list = loaded({ itens: [], page: 1, limit: 10, total: 0 })
    const view = render(<ConversionHistorySection leadId="l1" />)
    expect(screen.getByText(/Nenhuma conversão registrada/)).toBeTruthy()
    view.unmount()
    mocks.list = { ...loaded(undefined), isError: true }
    render(<ConversionHistorySection leadId="l1" />)
    expect(screen.getByText('Não foi possível carregar as conversões')).toBeTruthy()
  })
})

describe('simulação', () => {
  it('pela configuração, exige escolher o lead e mostra o resultado sem prometer envio', () => {
    mocks.result = { evento: { id: 'e1', nome: 'Venda', resumo: 'Registrar a venda.' }, fato: null, jaRegistrado: false, anteriorAoEvento: false, situacao: null, impedimentos: [], origemPublicitaria: null }
    render(<ConversionSimulationDialog event={{ id: 'e1', nome: 'Venda' } as never} onClose={vi.fn()} />)
    const run = screen.getByRole('button', { name: 'Simular' }) as HTMLButtonElement
    expect(run.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'escolher lead' }))
    fireEvent.click(run)
    expect(mocks.simulate).toHaveBeenCalledWith({ leadId: 'l9', eventoId: 'e1' }, expect.anything())
    expect(screen.getByText('Este fato ainda não aconteceu nesta oportunidade.')).toBeTruthy()
  })
})
